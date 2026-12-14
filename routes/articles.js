const express = require("express");
const Article = require("../models/Article");
const Folder = require("../models/Folder");
const Subscription = require("../models/Subscription");
const { optionalAuth } = require("../middleware/auth");
const { validate, objectId, z } = require("../middleware/validate");
const { badRequest, notFound, unauthorized } = require("../lib/httpError");

const router = express.Router();

// A cursor is the last article of a page: its date and ID, so pages never
// skip or repeat articles that share a date.
const encodeCursor = (article) =>
  Buffer.from(`${article.publishedAt.toISOString()}_${article._id}`).toString("base64url");

const decodeCursor = (cursor) => {
  const [date, id] = Buffer.from(cursor, "base64url").toString().split("_");
  const publishedAt = new Date(date);
  if (Number.isNaN(publishedAt.getTime()) || !/^[a-f0-9]{24}$/.test(id || "")) {
    throw badRequest("Some fields are missing or not valid.", [
      { field: "cursor", message: "Not a valid cursor." },
    ]);
  }
  return { publishedAt, id };
};

// GET /api/articles
//   ?site=<id>        one site (anyone)
//   ?folder=<id>      sites followed in one of your folders (login)
//   ?following=true   every site you follow (login)
//   nothing           newest articles from every site
//   &limit=1..50 (default 20)  &cursor=<nextCursor from the previous page>
router.get(
  "/",
  optionalAuth,
  validate({
    query: z
      .object({
        site: objectId.optional(),
        folder: objectId.optional(),
        following: z.enum(["true", "false"]).optional(),
        limit: z.coerce.number().int().min(1).max(50).default(20),
        cursor: z.string().max(200).optional(),
      })
      .refine((q) => [q.site, q.folder, q.following === "true"].filter(Boolean).length <= 1, {
        message: "Use only one of site, folder or following.",
      }),
  }),
  async (req, res) => {
    const { site, folder, following, limit, cursor } = req.valid.query;
    const filter = {};

    if (site) {
      filter.site = site;
    } else if (folder || following === "true") {
      if (!req.user) throw unauthorized();
      const scope = { owner: req.user._id };
      if (folder) {
        if (!(await Folder.exists({ _id: folder, owner: req.user._id }))) {
          throw notFound("No such folder.");
        }
        scope.folder = folder;
      }
      filter.site = { $in: await Subscription.distinct("site", scope) };
    }

    if (cursor) {
      const after = decodeCursor(cursor);
      filter.$or = [
        { publishedAt: { $lt: after.publishedAt } },
        { publishedAt: after.publishedAt, _id: { $lt: after.id } },
      ];
    }

    const page = await Article.find(filter)
      .sort({ publishedAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate("site", "title iconUrl siteUrl");

    const articles = page.slice(0, limit);
    res.json({
      articles,
      nextCursor: page.length > limit ? encodeCursor(articles[articles.length - 1]) : null,
    });
  }
);

module.exports = router;
