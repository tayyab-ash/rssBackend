// Pins, Read Later, profile changes, site search and the contact form.
const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb } = require("./helpers");

const mongoose = require("mongoose");
const request = require("supertest");
const createApp = require("../app");
const { deleteOldArticles } = require("../lib/feeds/fetch");
const User = require("../models/User");
const Category = require("../models/Category");
const Site = require("../models/Site");
const Article = require("../models/Article");
const SavedArticle = require("../models/SavedArticle");

const app = createApp();
const api = () => request(app);
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const PASSWORD = "long-enough-1";

const signup = async (email) =>
  (await api().post("/api/auth/signup").send({ firstName: "A", lastName: "B", email, password: PASSWORD })).body;

let alice;
let bob;
let site;
let articles;

before(async () => {
  await startDb();
  const category = await Category.create({ key: "tech", name: "Tech", imageUrl: "/x.webp" });
  const base = { category: category._id, siteUrl: "https://e.com", iconUrl: "https://e.com/i.png" };
  site = await Site.create({ ...base, title: "Wired (US)", description: "Culture", feedUrl: "https://e.com/1" });
  await Site.create({ ...base, title: "ESPN", description: "Sports news", feedUrl: "https://e.com/2" });
  const hoursAgo = [1, 30, 24 * 40];
  articles = await Article.create(
    hoursAgo.map((h, i) => ({
      site: site._id,
      guid: `g${i}`,
      title: `Story ${i}`,
      link: `https://e.com/a${i}`,
      publishedAt: new Date(Date.now() - h * 3600000),
    }))
  );
  alice = await signup("alice@example.com");
  bob = await signup("bob@example.com");
});

after(stopDb);

const save = (who, article, body) => api().put(`/api/saved/${article.id}`).set(auth(who.token)).send(body);
const titles = (res) => res.body.articles.map((a) => a.title);

describe("pins and Read Later", () => {
  test("need a login", async () => {
    assert.equal((await api().get("/api/saved/pins")).status, 401);
    assert.equal((await api().put(`/api/saved/${articles[0].id}`).send({ pinned: true })).status, 401);
  });

  test("are separate lists, last added first, and private to each user", async () => {
    await save(alice, articles[0], { pinned: true });
    await save(alice, articles[2], { pinned: true, readLater: true });

    const pins = await api().get("/api/saved/pins").set(auth(alice.token));
    assert.deepEqual(titles(pins), ["Story 2", "Story 0"]);
    assert.equal(pins.body.articles[0].site.title, "Wired (US)");
    assert.equal(pins.body.articles[0].readLater, true);

    const later = await api().get("/api/saved/readlater").set(auth(alice.token));
    assert.deepEqual(titles(later), ["Story 2"]);
    assert.deepEqual(titles(await api().get("/api/saved/pins").set(auth(bob.token))), []);
  });

  test("page with a cursor", async () => {
    const first = await api().get("/api/saved/pins?limit=1").set(auth(alice.token));
    const second = await api()
      .get("/api/saved/pins")
      .query({ limit: 1, cursor: first.body.nextCursor })
      .set(auth(alice.token));
    assert.deepEqual([...titles(first), ...titles(second)], ["Story 2", "Story 0"]);
    assert.equal(second.body.nextCursor, null);
  });

  test("show on the articles list for the logged-in user only", async () => {
    const mine = await api().get("/api/articles").set(auth(alice.token));
    assert.deepEqual(mine.body.articles.map((a) => a.pinned), [true, false, true]);
    const guest = await api().get("/api/articles");
    assert.ok(guest.body.articles.every((a) => !a.pinned && !a.readLater));
  });

  test("saved articles outlive the retention period until they are removed", async () => {
    assert.equal(await deleteOldArticles(), 0);
    await save(alice, articles[2], { pinned: false });
    assert.equal(await deleteOldArticles(), 0);
    const off = await save(alice, articles[2], { readLater: false });
    assert.deepEqual(off.body, { pinned: false, readLater: false });
    assert.equal(await SavedArticle.countDocuments({ article: articles[2]._id }), 0);
    assert.equal(await deleteOldArticles(), 1);
  });

  test("refuse unknown articles, unknown lists and empty changes", async () => {
    const unknown = { id: new mongoose.Types.ObjectId().toString() };
    assert.equal((await save(alice, unknown, { pinned: true })).status, 404);
    assert.equal((await save(alice, articles[0], {})).status, 400);
    assert.equal((await api().get("/api/saved/nope").set(auth(alice.token))).status, 400);
  });
});

