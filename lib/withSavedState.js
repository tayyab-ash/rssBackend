const SavedArticle = require("../models/SavedArticle");

// Adds pinned and readLater to each article, for the given user.
const withSavedState = async (articles, user) => {
  const saved = user
    ? await SavedArticle.find({ owner: user._id, article: { $in: articles.map((a) => a._id) } })
    : [];
  const byArticle = new Map(saved.map((s) => [String(s.article), s]));
  return articles.map((article) => {
    const entry = byArticle.get(article.id);
    return {
      ...article.toJSON(),
      pinned: Boolean(entry && entry.pinnedAt),
      readLater: Boolean(entry && entry.readLaterAt),
    };
  });
};

module.exports = withSavedState;
