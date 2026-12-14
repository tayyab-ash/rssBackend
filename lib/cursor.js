const { badRequest } = require("./httpError");

// Paging for lists sorted by a date, newest first. A cursor is the last entry
// of a page: its date and ID, so pages never skip or repeat entries that
// share a date.
const encodeCursor = (date, id) =>
  Buffer.from(`${date.toISOString()}_${id}`).toString("base64url");

// The filter for everything after the cursor, when sorting by `field`.
const afterCursor = (cursor, field) => {
  const [rawDate, id] = Buffer.from(cursor, "base64url").toString().split("_");
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime()) || !/^[a-f0-9]{24}$/.test(id || "")) {
    throw badRequest("Some fields are missing or not valid.", [
      { field: "cursor", message: "Not a valid cursor." },
    ]);
  }
  return { $or: [{ [field]: { $lt: date } }, { [field]: date, _id: { $lt: id } }] };
};

module.exports = { encodeCursor, afterCursor };
