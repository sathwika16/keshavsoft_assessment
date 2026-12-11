# CareFlow Appointment Queue

A lightweight appointment registration and waiting-room display built with Node.js, browser HTML/CSS/JavaScript, and JSON storage.

## Run locally

Requirements: Node.js 20.10+ and npm.

```sh
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) for the doctor desk. Open [http://localhost:3000/display.html](http://localhost:3000/display.html) on the waiting-room screen.

The server creates `data/appointments.json` when the first appointment is registered. To use another port, set `PORT` before starting the server.

## Live demo

- [Doctor desk](https://keshavsoft-appointment-assessment.onrender.com)
- [Waiting-room display](https://keshavsoft-appointment-assessment.onrender.com/display.html)

## Deploy a live demo

The current service is deployed from the Render Blueprint in `render.yaml`. To recreate it, sign in to [Render](https://render.com), create a new Blueprint deployment, and select this repository.

The free web service may sleep when idle, so the first request can take a little while to load. Its local filesystem is temporary: appointment JSON data can be lost when the service restarts or redeploys. Use a persistent disk on a supported plan before relying on this for real appointment records.

## Features

- Register patients by name and mobile number; issue sequential appointment numbers such as `A-001`.
- Persist appointments to `data/appointments.json`.
- View live appointment counts and the queue; call waiting patients and mark called patients complete.
- Keep the latest called/completed appointment on the display across a server restart.
- Publish queue changes to both interfaces using Server-Sent Events (SSE).
- Optional notification tone on the display. Enable it from the display page; browsers require this user interaction before playing audio.

## KeshavSoft libraries

- [`@keshavsoft/kschema`](https://github.com/keshavsoft/kschema) (`^1.18.1`) — file-backed JSON table operations for appointment insertion, reading, generated primary keys, and updates. The appointment schema is in `schemas/appointments.json`.

No other runtime dependencies are used. The HTTP server, SSE updates, and notification sound use Node.js and browser APIs.

## Architecture

`server.js` serves the static browser pages and a small JSON API. It uses KSchema for appointment persistence, validates incoming patient data, enforces status transitions, and broadcasts refreshed state over SSE. `public/index.html` is the doctor interface; `public/display.html` subscribes to the same event stream to show the current appointment and optionally play a tone. The data file is local and excluded from Git so each installation starts with a clean queue.

## Screenshots

### Doctor desk

![Doctor desk showing a called appointment](./screenshots/doctor-desk.png)

### Waiting-room display

![Waiting-room display showing the current appointment](./screenshots/waiting-room-display.png)
