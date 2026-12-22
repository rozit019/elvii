import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { config } from "./config.js";
import { connectDB } from "./db.js";
import authRoutes from "./routes/auth.js";
import libraryRoutes from "./routes/library.js";
import catalogRoutes from "./routes/catalog.js";
import { UpstreamError } from "./providers/http.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable("x-powered-by");
app.use(
  cors({
    origin: config.corsOrigins.length
      ? [config.clientUrl, ...config.corsOrigins]
      : true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "200kb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "elvi-api",
    db: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    time: new Date().toISOString(),
  });
});

// Ultra-cheap keep-alive endpoint for uptime pingers / cron jobs: 2 bytes, plain
// text, no DB access, and never cached — so the response can never be "too large".
// Available at both /api/ping and /ping so any pinger URL variant works.
const ping = (_req, res) => {
  res.set("Cache-Control", "no-store").type("text/plain").send("ok");
};
app.get("/api/ping", ping);
app.get("/ping", ping);

// If MongoDB is unreachable, answer 503 instead of letting requests hang or 500.
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      message:
        "Database unavailable — the server cannot reach MongoDB right now. Check your internet connection and the MONGO_URI in server/.env, then try again.",
    });
  }
  return next();
});

app.use("/api/auth", authRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api", catalogRoutes);

// Serve the built client (production / single-port mode) when it exists.
// `npm run build` in the client writes to server/public.
const publicDir = path.resolve(__dirname, "../public");
if (fs.existsSync(path.join(publicDir, "index.html"))) {
  app.use(express.static(publicDir));
  app.get(/^(?!\/api).*/, (_req, res) =>
    res.sendFile(path.join(publicDir, "index.html")),
  );
}

app.use("/api", (_req, res) =>
  res.status(404).json({ message: "Endpoint not found" }),
);

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const dbDown =
    err?.name === "MongooseServerSelectionError" ||
    err?.name === "MongoNetworkError" ||
    err?.name === "MongoServerSelectionError" ||
    /buffering timed out|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|Server selection/i.test(
      err?.message || "",
    );
  if (dbDown) {
    console.error("[db]", err.message);
    return res.status(503).json({
      message:
        "Database unavailable — the server cannot reach MongoDB right now. Check your internet connection and the MONGO_URI in server/.env, then try again.",
    });
  }
  const status = err instanceof UpstreamError ? err.status : err.status || 500;
  if (status >= 500) console.error("[error]", err.message);
  res.status(status).json({
    message:
      status >= 500 && !(err instanceof UpstreamError)
        ? "Something went wrong on our side"
        : err.message,
  });
});

// A dropped DB socket or a stray rejected promise must never take the API down.
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason?.message || reason);
});

async function start() {
  // Bind the HTTP server first so /ping and /api/health answer even when
  // MongoDB is slow, paused or unreachable (Render's health check, cron pingers
  // and the keep-alive job all depend on that). DB routes still answer 503 via
  // the middleware above until the connection comes up.
  await new Promise((resolve, reject) => {
    const server = app.listen(config.port, "0.0.0.0", () => {
      console.log(`✓ Elvi API listening on http://0.0.0.0:${config.port}`);
      resolve();
    });
    server.on("error", reject);
  });

  try {
    await connectDB();
  } catch (err) {
    const kind =
      config.mongoUri.startsWith("mongodb+srv://") ||
      /mongodb\.net/i.test(config.mongoUri)
        ? "atlas"
        : "local";
    console.error("✗ MongoDB connection failed:", err.message);
    console.error(
      `  config:  ${config.envPath} ${config.envExists ? "(found)" : "(MISSING — copy server/.env.example to server/.env)"}`,
    );
    console.error(
      `  MONGO_URI points at: ${kind === "atlas" ? "MongoDB Atlas" : config.mongoUri}`,
    );
    if (kind === "atlas") {
      console.error(
        "  → Atlas checklist: (1) connection string copied from Database → Connect → Drivers;",
      );
      console.error(
        "     (2) database user password is right and URL-encoded (@ → %40);",
      );
      console.error(
        "     (3) your current IP is allowed under Network Access; (4) the cluster is not paused.",
      );
    } else {
      console.error(
        "  → This is a LOCAL MongoDB address. If you meant to use Atlas, set MONGO_URI=mongodb+srv://… in server/.env",
      );
      console.error(
        "     and restart. To run a local mongod instead: `npm run db` from the project root.",
      );
    }
    // Stay up: the driver keeps retrying, /api/health shows db: disconnected,
    // and data routes answer 503 with a readable message.
    process.exitCode = 1;
    setTimeout(() => process.exit(1), 30000).unref();
  }
}

start();
