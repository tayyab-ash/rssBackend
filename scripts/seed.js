// Adds the starter categories and sites. Safe to run again: existing entries
// are left as they are and only missing ones are added.
//
// Sites whose feed moved list the old address in previousFeedUrls; they are
// updated in place, so people who follow them keep following. Sites in
// retired-sites.json no longer have a working feed and are removed. Renamed
// sites list their old names in previousTitles.
const mongoose = require("mongoose");
const connectToMongo = require("../db");
const Category = require("../models/Category");
const Site = require("../models/Site");
const categories = require("../data/categories.json");
const Subscription = require("../models/Subscription");
const Article = require("../models/Article");
const sites = require("../data/sites.json");
const retiredSites = require("../data/retired-sites.json");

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

const applyFeedChanges = async () => {
  for (const { previousFeedUrls = [], ...site } of sites) {
    if (!previousFeedUrls.length || (await Site.exists({ feedUrl: site.feedUrl }))) continue;
    const { category, previousTitles, ...fields } = site;
    const moved = await Site.updateOne({ feedUrl: { $in: previousFeedUrls } }, { $set: fields });
    if (moved.modifiedCount) console.log(`sites: moved ${site.title} to its new feed address`);
  }
  for (const { previousTitles = [], title, feedUrl } of sites) {
    if (!previousTitles.length) continue;
    const renamed = await Site.updateOne({ feedUrl, title: { $in: previousTitles } }, { $set: { title } });
    if (renamed.modifiedCount) console.log(`sites: renamed ${previousTitles[0]} to ${title}`);
  }
  for (const { title, feedUrl, previousFeedUrls = [] } of retiredSites) {
    const site = await Site.findOneAndDelete({ feedUrl: { $in: [feedUrl, ...previousFeedUrls] } });
    if (!site) continue;
    await Promise.all([
      Subscription.deleteMany({ site: site._id }),
      Article.deleteMany({ site: site._id }),
    ]);
    console.log(`sites: removed ${title}, whose feed no longer works`);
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
    await applyFeedChanges();
    await upsertAll(
      Site,
      sites.map(({ previousFeedUrls, previousTitles, ...s }) => ({ ...s, category: ids[s.category] })),
      "feedUrl"
    );
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error("Seeding failed:", error.message);
  process.exitCode = 1;
});
