const express = require("express");
const Article = require("../models/Article");
const SavedArticle = require("../models/SavedArticle");
const { requireAuth } = require("../middleware/auth");
const { validate, objectId, z } = require("../middleware/validate");
const { encodeCursor, afterCursor } = require("../lib/cursor");
const { notFound } = require("../lib/httpError");

const router = express.Router();
router.use(requireAuth);

const DATE_FIELD = { pins: "pinnedAt", readlater: "readLaterAt" };

// Your pins or Read Later list, last added first.
router.get(
  "/:list",
  validate({
    params: z.object({ list: z.enum(["pins", "readlater"]) }),
    query: z.object({
      limit: z.coerce.number().int().min(1).max(50).default(20),
      cursor: z.string().max(200).optional(),
    }),
  }),
  async (req, res) => {
    const { limit, cursor } = req.valid.query;
    const field = DATE_FIELD[req.valid.params.list];
    const page = await SavedArticle.find({
      owner: req.user._id,
      [field]: { $ne: null },
      ...(cursor && afterCursor(cursor, field)),
    })
      .sort({ [field]: -1, _id: -1 })
      .limit(limit + 1)
      .populate({ path: "article", populate: { path: "site", select: "title iconUrl siteUrl" } });

    const entries = page.slice(0, limit);
    const last = entries[entries.length - 1];
    res.json({
      articles: entries
        .filter((entry) => entry.article)
        .map((entry) => ({
          ...entry.article.toJSON(),
          pinned: Boolean(entry.pinnedAt),
          readLater: Boolean(entry.readLaterAt),
        })),
      nextCursor: page.length > limit ? encodeCursor(last[field], last._id) : null,
    });
  }
);

// Puts an article on your lists or takes it off: { pinned, readLater }.
// A field that is left out stays as it is.
router.put(
  "/:articleId",
  validate({
    params: z.object({ articleId: objectId }),
    body: z
      .object({ pinned: z.boolean().optional(), readLater: z.boolean().optional() })
      .refine((b) => b.pinned !== undefined || b.readLater !== undefined, {
        message: "Give pinned, readLater or both.",
      }),
  }),
  async (req, res) => {
    const { pinned, readLater } = req.valid.body;
    const key = { owner: req.user._id, article: req.valid.params.articleId };
    if (!(await Article.exists({ _id: key.article }))) throw notFound("No such article.");

    const now = new Date();
    const changes = {};
    if (pinned !== undefined) changes.pinnedAt = pinned ? now : null;
    if (readLater !== undefined) changes.readLaterAt = readLater ? now : null;

    const entry = await SavedArticle.findOneAndUpdate(
      key,
      { $set: changes },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    // On neither list any more: nothing left to remember.
    await SavedArticle.deleteOne({ ...key, pinnedAt: null, readLaterAt: null });
    res.json({ pinned: Boolean(entry.pinnedAt), readLater: Boolean(entry.readLaterAt) });
  }
);

module.exports = router;
