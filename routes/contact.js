const express = require("express");
const { rateLimit } = require("express-rate-limit");
const ContactMessage = require("../models/ContactMessage");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, z } = require("../middleware/validate");

const router = express.Router();

const name = z.string().trim().min(1, "Required.").max(50, "At most 50 characters.");

router.post(
  "/",
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: { code: "rate_limited", message: "Too many messages. Try again in an hour." },
      }),
  }),
  validate({
    body: z.object({
      firstName: name,
      lastName: name,
      email: z.email("Enter a valid email address.").trim().toLowerCase(),
      message: z
        .string()
        .trim()
        .min(10, "At least 10 characters.")
        .max(5000, "At most 5000 characters."),
    }),
  }),
  async (req, res) => {
    await ContactMessage.create(req.valid.body);
    res.status(201).json({ received: true });
  }
);

router.get("/", requireAuth, requireAdmin, async (req, res) => {
  res.json({ messages: await ContactMessage.find().sort({ createdAt: -1 }).limit(100) });
});

module.exports = router;
