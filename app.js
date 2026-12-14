const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { corsOrigins, trustProxy } = require("./config");
const { notFound, errorHandler } = require("./middleware/errors");

const createApp = () => {
  const app = express();
  app.set("trust proxy", trustProxy);

  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: "100kb" }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 1000,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (req, res) =>
        res.status(429).json({
          error: { code: "rate_limited", message: "Too many requests. Try again later." },
        }),
    })
  );

  app.use("/api/auth", require("./routes/auth"));
  app.use("/api/categories", require("./routes/categories"));
  app.use("/api/sites", require("./routes/sites"));
  app.use("/api/folders", require("./routes/folders"));
  app.use("/api/articles", require("./routes/articles"));
  app.use("/api/saved", require("./routes/saved"));
  app.use("/api/contact", require("./routes/contact"));

  app.use(notFound);
  app.use(errorHandler);
  return app;
};

module.exports = createApp;
