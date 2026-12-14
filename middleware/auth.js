const jwt = require("jsonwebtoken");
const { jwtSecret } = require("../config");
const User = require("../models/User");
const { unauthorized, forbidden } = require("../lib/httpError");

// Requires "Authorization: Bearer <token>" for an account that still exists.
const requireAuth = async (req, res, next) => {
  const [scheme, token] = (req.get("authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return next(unauthorized());
  }

  let payload;
  try {
    payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return next(unauthorized("Your login has expired. Log in again."));
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    return next(unauthorized("Your login has expired. Log in again."));
  }
  req.user = user;
  next();
};

const requireAdmin = (req, res, next) =>
  req.user.role === "admin" ? next() : next(forbidden());

module.exports = { requireAuth, requireAdmin };
