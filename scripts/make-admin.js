// Gives an existing account admin rights, so it can add and edit sites and
// categories. Usage: npm run make-admin -- someone@example.com
const mongoose = require("mongoose");
const connectToMongo = require("../db");
const User = require("../models/User");

const main = async () => {
  const email = (process.argv[2] || "").trim().toLowerCase();
  if (!email) throw new Error("Give the account's email: npm run make-admin -- someone@example.com");

  await connectToMongo();
  try {
    const user = await User.findOneAndUpdate({ email }, { role: "admin" }, { returnDocument: "after" });
    if (!user) throw new Error(`No account with the email ${email}.`);
    console.log(`${email} is now an admin.`);
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
