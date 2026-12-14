// API tests. They need MongoDB running locally (or TEST_MONGODB_URI) and use
// a throwaway database that is dropped at the end.
const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");

process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI || `mongodb://localhost:27017/zenfeed_test_${process.pid}`;
process.env.JWT_SECRET = "test-secret-that-is-long-enough-1234567890";
process.env.JWT_EXPIRES_IN = "1h";
process.env.CORS_ORIGINS = "http://localhost:3001";

const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const connectToMongo = require("../db");
const createApp = require("../app");
const User = require("../models/User");
const Category = require("../models/Category");
const Site = require("../models/Site");
const Folder = require("../models/Folder");
const Subscription = require("../models/Subscription");

const app = createApp();
const api = () => request(app);
const auth = (token) => ({ Authorization: `Bearer ${token}` });

let site;
const signup = async (email, extra = {}) => {
  const res = await api()
    .post("/api/auth/signup")
    .send({ firstName: "Test", lastName: "User", email, password: "long-enough-1", ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
};

before(async () => {
  await connectToMongo();
  await Promise.all([User, Category, Site, Folder, Subscription].map((m) => m.init()));
  const category = await Category.create({ key: "tech", name: "Technology", imageUrl: "/x.webp" });
  site = await Site.create({
    category: category._id,
    title: "Example",
    siteUrl: "https://example.com",
    iconUrl: "https://example.com/icon.png",
    feedUrl: "https://example.com/feed",
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe("accounts", () => {
  test("signup returns a token that works, and never the password", async () => {
    const { token, user } = await signup("Alice@Example.com");
    assert.equal(user.email, "alice@example.com");
    assert.equal(user.passwordHash, undefined);
    assert.equal(user._id, undefined);

    const me = await api().get("/api/auth/me").set(auth(token));
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, user.id);
  });

  test("the same email cannot sign up twice, whatever the case", async () => {
    const res = await api()
      .post("/api/auth/signup")
      .send({ firstName: "A", lastName: "B", email: "ALICE@example.com", password: "long-enough-1" });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "conflict");
  });

  test("signup lists every invalid field", async () => {
    const res = await api()
      .post("/api/auth/signup")
      .send({ firstName: "", email: "not-an-email", password: "short" });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "validation_failed");
    const fields = res.body.error.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ["email", "firstName", "lastName", "password"]);
  });

  test("login works with the right password only", async () => {
    const ok = await api()
      .post("/api/auth/login")
      .send({ email: "alice@example.com", password: "long-enough-1" });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);

    for (const body of [
      { email: "alice@example.com", password: "wrong-password" },
      { email: "nobody@example.com", password: "long-enough-1" },
    ]) {
      const bad = await api().post("/api/auth/login").send(body);
      assert.equal(bad.status, 401);
      assert.equal(bad.body.error.message, "Email or password is incorrect.");
    }
  });

  test("login rejects objects in place of strings", async () => {
    const res = await api()
      .post("/api/auth/login")
      .send({ email: { $ne: "" }, password: { $ne: "" } });
    assert.equal(res.status, 400);
  });

  test("missing, forged, expired and deleted-account tokens are refused", async () => {
    const { token, user } = await signup("temp@example.com");
    const forged = jwt.sign({}, "some-other-secret-of-sufficient-length", { subject: user.id });
    const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET, {
      subject: user.id,
    });

    assert.equal((await api().get("/api/auth/me")).status, 401);
    assert.equal((await api().get("/api/auth/me").set(auth("garbage"))).status, 401);
    assert.equal((await api().get("/api/auth/me").set(auth(forged))).status, 401);
    assert.equal((await api().get("/api/auth/me").set(auth(expired))).status, 401);

    await User.deleteOne({ _id: user.id });
    const gone = await api().get("/api/auth/me").set(auth(token));
    assert.equal(gone.status, 401);
    assert.equal(gone.body.error.code, "unauthorized");
  });
});

