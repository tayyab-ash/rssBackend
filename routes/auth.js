const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const User = require("../models/User");
const { jwtSecret, jwtExpiresIn } = require("../config");
const { requireAuth } = require("../middleware/auth");
const { validate, z } = require("../middleware/validate");
const { badRequest, conflict, unauthorized } = require("../lib/httpError");

const router = express.Router();

// Slows down password guessing: 20 tries per 15 minutes per address.
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => req.method === "GET",
    handler: (req, res) =>
      res.status(429).json({
        error: { code: "rate_limited", message: "Too many attempts. Try again in 15 minutes." },
      }),
  })
);

const email = z.email("Enter a valid email address.").trim().toLowerCase();
const name = z.string().trim().min(1, "Required.").max(50, "At most 50 characters.");

const newPassword = z
  .string()
  .min(8, "At least 8 characters.")
  .max(72, "At most 72 characters.");

const issueToken = (user) =>
  jwt.sign({ v: user.tokenVersion }, jwtSecret, { subject: user.id, expiresIn: jwtExpiresIn, algorithm: "HS256" });

const session = (user) => ({ token: issueToken(user), user });

router.post(
  "/signup",
  validate({
    body: z.object({
      firstName: name,
      lastName: name,
      email,
      password: newPassword,
    }),
  }),
  async (req, res) => {
    const { firstName, lastName, email, password } = req.valid.body;
    if (await User.exists({ email })) {
      throw conflict("An account with this email already exists.");
    }
    const user = await User.create({
      firstName,
      lastName,
      email,
      passwordHash: await bcrypt.hash(password, 12),
    });
    res.status(201).json(session(user));
  }
);

// Compared against when the email is unknown, so both cases take as long.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

router.post(
  "/login",
  validate({
    body: z.object({ email, password: z.string().min(1, "Required.").max(200) }),
  }),
  async (req, res) => {
    const { email, password } = req.valid.body;
    const user = await User.findOne({ email });
    const matches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !matches) {
      throw unauthorized("Email or password is incorrect.");
    }
    res.json(session(user));
  }
);

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// A wrong password here is a 400, not a 401: the login itself is still valid.
const checkCurrentPassword = async (user, password) => {
  if (!password || !(await bcrypt.compare(password, user.passwordHash))) {
    throw badRequest("Some fields are missing or not valid.", [
      { field: "currentPassword", message: "Your current password is not correct." },
    ]);
  }
};

// Changes your name or email. A new email needs the current password.
router.patch(
  "/me",
  requireAuth,
  validate({
    body: z.object({
      firstName: name.optional(),
      lastName: name.optional(),
      email: email.optional(),
      currentPassword: z.string().max(200).optional(),
    }),
  }),
  async (req, res) => {
    const { currentPassword, ...changes } = req.valid.body;
    const { user } = req;
    if (changes.email && changes.email !== user.email) {
      await checkCurrentPassword(user, currentPassword);
      if (await User.exists({ email: changes.email })) {
        throw conflict("An account with this email already exists.");
      }
    }
    user.set(changes);
    await user.save();
    res.json({ user });
  }
);

// Changes your password and ends every other login. Returns a new token.
router.post(
  "/password",
  requireAuth,
  validate({
    body: z.object({ currentPassword: z.string().min(1, "Required.").max(200), newPassword }),
  }),
  async (req, res) => {
    const { user } = req;
    await checkCurrentPassword(user, req.valid.body.currentPassword);
    user.passwordHash = await bcrypt.hash(req.valid.body.newPassword, 12);
    user.tokenVersion += 1;
    await user.save();
    res.json(session(user));
  }
);

module.exports = router;
