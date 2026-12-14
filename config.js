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

module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: required("MONGODB_URI"),
  newsDbName: process.env.NEWS_DB_NAME || "news_scrapper",
  jwtSecret: required("JWT_SECRET"),
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:3001")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
