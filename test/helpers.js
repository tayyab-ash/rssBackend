// Shared test setup. Must be required before any app module, because the app
// reads its settings when first loaded.
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI || `mongodb://localhost:27017/zenfeed_test_${process.pid}`;
process.env.JWT_SECRET = "test-secret-that-is-long-enough-1234567890";
process.env.JWT_EXPIRES_IN = "1h";
process.env.CORS_ORIGINS = "http://localhost:3001";
process.env.FEED_TIMEOUT_MS = "500";
process.env.ARTICLE_RETENTION_DAYS = "30";

const mongoose = require("mongoose");
const connectToMongo = require("../db");

const models = () => [
  require("../models/User"),
  require("../models/Category"),
  require("../models/Site"),
  require("../models/Folder"),
  require("../models/Subscription"),
  require("../models/Article"),
  require("../models/SavedArticle"),
];

const startDb = async () => {
  await connectToMongo();
  await Promise.all(models().map((m) => m.init()));
};

const stopDb = async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};

module.exports = { startDb, stopDb };
