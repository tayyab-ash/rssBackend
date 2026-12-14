// A case-insensitive filter where every word must appear in one of the fields.
// Symbols are taken literally.
const searchFilter = (text, fields) => ({
  $and: text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map((word) => {
      const match = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      return { $or: fields.map((field) => ({ [field]: match })) };
    }),
});

module.exports = searchFilter;
