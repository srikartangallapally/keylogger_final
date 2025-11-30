// server.js
const express = require("express");
const { spawn } = require("child_process");
const path = require("path");

const app = express();
const PORT = 3000;

let pyProc = null;
let clients = []; // SSE clients

// Serve static files
app.use(express.static(path.join(__dirname, "public")));

// SSE endpoint to stream python stdout/stderr and status
app.get("/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();

  // send initial status
  res.write(`event: status\ndata: ${pyProc ? "running" : "stopped"}\n\n`);

  clients.push(res);
  req.on("close", () => {
    clients = clients.filter((c) => c !== res);
  });
});

// Helper to broadcast events to all connected SSE clients
function broadcast(event, data) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach((res) => res.write(message));
}

// Start Python script
app.get("/start", (req, res) => {
  if (pyProc) {
    return res.json({ ok: false, message: "Python already running" });
  }

  // Change 'python3' to 'python' on Windows if needed
  pyProc = spawn("python3", ["script.py"], {
    cwd: __dirname,
    stdio: ["ignore", "pipe", "pipe"],
  });

  pyProc.stdout.on("data", (chunk) => {
    const text = chunk.toString();
    broadcast("stdout", { text });
  });

  pyProc.stderr.on("data", (chunk) => {
    const text = chunk.toString();
    broadcast("stderr", { text });
  });

  pyProc.on("close", (code, signal) => {
    broadcast("status", { state: "stopped", code, signal });
    pyProc = null;
  });

  broadcast("status", { state: "running" });
  res.json({ ok: true, message: "Started Python script" });
});

// Stop Python script (send SIGINT)
// app.get("/stop", (req, res) => {
//   if (!pyProc) {
//     return res.json({ ok: false, message: "No Python process running" });
//   }

//   try {
//     // Send SIGINT (like Ctrl+C)
//     pyProc.kill("SIGINT");

//     // on some Windows setups, SIGINT may not work — we can fallback if needed
//     // but keep it simple: rely on kill('SIGINT')
//     res.json({ ok: true, message: "SIGINT sent to Python process" });
//   } catch (err) {
//     res.json({ ok: false, message: "Failed to stop process: " + err.message });
//   }
// });

app.get("/stop", (req, res) => {
  if (!pyProc) return res.send("Not running");

  // macOS: sends Ctrl+C effectively
  pyProc.kill("SIGINT");

  res.send("Sent SIGINT (Ctrl+C)");
});

// Status endpoint
app.get("/status", (req, res) => {
  res.json({ running: !!pyProc });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});