// Feed reading and the articles endpoint. Feeds are served by a local test
// server, so no real websites are contacted. Needs MongoDB, like api.test.js.
const { test, before, after, beforeEach, describe } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startDb, stopDb } = require("./helpers");

const request = require("supertest");
const createApp = require("../app");
const { parseArticles } = require("../lib/feeds/parse");
const { fetchSite, fetchAllSites } = require("../lib/feeds/fetch");
const User = require("../models/User");
const Category = require("../models/Category");
const Site = require("../models/Site");
const Article = require("../models/Article");

const daysAgo = (n) => new Date(Date.now() - n * 86400000);
const rssDate = (d) => d.toUTCString();

const rss = (items) => `<?xml version="1.0"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title>Test</title><link>https://example.com</link><description>t</description>
${items.join("\n")}
</channel></rss>`;

const item = ({ title = "Story", link = "https://example.com/a", date = new Date(), extra = "" } = {}) =>
  `<item><title>${title}</title><link>${link}</link><guid>${link}</guid>` +
  (date ? `<pubDate>${rssDate(date)}</pubDate>` : "") + `${extra}</item>`;

describe("parsing", () => {
  test("RSS: plain-text descriptions and images from media tags", () => {
    const xml = rss([
      item({
        title: "Fish &amp; chips",
        extra:
          "<description>&lt;p&gt;Hello &lt;b&gt;world&lt;/b&gt; &amp;amp; more&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;</description>" +
          '<media:thumbnail url="https://img.example.com/t.jpg" width="100" height="50"/>',
      }),
      item({
        link: "https://example.com/b",
        extra: '<enclosure url="https://img.example.com/e.png" length="1" type="image/png"/>',
      }),
      item({
        link: "https://example.com/c",
        extra: '<description>&lt;img src="/relative.jpg"&gt; Text</description>',
      }),
    ]);
    const { items, skipped } = parseArticles(xml, { feedUrl: "https://example.com/feed" });
    assert.equal(skipped, 0);
    assert.equal(items[0].title, "Fish & chips");
    assert.equal(items[0].description, "Hello world & more");
    assert.equal(items[0].imageUrl, "https://img.example.com/t.jpg");
    assert.equal(items[1].imageUrl, "https://img.example.com/e.png");
    assert.equal(items[2].imageUrl, "https://example.com/relative.jpg");
  });

  test("Atom: link, date and an image inside the full content", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>T</title><id>x</id><updated>2026-01-01T00:00:00Z</updated>
      <entry><title type="html">Atom story</title><id>tag:1</id>
      <link rel="alternate" href="https://example.com/atom"/>
      <published>2026-01-02T03:04:05Z</published>
      <summary>Short</summary>
      <content type="html">&lt;figure&gt;&lt;img src="https://img.example.com/a.jpg"&gt;&lt;/figure&gt;</content></entry></feed>`;
    const { items } = parseArticles(xml, { now: new Date("2026-06-01") });
    assert.equal(items[0].link, "https://example.com/atom");
    assert.equal(items[0].description, "Short");
    assert.equal(items[0].imageUrl, "https://img.example.com/a.jpg");
    assert.equal(items[0].publishedAt.toISOString(), "2026-01-02T03:04:05.000Z");
  });

  test("bad items are skipped one by one; future dates become now", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    const xml = rss([
      item({ title: "", link: "https://example.com/no-title" }),
      item({ link: "javascript:alert(1)" }),
      item({ title: "Good", link: "https://example.com/good", date: new Date("2030-01-01") }),
    ]);
    const { items, skipped } = parseArticles(xml, { now });
    assert.equal(skipped, 2);
    assert.deepEqual(items.map((i) => i.title), ["Good"]);
    assert.equal(items[0].publishedAt.getTime(), now.getTime());
  });

  test("text that is not a feed throws", () => {
    assert.throws(() => parseArticles("<html><body>Not a feed</body></html>"));
  });
});

describe("reading feeds", () => {
  let server;
  let base;
  const routes = {};
  let category;

  before(async () => {
    await startDb();
    category = await Category.create({ key: "tech", name: "Tech", imageUrl: "/x.webp" });
    server = http.createServer((req, res) => {
      const route = routes[req.url];
      if (!route) return res.writeHead(404).end();
      route(req, res);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.close();
    await stopDb();
  });

  beforeEach(async () => {
    await Promise.all([Site.deleteMany({}), Article.deleteMany({})]);
  });

  const addSite = (path, title = "Test site") =>
    Site.create({
      category: category._id,
      title,
      siteUrl: "https://example.com",
      iconUrl: "https://example.com/i.png",
      feedUrl: base + path,
    });

  test("stores articles once, and asks with ETag so unchanged feeds are skipped", async () => {
    let conditional = 0;
    routes["/etag"] = (req, res) => {
      if (req.headers["if-none-match"] === '"v1"') {
        conditional += 1;
        return res.writeHead(304).end();
      }
      res.writeHead(200, { "content-type": "application/rss+xml", etag: '"v1"' });
      res.end(rss([item({ link: "https://example.com/1" }), item({ link: "https://example.com/2" })]));
    };
    const site = await addSite("/etag");

    const first = await fetchSite(site);
    assert.equal(first.ok, true);
    assert.equal(first.added, 2);

    const second = await fetchSite(await Site.findById(site._id));
    assert.equal(second.notModified, true);
    assert.equal(conditional, 1);
    assert.equal(await Article.countDocuments(), 2);
  });

  test("the same feed read twice does not duplicate articles", async () => {
    routes["/plain"] = (req, res) => res.end(rss([item({ link: "https://example.com/x" })]));
    const site = await addSite("/plain");
    await fetchSite(site);
    const again = await fetchSite(await Site.findById(site._id));
    assert.equal(again.added, 0);
    assert.equal(await Article.countDocuments(), 1);
  });

  test("old articles are not stored; undated ones only after the first read", async () => {
    let items = [
      item({ link: "https://example.com/old", date: daysAgo(60) }),
      item({ link: "https://example.com/undated-1", date: null }),
      item({ link: "https://example.com/new" }),
    ];
    routes["/mixed"] = (req, res) => res.end(rss(items));
    const site = await addSite("/mixed");

    const first = await fetchSite(site);
    assert.equal(first.added, 1);

    items = [...items, item({ link: "https://example.com/undated-2", date: null })];
    const second = await fetchSite(await Site.findById(site._id));
    assert.equal(second.added, 2);
    const links = (await Article.find().sort({ link: 1 })).map((a) => a.link);
    assert.deepEqual(links, [
      "https://example.com/new",
      "https://example.com/undated-1",
      "https://example.com/undated-2",
    ]);
  });

  test("failures are recorded on the site and do not stop other feeds", async () => {
    routes["/ok"] = (req, res) => res.end(rss([item({ link: "https://example.com/ok" })]));
    routes["/error"] = (req, res) => res.writeHead(500).end();
    routes["/html"] = (req, res) => res.end("<html><body>Moved</body></html>");
    routes["/slow"] = (req, res) => setTimeout(() => res.end(rss([])), 1500);
    await addSite("/ok", "Works");
    await addSite("/error", "Server error");
    await addSite("/html", "Not a feed");
    await addSite("/slow", "Too slow");

    const { results } = await fetchAllSites();
    const bySite = Object.fromEntries(results.map((r) => [r.site, r]));
    assert.equal(bySite.Works.added, 1);
    assert.match(bySite["Server error"].error, /HTTP 500/);
    assert.match(bySite["Not a feed"].error, /not an RSS or Atom feed/);
    assert.match(bySite["Too slow"].error, /No answer within/);

    const failing = await Site.findOne({ title: "Server error" });
    assert.equal(failing.fetchStatus.failures, 1);
    assert.match(failing.fetchStatus.lastError, /HTTP 500/);
    await fetchSite(failing);
    assert.equal((await Site.findById(failing._id)).fetchStatus.failures, 2);
  });

  test("articles older than the retention period are deleted", async () => {
    const site = await addSite("/none");
    await Article.create([
      { site: site._id, guid: "a", title: "Old", link: "https://e.com/a", publishedAt: daysAgo(40) },
      { site: site._id, guid: "b", title: "New", link: "https://e.com/b", publishedAt: daysAgo(1) },
    ]);
    const { deleted } = await fetchAllSites({ filter: { _id: null } });
    assert.equal(deleted, 1);
    assert.deepEqual((await Article.find()).map((a) => a.title), ["New"]);
  });
});

describe("articles endpoint", () => {
  const app = createApp();
  const api = () => request(app);
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  let sites;
  let alice;
  let bob;
  let aliceFolder;

  const signup = async (email) =>
    (await api().post("/api/auth/signup").send({ firstName: "A", lastName: "B", email, password: "long-enough-1" })).body;

  before(async () => {
    await startDb();
    const category = await Category.create({ key: "tech", name: "Tech", imageUrl: "/x.webp" });
    sites = await Site.create(
      ["One", "Two"].map((title) => ({
        category: category._id,
        title,
        siteUrl: "https://example.com",
        iconUrl: "https://example.com/i.png",
        feedUrl: `https://example.com/${title}`,
      }))
    );
    // 25 articles per site; two share each timestamp to test the cursor.
    const docs = [];
    for (const [s, site] of sites.entries()) {
      for (let i = 0; i < 25; i += 1) {
        docs.push({
          site: site._id,
          guid: `${s}-${i}`,
          title: `${site.title} ${i}`,
          link: `https://example.com/${s}/${i}`,
          publishedAt: new Date(Date.UTC(2026, 0, 1, 0, Math.floor(i / 2))),
        });
      }
    }
    await Article.create(docs);
    alice = await signup("articles-alice@example.com");
    bob = await signup("articles-bob@example.com");
    aliceFolder = (await api().post("/api/folders").set(auth(alice.token)).send({ name: "Mine" })).body.folder;
    await api().post(`/api/folders/${aliceFolder.id}/sites`).set(auth(alice.token)).send({ siteId: sites[0].id });
  });

  after(stopDb);

  test("pages through every article newest first, without gaps or repeats", async () => {
    const seen = [];
    let cursor = null;
    let pages = 0;
    do {
      const res = await api().get("/api/articles").query({ limit: 7, ...(cursor && { cursor }) });
      assert.equal(res.status, 200);
      seen.push(...res.body.articles);
      cursor = res.body.nextCursor;
      pages += 1;
    } while (cursor);
    assert.equal(pages, 8);
    assert.equal(new Set(seen.map((a) => a.id)).size, 50);
    const dates = seen.map((a) => new Date(a.publishedAt).getTime());
    assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
    assert.equal(seen[0].site.title.length > 0, true);
    assert.equal(seen[0].guid, undefined);
  });

  test("filters by site", async () => {
    const res = await api().get("/api/articles").query({ site: sites[1].id, limit: 50 });
    assert.equal(res.body.articles.length, 25);
    assert.ok(res.body.articles.every((a) => a.site.title === "Two"));
  });

  test("following and folder need a login and only use your own follows", async () => {
    assert.equal((await api().get("/api/articles?following=true")).status, 401);

    const following = await api().get("/api/articles?following=true&limit=50").set(auth(alice.token));
    assert.equal(following.body.articles.length, 25);
    assert.ok(following.body.articles.every((a) => a.site.title === "One"));

    const folder = await api().get(`/api/articles?folder=${aliceFolder.id}`).set(auth(alice.token));
    assert.equal(folder.status, 200);

    const notTheirs = await api().get(`/api/articles?folder=${aliceFolder.id}`).set(auth(bob.token));
    assert.equal(notTheirs.status, 404);

    const nothing = await api().get("/api/articles?following=true").set(auth(bob.token));
    assert.deepEqual(nothing.body.articles, []);
  });

  test("bad cursors, limits and mixed filters are a 400", async () => {
    for (const query of [
      { cursor: "nonsense" },
      { limit: 500 },
      { site: sites[0].id, following: "true" },
    ]) {
      const res = await api().get("/api/articles").query(query).set(auth(alice.token));
      assert.equal(res.status, 400, JSON.stringify(query));
    }
  });

  test("feed status is for admins and flags feeds with nothing recent", async () => {
    const { token, user } = await signup("articles-admin@example.com");
    assert.equal((await api().get("/api/sites/status").set(auth(token))).status, 403);
    await User.updateOne({ _id: user.id }, { role: "admin" });
    const res = await api().get("/api/sites/status").set(auth(token));
    assert.equal(res.status, 200);
    const one = res.body.sites.find((s) => s.title === "One");
    assert.equal(one.articles, 25);
    // The test articles are dated January 2026, older than 30 days.
    assert.equal(one.stale, true);
    assert.equal(one.healthy, false);
  });
});
