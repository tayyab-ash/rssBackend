const express = require("express");
const Category = require("../models/Category");
const Site = require("../models/Site");
const Subscription = require("../models/Subscription");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, objectId, webUrl, z } = require("../middleware/validate");
const { badRequest, notFound } = require("../lib/httpError");

const router = express.Router();

router.get(
  "/",
  validate({ query: z.object({ category: z.string().trim().toLowerCase().optional() }) }),
  async (req, res) => {
    const filter = {};
    if (req.valid.query.category) {
      const category = await Category.findOne({ key: req.valid.query.category });
      if (!category) throw notFound("No such category.");
      filter.category = category._id;
    }
    const sites = await Site.find(filter).sort({ title: 1 });
    res.json({ sites });
  }
);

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

router.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  validate({ params: z.object({ id: objectId }) }),
  async (req, res) => {
    const site = await Site.findByIdAndDelete(req.valid.params.id);
    if (!site) throw notFound("No such site.");
    await Subscription.deleteMany({ site: site._id });
    res.status(204).end();
  }
);

module.exports = router;
