import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

// Always load server/.env next to src/, regardless of the directory the process
// was started from (node --watch, npm --prefix, VS Code, PM2, … all behave the same).
const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(here, "../.env");
const envExists = fs.existsSync(envPath);
dotenv.config({ path: envPath });

// A URI pasted from a dashboard can accidentally keep its wrapping quotes.
const clean = (v) =>
  String(v || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();

/** Which kind of MongoDB is this URI pointing at? */
export function mongoKind(uri) {
  if (!uri) return "default";
  if (/^mongodb(\+srv)?:\/\//i.test(uri) === false) return "invalid";
  if (/^mongodb\+srv:/i.test(uri) || /mongodb\.net/i.test(uri)) return "atlas";
  return "local";
}

export const config = {
  port: Number(clean(process.env.PORT)) || 5000,
  nodeEnv: clean(process.env.NODE_ENV) || "development",
  envPath,
  envExists,
  // MONGO_URI accepts either a local mongod or a MongoDB Atlas connection string.
  mongoUri: clean(process.env.MONGO_URI) || "mongodb://127.0.0.1:27017/elvi",
  jwtSecret: clean(process.env.JWT_SECRET) || "elvi_dev_secret",
  jwtExpiresIn: clean(process.env.JWT_EXPIRES_IN) || "30d",
  clientUrl: clean(process.env.CLIENT_URL) || "http://localhost:5173",
  // Comma-separated list of extra origins allowed to call the API (e.g. an Atlas-backed deploy).
  corsOrigins: clean(process.env.CORS_ORIGINS)
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean),
  isProd: clean(process.env.NODE_ENV) === "production",
};

// A realistic browser UA — several of the public metadata APIs reject the default fetch UA.
export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
