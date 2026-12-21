import mongoose from "mongoose";
import { config, mongoKind } from "./config.js";

const redact = (uri) => uri.replace(/\/\/([^:@/]+):([^@/]+)@/, "//$1:••••@");
let handlersBound = false;

/** Never let a dropped connection take the process down with an unhandled 'error'. */
function bindConnectionEvents() {
  if (handlersBound) return;
  handlersBound = true;
  const conn = mongoose.connection;
  conn.on("error", (err) => {
    console.error("[mongo] connection error:", err.message);
  });
  conn.on("disconnected", () => {
    console.warn(
      "[mongo] disconnected — the driver will reconnect automatically",
    );
  });
  conn.on("reconnected", () => {
    console.log("✓ MongoDB reconnected");
  });
}

/**
 * Connect to MongoDB. Works with a local mongod or a MongoDB Atlas URI
 * (set MONGO_URI in server/.env — an Atlas string looks like
 *  mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/elvi?retryWrites=true&w=majority).
 */
export async function connectDB() {
  mongoose.set("strictQuery", true);
  // Fail DB calls quickly when the connection is down instead of queueing them for 10s.
  mongoose.set("bufferTimeoutMS", 4000);
  bindConnectionEvents();

  const kind = mongoKind(config.mongoUri);
  if (kind === "invalid") {
    throw new Error(
      `MONGO_URI does not look like a MongoDB connection string (it must start with mongodb:// or mongodb+srv://): ${redact(config.mongoUri)}`,
    );
  }

  const isAtlas = kind === "atlas";
  const timeout = isAtlas ? 20000 : 8000;
  const started = Date.now();

  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: timeout,
    connectTimeoutMS: timeout,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    retryWrites: true,
    tls: isAtlas,
  });

  console.log(
    `✓ MongoDB connected (${isAtlas ? "Atlas / remote" : "local"}) in ${Date.now() - started} ms — db: ${mongoose.connection.name}`,
  );
  return mongoose.connection;
}
