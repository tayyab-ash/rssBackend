const express = require("express");
const Folder = require("../models/Folder");
const Site = require("../models/Site");
const Subscription = require("../models/Subscription");
const { requireAuth } = require("../middleware/auth");
const { validate, objectId, z } = require("../middleware/validate");
const { conflict, notFound } = require("../lib/httpError");

const router = express.Router();
router.use(requireAuth);

const folderName = z.string().trim().min(1, "Required.").max(50, "At most 50 characters.");
const folderParams = z.object({ id: objectId });

// Only finds folders that belong to the logged-in user. Someone else's
// folder looks the same as a missing one.
const findOwnFolder = async (req) => {
  const folder = await Folder.findOne({ _id: req.valid.params.id, owner: req.user._id });
  if (!folder) throw notFound("No such folder.");
  return folder;
};

const nameTaken = () => conflict("You already have a folder with this name.");

// Every folder of the user, each with the sites followed in it.
router.get("/", async (req, res) => {
  const [folders, subscriptions] = await Promise.all([
    Folder.find({ owner: req.user._id }).sort({ createdAt: 1 }),
    Subscription.find({ owner: req.user._id }).sort({ createdAt: 1 }).populate("site"),
  ]);
  res.json({
    folders: folders.map((folder) => ({
      ...folder.toJSON(),
      sites: subscriptions
        .filter((s) => s.site && s.folder.equals(folder._id))
        .map((s) => s.site),
    })),
  });
});

router.post("/", validate({ body: z.object({ name: folderName }) }), async (req, res) => {
  try {
    const folder = await Folder.create({ owner: req.user._id, name: req.valid.body.name });
    res.status(201).json({ folder: { ...folder.toJSON(), sites: [] } });
  } catch (error) {
    throw error.code === 11000 ? nameTaken() : error;
  }
});

router.patch(
  "/:id",
  validate({ params: folderParams, body: z.object({ name: folderName }) }),
  async (req, res) => {
    const folder = await findOwnFolder(req);
    folder.name = req.valid.body.name;
    try {
      await folder.save();
    } catch (error) {
      throw error.code === 11000 ? nameTaken() : error;
    }
    res.json({ folder });
  }
);

// Deleting a folder also unfollows the sites in it.
router.delete("/:id", validate({ params: folderParams }), async (req, res) => {
  const folder = await findOwnFolder(req);
  await Subscription.deleteMany({ folder: folder._id });
  await folder.deleteOne();
  res.status(204).end();
});

router.post(
  "/:id/sites",
  validate({ params: folderParams, body: z.object({ siteId: objectId }) }),
  async (req, res) => {
    const folder = await findOwnFolder(req);
    const site = await Site.findById(req.valid.body.siteId);
    if (!site) throw notFound("No such site.");
    try {
      await Subscription.create({ owner: req.user._id, folder: folder._id, site: site._id });
    } catch (error) {
      throw error.code === 11000 ? conflict("You already follow this site in this folder.") : error;
    }
    res.status(201).json({ site });
  }
);

router.delete(
  "/:id/sites/:siteId",
  validate({ params: z.object({ id: objectId, siteId: objectId }) }),
  async (req, res) => {
    const folder = await findOwnFolder(req);
    const removed = await Subscription.findOneAndDelete({
      folder: folder._id,
      site: req.valid.params.siteId,
    });
    if (!removed) throw notFound("You do not follow this site in this folder.");
    res.status(204).end();
  }
);

module.exports = router;