test("articles can be limited to the last hours", async () => {
  assert.deepEqual(titles(await api().get("/api/articles?hours=24")), ["Story 0"]);
  assert.deepEqual(titles(await api().get("/api/articles?hours=48")), ["Story 0", "Story 1"]);
});

test("article search needs every word, works with paging, and takes symbols literally", async () => {
  const site = await Site.findOne({ title: "ESPN" });
  await Article.create(
    ["Rain stops play (again)", "Rain in spring", "Spring play"].map((title, i) => ({
      site: site._id,
      guid: `search${i}`,
      title,
      description: i === 2 ? "A day of rain" : "",
      link: `https://e.com/s${i}`,
      publishedAt: new Date(Date.now() - (i + 100) * 3600000),
    }))
  );
  const search = (q, extra) => api().get("/api/articles").query({ search: q, ...extra });
  assert.deepEqual(titles(await search("RAIN play")), ["Rain stops play (again)", "Spring play"]);
  assert.deepEqual(titles(await search("(again)")), ["Rain stops play (again)"]);
  assert.deepEqual(titles(await search(".*")), []);
  const first = await search("rain", { limit: 2 });
  const second = await search("rain", { limit: 2, cursor: first.body.nextCursor });
  assert.deepEqual(titles(second), ["Spring play"]);
  await Article.deleteMany({ site: site._id });
});

test("site search matches title and description, and takes symbols literally", async () => {
  const search = async (q) =>
    (await api().get("/api/sites").query({ search: q })).body.sites.map((s) => s.title);
  assert.deepEqual(await search("wIrEd"), ["Wired (US)"]);
  assert.deepEqual(await search("sports"), ["ESPN"]);
  assert.deepEqual(await search("(us)"), ["Wired (US)"]);
  assert.deepEqual(await search(".*"), []);
});

describe("profile", () => {
  test("names change freely; a new email needs the password and must be free", async () => {
    const patch = (body) => api().patch("/api/auth/me").set(auth(bob.token)).send(body);
    assert.equal((await patch({ firstName: "Robert" })).body.user.firstName, "Robert");

    const noPassword = await patch({ email: "new@example.com" });
    assert.equal(noPassword.status, 400);
    assert.equal(noPassword.body.error.details[0].field, "currentPassword");
    assert.equal((await patch({ email: "alice@example.com", currentPassword: PASSWORD })).status, 409);
    const ok = await patch({ email: "New@example.com", currentPassword: PASSWORD });
    assert.equal(ok.body.user.email, "new@example.com");
  });

  test("role and other fields cannot be changed here", async () => {
    await api().patch("/api/auth/me").set(auth(bob.token)).send({ role: "admin", tokenVersion: 9 });
    const user = await User.findOne({ email: "new@example.com" });
    assert.equal(user.role, "user");
    assert.equal(user.tokenVersion, 0);
  });

  test("changing the password ends earlier logins and returns a working token", async () => {
    const change = (body) => api().post("/api/auth/password").set(auth(bob.token)).send(body);
    assert.equal((await change({ currentPassword: "wrong", newPassword: "another-long-1" })).status, 400);
    const res = await change({ currentPassword: PASSWORD, newPassword: "another-long-1" });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.tokenVersion, undefined);

    assert.equal((await api().get("/api/auth/me").set(auth(bob.token))).status, 401);
    assert.equal((await api().get("/api/auth/me").set(auth(res.body.token))).status, 200);
    const login = (password) => api().post("/api/auth/login").send({ email: "new@example.com", password });
    assert.equal((await login(PASSWORD)).status, 401);
    assert.equal((await login("another-long-1")).status, 200);
  });
});

test("contact messages are checked, stored and readable by admins only", async () => {
  const message = { firstName: "C", lastName: "D", email: "c@example.com", message: "Hello there, ZenFeed." };
  const bad = await api().post("/api/contact").send({ ...message, email: "x", message: "hi" });
  assert.deepEqual(bad.body.error.details.map((d) => d.field).sort(), ["email", "message"]);
  assert.equal((await api().post("/api/contact").send(message)).status, 201);

  assert.equal((await api().get("/api/contact").set(auth(alice.token))).status, 403);
  await User.updateOne({ _id: alice.user.id }, { role: "admin" });
  const list = await api().get("/api/contact").set(auth(alice.token));
  assert.equal(list.body.messages[0].message, message.message);
});

test("deleting a site removes its saved articles", async () => {
  assert.equal((await api().delete(`/api/sites/${site.id}`).set(auth(alice.token))).status, 204);
  assert.equal(await SavedArticle.countDocuments(), 0);
  assert.equal(await Article.countDocuments(), 0);
});
