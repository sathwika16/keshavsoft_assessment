import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kschema } from "@keshavsoft/kschema";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
const dataDir = path.join(root, "data");
const schemaDir = path.join(root, "schemas");
const port = Number(process.env.PORT) || 3000;

fs.mkdirSync(dataDir, { recursive: true });
kschema.loadConfig({ DataPath: dataDir, SchemaPath: schemaDir });

const appointmentsTable = kschema.table("appointments");
const clients = new Set();
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};
let currentAppointment = appointmentsTable.query.findAll()
  .filter((appointment) => ["Called", "Completed"].includes(appointment.status))
  .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0] ?? null;

function getAppointments() {
  return appointmentsTable.query.findAll()
    .sort((a, b) => b.pk - a.pk);
}

function getState() {
  return { appointments: getAppointments(), currentAppointment };
}

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function broadcast() {
  const message = `data: ${JSON.stringify(getState())}\n\n`;
  for (const client of clients) client.write(message);
}

function updateAppointment(appointment, updates) {
  const updated = {
    ...appointment,
    ...updates,
    updatedAt: new Date().toISOString()
  };
  appointmentsTable.mutate.updateWithChecks(appointment.pk, updated);
  return updated;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > 10_000) {
        tooLarge = true;
        reject(Object.assign(new Error("Request body is too large"), { statusCode: 413 }));
      }
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON"), { statusCode: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function serveStatic(response, pathname) {
  const requestedFile = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(publicDir, requestedFile);
  if (!filePath.startsWith(`${publicDir}${path.sep}`)) {
    sendJson(response, 404, { error: "Not found" });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        sendJson(response, 404, { error: "Not found" });
        return;
      }
      console.error("Could not read static file:", error);
      sendJson(response, 500, { error: "Could not load page" });
      return;
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(content);
  });
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);
  const { pathname } = url;

  if (request.method === "GET" && pathname === "/api/state") {
    sendJson(response, 200, getState());
    return;
  }

  if (request.method === "GET" && pathname === "/api/events") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    response.write(`data: ${JSON.stringify(getState())}\n\n`);
    clients.add(response);
    response.on("close", () => clients.delete(response));
    return;
  }

  if (request.method === "POST" && pathname === "/api/appointments") {
    const body = await readJson(request);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const mobile = typeof body.mobile === "string" ? body.mobile.trim() : "";
    const digitCount = mobile.replace(/\D/g, "").length;

    if (!name || name.length > 80) {
      sendJson(response, 400, { error: "Enter a patient name (up to 80 characters)." });
      return;
    }
    if (digitCount < 7 || digitCount > 15 || !/^[\d+\s()-]+$/.test(mobile)) {
      sendJson(response, 400, { error: "Enter a valid mobile number with 7 to 15 digits." });
      return;
    }

    const now = new Date().toISOString();
    const appointment = appointmentsTable.mutate.insertGenPk({
      name,
      mobile,
      status: "Waiting",
      createdAt: now,
      updatedAt: now
    });
    appointment.appointmentNumber = `A-${String(appointment.pk).padStart(3, "0")}`;
    appointmentsTable.mutate.updateWithChecks(appointment.pk, appointment);
    broadcast();
    sendJson(response, 201, appointment);
    return;
  }

  const callMatch = pathname.match(/^\/api\/appointments\/(\d+)\/call$/);
  if (request.method === "POST" && callMatch) {
    const appointment = appointmentsTable.query.findByPk(Number(callMatch[1]));
    if (!appointment) {
      sendJson(response, 404, { error: "Appointment not found." });
      return;
    }
    if (appointment.status !== "Waiting") {
      sendJson(response, 409, { error: "Only waiting appointments can be called." });
      return;
    }

    if (currentAppointment?.status === "Called") {
      const previous = appointmentsTable.query.findByPk(currentAppointment.pk);
      if (previous?.status === "Called") {
        updateAppointment(previous, { status: "Waiting" });
      }
    }
    currentAppointment = updateAppointment(appointment, { status: "Called" });
    broadcast();
    sendJson(response, 200, currentAppointment);
    return;
  }

  const statusMatch = pathname.match(/^\/api\/appointments\/(\d+)\/status$/);
  if (request.method === "PATCH" && statusMatch) {
    const body = await readJson(request);
    if (body.status !== "Completed") {
      sendJson(response, 400, { error: "The only supported status update is Completed." });
      return;
    }

    const appointment = appointmentsTable.query.findByPk(Number(statusMatch[1]));
    if (!appointment) {
      sendJson(response, 404, { error: "Appointment not found." });
      return;
    }
    if (appointment.status !== "Called") {
      sendJson(response, 409, { error: "Only a called appointment can be completed." });
      return;
    }

    currentAppointment = updateAppointment(appointment, { status: "Completed" });
    broadcast();
    sendJson(response, 200, currentAppointment);
    return;
  }

  if (pathname.startsWith("/api/")) {
    sendJson(response, 404, { error: "Not found" });
    return;
  }

  if (request.method === "GET") {
    serveStatic(response, pathname);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed" });
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Request failed:", error);
    sendJson(response, 500, { error: "The request could not be completed." });
  });
});

server.listen(port, () => {
  console.log(`Appointment system running at http://localhost:${port}`);
});
