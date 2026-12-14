const mongoose = require("mongoose");
const { Schema } = mongoose;

// A message from the contact form. Read them with "npm run messages".
const ContactMessageSchema = new Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true },
    message: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ContactMessage", ContactMessageSchema);