describe("folders", () => {
  let alice;
  let bob;
  let aliceFolder;

  before(async () => {
    alice = await signup("folders-alice@example.com");
    bob = await signup("folders-bob@example.com");
    const res = await api().post("/api/folders").set(auth(alice.token)).send({ name: "Tech" });
    assert.equal(res.status, 201);
    aliceFolder = res.body.folder;
  });

  test("need a login", async () => {
    assert.equal((await api().get("/api/folders")).status, 401);
    assert.equal((await api().post("/api/folders").send({ name: "X" })).status, 401);
  });

  test("each user sees only their own folders", async () => {
    const mine = await api().get("/api/folders").set(auth(alice.token));
    assert.deepEqual(mine.body.folders.map((f) => f.name), ["Tech"]);

    const theirs = await api().get("/api/folders").set(auth(bob.token));
    assert.deepEqual(theirs.body.folders, []);
  });

  test("another user cannot rename, delete or add to someone's folder", async () => {
    const id = aliceFolder.id;
    const attempts = [
      api().patch(`/api/folders/${id}`).send({ name: "Mine now" }),
      api().delete(`/api/folders/${id}`),
      api().post(`/api/folders/${id}/sites`).send({ siteId: site.id }),
      api().delete(`/api/folders/${id}/sites/${site.id}`),
    ];
    for (const attempt of attempts) {
      const res = await attempt.set(auth(bob.token));
      assert.equal(res.status, 404);
    }
    const still = await Folder.findById(id);
    assert.equal(still.name, "Tech");
  });

  test("folder names are unique per user, ignoring case", async () => {
    const dup = await api().post("/api/folders").set(auth(alice.token)).send({ name: "tech" });
    assert.equal(dup.status, 409);
    const otherUser = await api().post("/api/folders").set(auth(bob.token)).send({ name: "Tech" });
    assert.equal(otherUser.status, 201);
  });

  test("follow, list, refuse duplicates, and unfollow a site", async () => {
    const url = `/api/folders/${aliceFolder.id}/sites`;
    const follow = await api().post(url).set(auth(alice.token)).send({ siteId: site.id });
    assert.equal(follow.status, 201);

    const again = await api().post(url).set(auth(alice.token)).send({ siteId: site.id });
    assert.equal(again.status, 409);

    const unknown = await api()
      .post(url)
      .set(auth(alice.token))
      .send({ siteId: new mongoose.Types.ObjectId().toString() });
    assert.equal(unknown.status, 404);

    const list = await api().get("/api/folders").set(auth(alice.token));
    assert.deepEqual(list.body.folders[0].sites.map((s) => s.title), ["Example"]);

    const unfollow = await api().delete(`${url}/${site.id}`).set(auth(alice.token));
    assert.equal(unfollow.status, 204);
  });

  test("renaming and deleting a folder; deleting removes its follows", async () => {
    const created = await api().post("/api/folders").set(auth(alice.token)).send({ name: "Old" });
    const id = created.body.folder.id;
    await api().post(`/api/folders/${id}/sites`).set(auth(alice.token)).send({ siteId: site.id });

    const renamed = await api().patch(`/api/folders/${id}`).set(auth(alice.token)).send({ name: "New" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.folder.name, "New");

    const deleted = await api().delete(`/api/folders/${id}`).set(auth(alice.token));
    assert.equal(deleted.status, 204);
    assert.equal(await Subscription.countDocuments({ folder: id }), 0);
  });

  test("invalid IDs are a 400, not a server error", async () => {
    const res = await api().delete("/api/folders/not-an-id").set(auth(alice.token));
    assert.equal(res.status, 400);
  });
});

describe("catalog", () => {
  test("anyone can list categories and sites, filtered by category", async () => {
    const categories = await api().get("/api/categories");
    assert.deepEqual(categories.body.categories.map((c) => c.key), ["tech"]);

    const sites = await api().get("/api/sites?category=tech");
    assert.equal(sites.body.sites.length, 1);
    assert.equal((await api().get("/api/sites?category=nope")).status, 404);
  });

  test("only admins can add or change sites", async () => {
    const { token, user } = await signup("catalog-user@example.com");
    const newSite = {
      category: site.category.toString(),
      title: "Another",
      siteUrl: "https://another.example",
      iconUrl: "https://another.example/icon.png",
      feedUrl: "https://another.example/feed",
    };
    assert.equal((await api().post("/api/sites").send(newSite)).status, 401);
    assert.equal((await api().post("/api/sites").set(auth(token)).send(newSite)).status, 403);

    await User.updateOne({ _id: user.id }, { role: "admin" });
    const badUrl = await api()
      .post("/api/sites")
      .set(auth(token))
      .send({ ...newSite, feedUrl: "javascript:alert(1)" });
    assert.equal(badUrl.status, 400);

    const created = await api().post("/api/sites").set(auth(token)).send(newSite);
    assert.equal(created.status, 201);

    const patched = await api()
      .patch(`/api/sites/${created.body.site.id}`)
      .set(auth(token))
      .send({ title: "Renamed" });
    assert.equal(patched.body.site.title, "Renamed");
  });
});

describe("errors", () => {
  test("unknown endpoints and broken JSON get the standard error shape", async () => {
    const missing = await api().get("/api/nope");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, "not_found");

    const broken = await api()
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    assert.equal(broken.status, 400);
    assert.equal(broken.body.error.code, "invalid_json");
  });

  test("security headers are set and only listed origins get CORS", async () => {
    const res = await api().get("/api/categories").set("Origin", "https://evil.example");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.headers["access-control-allow-origin"], undefined);

    const ok = await api().get("/api/categories").set("Origin", "http://localhost:3001");
    assert.equal(ok.headers["access-control-allow-origin"], "http://localhost:3001");
  });
});
