// Reads feeds and stores their articles.
const Article = require("../../models/Article");
const SavedArticle = require("../../models/SavedArticle");
const Site = require("../../models/Site");
const { feeds: settings } = require("../../config");
const { parseArticles } = require("./parse");

const MAX_FEED_BYTES = 5 * 1024 * 1024;
const USER_AGENT = "ZenFeed/1.0 (RSS reader)";

const readBody = async (response) => {
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_FEED_BYTES) throw new Error("Feed is larger than 5 MB.");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_FEED_BYTES) throw new Error("Feed is larger than 5 MB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};

const describeError = (error) => {
  if (error.name === "TimeoutError") return `No answer within ${settings.timeoutMs / 1000} seconds.`;
  const code = error.cause && error.cause.code;
  return (code ? `${code}: ` : "") + error.message;
};

// Reads one site's feed. Never throws: problems are recorded on the site.
// Returns { site, ok, added, skipped, notModified, error }.
const fetchSite = async (site, { now = new Date() } = {}) => {
  const status = site.fetchStatus || {};
  const result = { site: site.title, ok: false, added: 0, skipped: 0, notModified: false };
  const update = { "fetchStatus.lastAttemptAt": now };

  try {
    const headers = {
      "user-agent": USER_AGENT,
      accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5",
    };
    if (status.etag) headers["if-none-match"] = status.etag;
    if (status.lastModified) headers["if-modified-since"] = status.lastModified;

    const response = await fetch(site.feedUrl, {
      headers,
      signal: AbortSignal.timeout(settings.timeoutMs),
    });

    if (response.status === 304) {
      result.notModified = true;
    } else if (!response.ok) {
      throw new Error(`The feed answered HTTP ${response.status}.`);
    } else {
      const xml = await readBody(response);
      let parsed;
      try {
        parsed = parseArticles(xml, { feedUrl: response.url || site.feedUrl, now });
      } catch {
        throw new Error("The response is not an RSS or Atom feed.");
      }

      const cutoff = new Date(now.getTime() - settings.retentionDays * 86400000);
      // An undated article that shows up after the first read is new, so it
      // gets the time it was found. On the first read there is no telling how
      // old undated articles are, so they are left out.
      const firstRead = !status.lastSuccessAt;
      const dated = parsed.items
        .filter((item) => item.publishedAt || !firstRead)
        .map((item) => ({ ...item, publishedAt: item.publishedAt || now }));
      const fresh = dated.filter((item) => item.publishedAt >= cutoff);
      result.skipped = parsed.skipped + (parsed.items.length - dated.length);

      if (fresh.length) {
        // Each article is its own upsert, so one failure cannot block the rest.
        const write = await Article.bulkWrite(
          fresh.map((item) => ({
            updateOne: {
              filter: { site: site._id, guid: item.guid },
              update: { $setOnInsert: { ...item, site: site._id } },
              upsert: true,
            },
          })),
          { ordered: false }
        ).catch((error) => {
          if (error.result) return error.result;
          throw error;
        });
        result.added = write.upsertedCount;
      }

      update["fetchStatus.etag"] = response.headers.get("etag") || null;
      update["fetchStatus.lastModified"] = response.headers.get("last-modified") || null;
    }

    result.ok = true;
    update["fetchStatus.lastSuccessAt"] = now;
    update["fetchStatus.lastError"] = null;
    update["fetchStatus.failures"] = 0;
    await Site.updateOne({ _id: site._id }, { $set: update });
  } catch (error) {
    result.error = describeError(error);
    update["fetchStatus.lastError"] = result.error;
    await Site.updateOne(
      { _id: site._id },
      { $set: update, $inc: { "fetchStatus.failures": 1 } }
    );
  }
  return result;
};

// Articles that someone pinned or put on Read Later are kept.
const deleteOldArticles = async (now = new Date()) => {
  const cutoff = new Date(now.getTime() - settings.retentionDays * 86400000);
  const saved = await SavedArticle.distinct("article");
  const { deletedCount } = await Article.deleteMany({
    publishedAt: { $lt: cutoff },
    _id: { $nin: saved },
  });
  return deletedCount;
};

// Reads every site's feed, a few at a time, then removes old articles.
const fetchAllSites = async ({ filter = {} } = {}) => {
  const sites = await Site.find(filter);
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < sites.length) {
      const site = sites[next++];
      results.push(await fetchSite(site));
    }
  };
  await Promise.all(Array.from({ length: Math.min(settings.concurrency, sites.length) }, worker));
  const deleted = await deleteOldArticles();
  return { results, deleted };
};

module.exports = { fetchSite, fetchAllSites, deleteOldArticles };
