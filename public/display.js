const calledNumber = document.querySelector("#called-number");
const calledName = document.querySelector("#called-name");
const calledInstruction = document.querySelector("#called-instruction");
const displayStatus = document.querySelector("#display-status");
const soundToggle = document.querySelector("#sound-toggle");
let lastCalledId = null;
let soundEnabled = false;
let audioContext;

function playTone() {
  if (!soundEnabled) return;
  audioContext ??= new AudioContext();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.13, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.6);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.6);
}

function render(state) {
  const current = state.currentAppointment;
  if (!current) {
    calledNumber.textContent = "—";
    calledName.textContent = "Welcome";
    calledInstruction.textContent = "Your appointment will appear here when called.";
    displayStatus.textContent = "Please take a seat";
    return;
  }

  calledNumber.textContent = current.appointmentNumber;
  calledName.textContent = current.name;
  calledInstruction.textContent = current.status === "Called"
    ? "Please proceed to the doctor's room"
    : "Thank you. Your appointment is complete.";
  displayStatus.textContent = current.status === "Called" ? "Please proceed" : "Appointment completed";

  if (current.status === "Called" && current.pk !== lastCalledId) playTone();
  lastCalledId = current.pk;
}

soundToggle.addEventListener("click", async () => {
  soundEnabled = !soundEnabled;
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  soundToggle.innerHTML = soundEnabled ? "♫ <span>Sound on</span>" : "♫ <span>Enable sound</span>";
  if (soundEnabled) {
    audioContext ??= new AudioContext();
    await audioContext.resume();
  }
});

function updateClock() {
  document.querySelector("#display-clock").textContent = new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  }).format(new Date());
}

updateClock();
setInterval(updateClock, 30_000);

fetch("/api/state")
  .then((response) => {
    if (!response.ok) throw new Error("Could not load queue status.");
    return response.json();
  })
  .then(render)
  .catch((error) => {
    calledInstruction.textContent = error.message;
  });

const events = new EventSource("/api/events");
events.addEventListener("message", (event) => render(JSON.parse(event.data)));
events.addEventListener("error", () => {
  calledInstruction.textContent = "Connection interrupted. Reconnecting…";
});
