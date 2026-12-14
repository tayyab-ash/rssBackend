const mongoose = require("mongoose");
const { Schema } = mongoose;

// One article from a site's feed. guid identifies it within that site, so the
// same article is stored once however often the feed is read.
const ArticleSchema = new Schema(
  {
    site: { type: Schema.Types.ObjectId, ref: "Site", required: true },
    guid: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    link: { type: String, required: true },
    imageUrl: { type: String, default: null },
    author: { type: String, default: null },
    publishedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

ArticleSchema.index({ site: 1, guid: 1 }, { unique: true });
ArticleSchema.index({ site: 1, publishedAt: -1, _id: -1 });
ArticleSchema.index({ publishedAt: -1, _id: -1 });

ArticleSchema.set("toJSON", {
  virtuals: true,
  versionKey: false,
  transform: (doc, ret) => {
    delete ret._id;
    delete ret.guid;
    delete ret.updatedAt;
    return ret;
  },
});

module.exports = mongoose.model("Article", ArticleSchema);
