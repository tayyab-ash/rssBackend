const Article = require("../models/Article");
const SavedArticle = require("../models/SavedArticle");
const Subscription = require("../models/Subscription");

// Removes everything that belongs to a deleted site: follows, articles, and
// the pins and Read Later entries for those articles.
const deleteSiteData = async (siteId) => {
  const articles = await Article.distinct("_id", { site: siteId });
  await Promise.all([
    Subscription.deleteMany({ site: siteId }),
    SavedArticle.deleteMany({ article: { $in: articles } }),
    Article.deleteMany({ site: siteId }),
  ]);
};

module.exports = deleteSiteData;
