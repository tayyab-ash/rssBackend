// Adds the starter sites, categories and folder list.
// Safe to run again: a collection that already has data is left alone.
const mongoose = require("mongoose");
const { mongoUri } = require("../config");
const Categories = require("../models/Categories");
const Sites = require("../models/Siteslist");
const Folders = require("../models/Folders");
const categories = require("../data/categories.json");
const sites = require("../data/sites.json");

// The frontend adds folders to this exact document until Phase 2 gives
// every user their own folders.
const SHARED_FOLDERS_ID = "6677edace72093527ab053b5";

const seed = async (name, Model, doc) => {
  if (await Model.exists({})) {
    console.log(`${name}: already has data, skipped`);
    return;
  }
  await Model.create(doc);
  console.log(`${name}: added`);
};

const main = async () => {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  try {
    await seed("categories", Categories, { categories });
    await seed("sites", Sites, { sites });
    await seed("folders", Folders, { _id: SHARED_FOLDERS_ID, folders: [] });
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error("Seeding failed:", error.message);
  process.exitCode = 1;
});
