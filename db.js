const mongoose = require("mongoose");
const { mongoUri } = require("./config");

// API responses use "id" instead of "_id" and leave out "__v".
mongoose.set("toJSON", {
  virtuals: true,
  versionKey: false,
  transform: (doc, ret) => {
    delete ret._id;
    return ret;
  },
});

const connectToMongo = () =>
  mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

module.exports = connectToMongo;
