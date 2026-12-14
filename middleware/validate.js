const { z } = require("zod");
const { badRequest } = require("../lib/httpError");

// Checks req.body, req.params and req.query against zod schemas and replaces
// them with the parsed values. Fails with 400 and a list of field problems.
const validate = (schemas) => (req, res, next) => {
  const problems = [];
  const parsed = {};
  for (const part of ["params", "query", "body"]) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) {
      parsed[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        problems.push({ field: issue.path.join("."), message: issue.message });
      }
    }
  }
  if (problems.length) {
    return next(badRequest("Some fields are missing or not valid.", problems));
  }
  // Express 5 makes req.query a getter, so parsed values go on req.valid.
  req.valid = parsed;
  next();
};

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Not a valid ID.");
const webUrl = z.url({ protocol: /^https?$/, message: "Must be an http or https address." });

module.exports = { validate, objectId, webUrl, z };
