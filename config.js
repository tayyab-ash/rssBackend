// All environment settings are read here. See .env.example.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const required = (name) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy backend/.env.example to backend/.env and fill it in.`
    );
  }
  return value;
};

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: required("MONGODB_URI"),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:3001")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  feeds: {
    // How often to read every feed. 0 turns scheduled reading off.
    intervalMinutes: Number(process.env.FETCH_INTERVAL_MINUTES ?? 30),
    // Articles older than this are deleted, and never stored.
    retentionDays: Number(process.env.ARTICLE_RETENTION_DAYS) || 30,
    timeoutMs: Number(process.env.FEED_TIMEOUT_MS) || 15000,
    concurrency: Number(process.env.FEED_CONCURRENCY) || 6,
  },
  // Set when running behind a proxy (for example a hosting platform), so
  // rate limits see the visitor's address instead of the proxy's.
  trustProxy: process.env.TRUST_PROXY || false,
};
