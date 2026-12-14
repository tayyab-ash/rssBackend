// Adds the starter categories and sites. Safe to run again: existing entries
// are left as they are and only missing ones are added.
const mongoose = require("mongoose");
const connectToMongo = require("../db");
const Category = require("../models/Category");
const Site = require("../models/Site");
const categories = require("../data/categories.json");
const sites = require("../data/sites.json");

// Before Phase 2, the whole catalog was one document holding an array.
const removeOldFormat = async () => {
  const db = mongoose.connection.db;
  for (const [collection, field] of [["categories", "categories"], ["sites", "sites"]]) {
    const { deletedCount } = await db
      .collection(collection)
      .deleteMany({ [field]: { $type: "array" } });
    if (deletedCount) console.log(`${collection}: removed the old single-document format`);
  }
  if (await db.collection("folders").countDocuments({ folders: { $type: "array" } })) {
    console.warn(
      "folders: an old shared folder document is still there. It has no owner and is ignored."
    );
  }
};

const upsertAll = async (Model, docs, keyField) => {
  let added = 0;
  for (const doc of docs) {
    const result = await Model.updateOne(
      { [keyField]: doc[keyField] },
      { $setOnInsert: doc },
      { upsert: true }
    );
    added += result.upsertedCount;
  }
  console.log(`${Model.collection.name}: ${added} added, ${docs.length - added} already there`);
};

const main = async () => {
  await connectToMongo();
  try {
    await removeOldFormat();
    await Promise.all([Category.init(), Site.init()]);
    await upsertAll(Category, categories, "key");

    const ids = Object.fromEntries((await Category.find()).map((c) => [c.key, c._id]));
    const missing = sites.filter((s) => !ids[s.category]).map((s) => s.title);
    if (missing.length) throw new Error(`Unknown category for: ${missing.join(", ")}`);
    await upsertAll(Site, sites.map((s) => ({ ...s, category: ids[s.category] })), "feedUrl");
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error("Seeding failed:", error.message);
  process.exitCode = 1;
});
