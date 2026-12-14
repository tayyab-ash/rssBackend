const mongoose = require("mongoose");
const { Schema } = mongoose;

// A user following a site inside one of their folders. It links to the site
// instead of copying it, so catalog fixes reach every follower.
const SubscriptionSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    folder: { type: Schema.Types.ObjectId, ref: "Folder", required: true },
    site: { type: Schema.Types.ObjectId, ref: "Site", required: true, index: true },
  },
  { timestamps: true }
);

SubscriptionSchema.index({ folder: 1, site: 1 }, { unique: true });

module.exports = mongoose.model("Subscription", SubscriptionSchema);
