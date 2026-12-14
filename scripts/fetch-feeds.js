// Reads every feed once and prints what happened.
// Usage: npm run fetch            (all sites)
//        npm run fetch -- Wired   (sites whose title contains "Wired")
const mongoose = require("mongoose");
const connectToMongo = require("../db");
const { fetchAllSites } = require("../lib/feeds/fetch");
const { summarize } = require("../lib/feeds/schedule");

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const main = async () => {
  const match = process.argv.slice(2).join(" ").trim();
  await connectToMongo();
  try {
    const filter = match ? { title: new RegExp(escape(match), "i") } : {};
    const outcome = await fetchAllSites({ filter });
    for (const r of outcome.results.filter((x) => x.ok)) {
      const note = r.notModified ? "unchanged" : `${r.added} new${r.skipped ? `, ${r.skipped} skipped` : ""}`;
      console.log(`  ${r.site}: ${note}`);
    }
    summarize(outcome);
    if (outcome.results.some((r) => !r.ok)) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
