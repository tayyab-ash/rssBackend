// Prints the latest contact form messages. Usage: npm run messages
const mongoose = require("mongoose");
const connectToMongo = require("../db");
const ContactMessage = require("../models/ContactMessage");

const main = async () => {
  await connectToMongo();
  try {
    const messages = await ContactMessage.find().sort({ createdAt: -1 }).limit(50);
    if (!messages.length) console.log("No messages yet.");
    for (const m of messages) {
      console.log(`${m.createdAt.toISOString()}  ${m.firstName} ${m.lastName} <${m.email}>`);
      console.log(`${m.message}\n`);
    }
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
