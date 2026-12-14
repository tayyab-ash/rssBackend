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
  if (!user || (payload.v || 0) !== user.tokenVersion) {
    return next(unauthorized("Your login has expired. Log in again."));
  }
  req.user = user;
  next();
};

// Like requireAuth, but lets requests without a token through as guests.
// A token that is present but invalid is still refused.
const optionalAuth = (req, res, next) =>
  req.get("authorization") ? requireAuth(req, res, next) : next();

const requireAdmin = (req, res, next) =>
  req.user.role === "admin" ? next() : next(forbidden());

module.exports = { requireAuth, optionalAuth, requireAdmin };
