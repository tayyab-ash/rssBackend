const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const { newsDbName } = require("../config");

router.get("/fetchrss", async (req, res) => {
  try {
    // Reuses the app's connection; articles live in the fetcher's database.
    const collection = mongoose.connection
      .getClient()
      .db(newsDbName)
      .collection("scrapped_news");
    const data = await collection.find().toArray();
    res.status(200).json(data);
  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ error: "An error occurred while fetching data." });
  }
});

module.exports = router;
