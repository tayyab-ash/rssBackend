const mongoose = require("mongoose");
const { Schema } = mongoose;

// An article a user pinned, put on their Read Later list, or both. The dates
// say when, so lists show the latest first; null means not on that list.
const SavedArticleSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    article: { type: Schema.Types.ObjectId, ref: "Article", required: true, index: true },
    pinnedAt: { type: Date, default: null },
    readLaterAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SavedArticleSchema.index({ owner: 1, article: 1 }, { unique: true });
SavedArticleSchema.index({ owner: 1, pinnedAt: -1, _id: -1 });
SavedArticleSchema.index({ owner: 1, readLaterAt: -1, _id: -1 });

module.exports = mongoose.model("SavedArticle", SavedArticleSchema);
