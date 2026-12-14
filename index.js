const { port } = require("./config");
const connectToMongo = require("./db");
const createApp = require("./app");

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
};

start();
