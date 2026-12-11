const form = document.querySelector("#registration-form");
const message = document.querySelector("#form-message");
const appointmentRows = document.querySelector("#appointment-rows");
const emptyState = document.querySelector("#empty-state");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function render(state) {
  const appointments = state.appointments;
  document.querySelector("#total-count").textContent = appointments.length;
  document.querySelector("#waiting-count").textContent = appointments.filter((item) => item.status === "Waiting").length;
  document.querySelector("#completed-count").textContent = appointments.filter((item) => item.status === "Completed").length;
  document.querySelector("#list-count").textContent = appointments.length;
  emptyState.hidden = appointments.length > 0;
  appointmentRows.innerHTML = appointments.map((appointment) => {
    const statusClass = appointment.status.toLowerCase();
    const action = appointment.status === "Waiting"
      ? `<button class="button button-call" data-action="call" data-id="${appointment.pk}">Call patient</button>`
      : appointment.status === "Called"
        ? `<button class="button button-complete" data-action="complete" data-id="${appointment.pk}">Complete</button>`
        : `<span class="action-done">Finished</span>`;

    return `<tr>
      <td><span class="appointment-number">${escapeHtml(appointment.appointmentNumber)}</span></td>
      <td><span class="patient-name">${escapeHtml(appointment.name)}</span><span class="patient-mobile">${escapeHtml(appointment.mobile)}</span></td>
      <td><span class="status-badge status-${statusClass}"><span></span>${escapeHtml(appointment.status)}</span></td>
      <td>${action}</td>
    </tr>`;
  }).join("");
}

async function refresh() {
  const response = await fetch("/api/state");
  if (!response.ok) throw new Error("Could not load appointments.");
  render(await response.json());
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = form.querySelector("button[type=submit]");
  submitButton.disabled = true;
  message.textContent = "";
  try {
    const response = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not register this patient.");
    form.reset();
    message.textContent = `${result.appointmentNumber} registered successfully.`;
    message.classList.add("success-message");
    document.querySelector("#patient-name").focus();
    await refresh();
  } catch (error) {
    message.textContent = error.message;
    message.classList.remove("success-message");
  } finally {
    submitButton.disabled = false;
  }
});

appointmentRows.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  button.disabled = true;
  const endpoint = button.dataset.action === "call"
    ? `/api/appointments/${button.dataset.id}/call`
    : `/api/appointments/${button.dataset.id}/status`;
  try {
    const response = await fetch(endpoint, {
      method: button.dataset.action === "call" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: button.dataset.action === "complete" ? JSON.stringify({ status: "Completed" }) : undefined
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not update appointment.");
    await refresh();
  } catch (error) {
    window.alert(error.message);
    button.disabled = false;
  }
});

const events = new EventSource("/api/events");
events.addEventListener("message", (event) => render(JSON.parse(event.data)));
events.addEventListener("error", () => {
  document.querySelector("#last-updated").textContent = "Reconnecting…";
});
refresh().catch((error) => {
  message.textContent = error.message;
  message.classList.remove("success-message");
});
