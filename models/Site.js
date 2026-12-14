const mongoose = require("mongoose");
const { Schema } = mongoose;

// A news site in the catalog. The feed fetcher reads feedUrl.
const SiteSchema = new Schema(
  {
    category: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    siteUrl: { type: String, required: true },
    iconUrl: { type: String, required: true },
    feedUrl: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Site", SiteSchema);
