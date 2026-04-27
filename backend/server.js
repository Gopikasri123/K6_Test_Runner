const express = require("express");
const cors = require("cors");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const app = express();
app.use(cors());
app.use(express.json());

// List available k6 scripts
app.get("/scripts", (req, res) => {
  const dir = path.join(__dirname, "scripts");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".js"));
  res.json(files);
});

// Run a k6 script — streams output back via SSE
app.get("/run", (req, res) => {
  const { script, vus = 1, duration = "10s" } = req.query;
  const scriptPath = path.join(__dirname, "scripts", script);

  if (!fs.existsSync(scriptPath)) {
    return res.status(404).json({ error: "Script not found" });
  }

  // Set up Server-Sent Events
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const send = (type, data) =>
    res.write(`data: ${JSON.stringify({ type, data })}\n\n`);

  send("info", `▶ Running: ${script}  VUs: ${vus}  Duration: ${duration}`);

  const k6 = spawn("k6", ["run", "--vus", vus, "--duration", duration, scriptPath]);

  k6.stdout.on("data", chunk => send("log", chunk.toString()));
  k6.stderr.on("data", chunk => send("log", chunk.toString()));
  k6.on("close", code => {
    send("done", code === 0 ? "✅ Test completed successfully" : `❌ Exited with code ${code}`);
    res.end();
  });
});

app.listen(3001, () => console.log("Backend running on http://localhost:3001"));

// List all reports
app.get("/reports", (req, res) => {
  const reportsDir = path.join(__dirname, "reports");
  if (!fs.existsSync(reportsDir)) return res.json([]);
  const files = fs.readdirSync(reportsDir)
    .filter(f => f.endsWith(".html"))
    .sort()
    .reverse(); // latest first
  res.json(files);
});

// Serve a specific report
app.get("/reports/:filename", (req, res) => {
  const filePath = path.join(__dirname, "reports", req.params.filename);
  if (!fs.existsSync(filePath)) return res.status(404).send("Report not found");
  res.sendFile(filePath);
});