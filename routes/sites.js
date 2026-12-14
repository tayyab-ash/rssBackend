const express = require("express");
const Category = require("../models/Category");
const Site = require("../models/Site");
const Article = require("../models/Article");
const deleteSiteData = require("../lib/deleteSiteData");
const { fetchSite } = require("../lib/feeds/fetch");
const { feeds } = require("../config");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, objectId, webUrl, z } = require("../middleware/validate");
const { badRequest, notFound } = require("../lib/httpError");

const router = express.Router();

router.get(
  "/",
  validate({
    query: z.object({
      category: z.string().trim().toLowerCase().optional(),
      search: z.string().trim().max(100).optional(),
    }),
  }),
  async (req, res) => {
    const filter = {};
    if (req.valid.query.category) {
      const category = await Category.findOne({ key: req.valid.query.category });
      if (!category) throw notFound("No such category.");
      filter.category = category._id;
    }
    if (req.valid.query.search) {
      const escaped = req.valid.query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(escaped, "i");
      filter.$or = [{ title: match }, { description: match }];
    }
    const sites = await Site.find(filter).sort({ title: 1 });
    res.json({ sites });
  }
);

const isStale = (stored) =>
  !stored || Date.now() - stored.newest.getTime() > feeds.retentionDays * 86400000;

// Feed health for every site: when it was last read, and the last problem.
router.get("/status", requireAuth, requireAdmin, async (req, res) => {
  const [sites, counts] = await Promise.all([
    Site.find().sort({ title: 1 }),
    Article.aggregate([{ $group: { _id: "$site", count: { $sum: 1 }, newest: { $max: "$publishedAt" } } }]),
  ]);
  const bySite = new Map(counts.map((c) => [String(c._id), c]));
  res.json({
    sites: sites.map((site) => {
      const status = site.fetchStatus || {};
      const stored = bySite.get(String(site._id));
      return {
        id: site.id,
        title: site.title,
        feedUrl: site.feedUrl,
        healthy: !status.failures && !isStale(stored),
        // Answers, but has published nothing for as long as articles are kept.
        stale: isStale(stored),
        failures: status.failures || 0,
        lastError: status.lastError || null,
        lastAttemptAt: status.lastAttemptAt || null,
        lastSuccessAt: status.lastSuccessAt || null,
        articles: stored ? stored.count : 0,
        newestArticleAt: stored ? stored.newest : null,
      };
    }),
  });
});

const siteFields = {
  category: objectId,
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300),
  siteUrl: webUrl,
  iconUrl: webUrl,
  feedUrl: webUrl,
};

const checkCategory = async (id) => {
  if (id && !(await Category.exists({ _id: id }))) {
    throw badRequest("Some fields are missing or not valid.", [
      { field: "category", message: "No such category." },
    ]);
  }
};

router.post(
  "/",
  requireAuth,
  requireAdmin,
  validate({ body: z.object(siteFields).partial({ description: true }) }),
  async (req, res) => {
    await checkCategory(req.valid.body.category);
    const site = await Site.create(req.valid.body);
    res.status(201).json({ site });
  }
);

router.patch(
  "/:id",
  requireAuth,
  requireAdmin,
  validate({ params: z.object({ id: objectId }), body: z.object(siteFields).partial() }),
  async (req, res) => {
    await checkCategory(req.valid.body.category);
    const site = await Site.findByIdAndUpdate(req.valid.params.id, req.valid.body, {
      returnDocument: "after",
      runValidators: true,
    });
    if (!site) throw notFound("No such site.");
    res.json({ site });
  }
);

// Reads one site's feed now, for example right after adding it.
router.post(
  "/:id/fetch",
  requireAuth,
  requireAdmin,
  validate({ params: z.object({ id: objectId }) }),
  async (req, res) => {
    const site = await Site.findById(req.valid.params.id);
    if (!site) throw notFound("No such site.");
    res.json({ result: await fetchSite(site) });
  }
);

router.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  validate({ params: z.object({ id: objectId }) }),
  async (req, res) => {
    const site = await Site.findByIdAndDelete(req.valid.params.id);
    if (!site) throw notFound("No such site.");
    await deleteSiteData(site._id);
    res.status(204).end();
  }
);

module.exports = router;
