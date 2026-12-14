const mongoose = require("mongoose");
const { Schema } = mongoose;

const FolderSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

// Folder names are unique per user.
FolderSchema.index({ owner: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

module.exports = mongoose.model("Folder", FolderSchema);
