// Reads every feed when the server starts and then every few minutes.
const { feeds: settings } = require("../../config");
const { fetchAllSites } = require("./fetch");

const summarize = ({ results, deleted }) => {
  const failed = results.filter((r) => !r.ok);
  const added = results.reduce((sum, r) => sum + r.added, 0);
  console.log(
    `Feeds: ${results.length - failed.length} of ${results.length} read, ` +
      `${added} new articles, ${deleted} old ones removed.`
  );
  for (const r of failed) console.warn(`  Feed failed: ${r.site}: ${r.error}`);
};

const startFeedSchedule = () => {
  if (!settings.intervalMinutes) {
    console.log("Scheduled feed reading is off (FETCH_INTERVAL_MINUTES=0).");
    return;
  }
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      summarize(await fetchAllSites());
    } catch (error) {
      console.error("Reading feeds failed:", error);
    } finally {
      running = false;
    }
  };
  setTimeout(run, 5000).unref();
  setInterval(run, settings.intervalMinutes * 60 * 1000).unref();
};

module.exports = { startFeedSchedule, summarize };
