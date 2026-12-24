import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { rephrasePrompt } from "./rephrase.js";

const PORT = Number(process.env.REPHRASE_PORT || 6768);
const HOST = "127.0.0.1";
const HTML_PATH = path.resolve("public", "index.html");

// Ensure GEMINI_API_KEY is available
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error(
    "Fatal error: GEMINI_API_KEY is not set in the environment.\n" +
      "Place it in .env (GEMINI_API_KEY=your-key) or export it before starting the server."
  );
  process.exit(1);
}

// Model from env, default to free-tier Flash
const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";

// ---------------------------------------------------------------------------
// Helper: send JSON response
function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

// ---------------------------------------------------------------------------
// Request handler
function onRequest(req, res) {
  const url = req.url;

  // GET / — serve the HTML page
  if (url === "/" || url === "/index.html") {
    try {
      const htmlContent = fs.readFileSync(HTML_PATH, "utf8");
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      });
      res.end(htmlContent);
    } catch (err) {
      console.error("Failed to load HTML:", err);
      sendJSON(res, 500, { error: "The web interface could not be loaded." });
    }
    return;
  }

  // POST /api/rephrase — rephrase the prompt
  if (url === "/api/rephrase" && req.method === "POST") {
    let body = [];
    req.on("data", (chunk) => {
      body.push(chunk);
    }).on("end", async () => {
      const payload = Buffer.concat(body).toString();
      let json;
      try {
        json = JSON.parse(payload);
      } catch {
        sendJSON(res, 400, { error: "Invalid JSON" });
        return;
      }

      const { prompt } = json;
      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        sendJSON(res, 400, { error: "Prompt is required and must be a non-empty string" });
        return;
      }

      // Reasonable input size limit (100k characters)
      if (prompt.length > 100000) {
        sendJSON(res, 400, { error: "Prompt is too large (max 100000 characters)" });
        return;
      }

      try {
        const rewritten = await rephrasePrompt(prompt, {
          apiKey,
          model,
          // No need to pass client; server creates its own with the shared key
        });
        sendJSON(res, 200, { result: rewritten });
      } catch (err) {
        // RephraseError has .code and .message; surface gracefully
        const code = err.code || "API_ERROR";
        const message = err.message || "Unknown error during rephrasing";
        sendJSON(res, 500, { error: message });
      }
    });
    return;
  }

  // All other routes — 404
  res.writeHead(404);
  res.end("Not found");
}

// ---------------------------------------------------------------------------
// Start the server
const server = http.createServer(onRequest);

server.listen(PORT, HOST, () => {
  console.log(`Rephrase server listening at http://${HOST}:${PORT}`);
  console.log("Open your browser at that address.");
});

// Handle uncaught errors gracefully
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
  process.exit(1);
});
