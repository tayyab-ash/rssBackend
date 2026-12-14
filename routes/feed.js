const express = require("express");
const mongoose = require("mongoose");
const { newsDbName } = require("../config");

const router = express.Router();

// Every stored article. Replaced by a paged articles endpoint in Phase 3.
router.get("/fetchrss", async (req, res) => {
  const articles = await mongoose.connection
    .getClient()
    .db(newsDbName)
    .collection("scrapped_news")
    .find()
    .toArray();
  res.json(articles);
});

module.exports = router;
