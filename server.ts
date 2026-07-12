import express from "express";
import { spawn } from "child_process";
import { request as httpRequest } from "http";

const app = express();
const PORT = 3000;

// Spawn Python Flask app
console.log("Spawning Python Flask backend on port 5000...");
const pythonProcess = spawn("python3", ["app.py"], {
  stdio: "inherit",
  env: { ...process.env }
});

pythonProcess.on("close", (code) => {
  console.log(`Python Flask process exited with code ${code}`);
});

// Proxy handler to forward all HTTP traffic to Python Flask server on port 5000
app.all("*", (req, res) => {
  const proxyReq = httpRequest(
    {
      host: "127.0.0.1",
      port: 5000,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  req.pipe(proxyReq);

  proxyReq.on("error", (err) => {
    console.error("Proxy forwarding error:", err.message);
    res.status(502).send(`
      <div style="font-family: system-ui, sans-serif; text-align: center; padding: 50px;">
        <h2>Flask Server Booting...</h2>
        <p style="color: #64748b;">The AI ToDo Planner Python Flask backend is currently preparing or starting up. Please wait and refresh in a few seconds.</p>
        <p style="font-size: 11px; color: #94a3b8;">Error: ${err.message}</p>
        <script>setTimeout(() => window.location.reload(), 2000);</script>
      </div>
    `);
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Node-to-Flask Reverse Proxy listening securely on port ${PORT}`);
});

