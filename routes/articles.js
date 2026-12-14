const express = require("express");
const Article = require("../models/Article");
const Folder = require("../models/Folder");
const Subscription = require("../models/Subscription");
const { optionalAuth } = require("../middleware/auth");
const { validate, objectId, z } = require("../middleware/validate");
const { encodeCursor, afterCursor } = require("../lib/cursor");
const searchFilter = require("../lib/searchFilter");
const withSavedState = require("../lib/withSavedState");
const { notFound, unauthorized } = require("../lib/httpError");

const router = express.Router();

// GET /api/articles
//   ?site=<id>        one site (anyone)
//   ?folder=<id>      sites followed in one of your folders (login)
//   ?following=true   every site you follow (login)
//   nothing           newest articles from every site
//   &search=<text>    every word must be in the title or description
//   &hours=<n>        only articles from the last n hours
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
        search: z.string().trim().max(100).optional(),
        hours: z.coerce.number().int().min(1).max(720).optional(),
        limit: z.coerce.number().int().min(1).max(50).default(20),
        cursor: z.string().max(200).optional(),
      })
      .refine((q) => [q.site, q.folder, q.following === "true"].filter(Boolean).length <= 1, {
        message: "Use only one of site, folder or following.",
      }),
  }),
  async (req, res) => {
    const { site, folder, following, search, hours, limit, cursor } = req.valid.query;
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

    if (search) Object.assign(filter, searchFilter(search, ["title", "description"]));
    if (hours) filter.publishedAt = { $gte: new Date(Date.now() - hours * 3600000) };
    if (cursor) Object.assign(filter, afterCursor(cursor, "publishedAt"));

    const page = await Article.find(filter)
      .sort({ publishedAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate("site", "title iconUrl siteUrl");

    const articles = page.slice(0, limit);
    const last = articles[articles.length - 1];
    res.json({
      articles: await withSavedState(articles, req.user),
      nextCursor: page.length > limit ? encodeCursor(last.publishedAt, last._id) : null,
    });
  }
);

module.exports = router;
