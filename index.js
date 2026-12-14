const { port } = require("./config");
const connectToMongo = require("./db");
const createApp = require("./app");
const { startFeedSchedule } = require("./lib/feeds/schedule");

const start = async () => {
  try {
    await connectToMongo();
  } catch (error) {
    console.error(`Could not connect to MongoDB: ${error.message}`);
    process.exit(1);
  }
  console.log("Connected to MongoDB.");

  createApp().listen(port, () => {
    console.log(`ZenFeed API listening on http://localhost:${port}`);
  });
  startFeedSchedule();
};

start();
