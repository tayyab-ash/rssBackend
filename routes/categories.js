const express = require("express");
const Category = require("../models/Category");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { validate, z } = require("../middleware/validate");

const router = express.Router();

router.get("/", async (req, res) => {
  const categories = await Category.find().sort({ position: 1, name: 1 });
  res.json({ categories });
});

router.post(
  "/",
  requireAuth,
  requireAdmin,
  validate({
    body: z.object({
      key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "2 to 30 letters, numbers or dashes."),
      name: z.string().trim().min(2).max(40),
      imageUrl: z.string().trim().min(1).max(500),
      position: z.number().int().optional(),
    }),
  }),
  async (req, res) => {
    const category = await Category.create(req.valid.body);
    res.status(201).json({ category });
  }
);

module.exports = router;
