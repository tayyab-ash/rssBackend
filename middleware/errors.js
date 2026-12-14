const { HttpError, notFound: notFoundError } = require("../lib/httpError");

const notFound = (req, res, next) => next(notFoundError("No such endpoint."));

// Every error leaves the API in the same shape: { error: { code, message } }.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let error = err;

  if (err.type === "entity.parse.failed") {
    error = new HttpError(400, "invalid_json", "The request body is not valid JSON.");
  } else if (err.type === "entity.too.large") {
    error = new HttpError(413, "too_large", "The request body is too large.");
  } else if (err.code === 11000) {
    error = new HttpError(409, "conflict", "That already exists.");
  } else if (!(err instanceof HttpError)) {
    console.error(err);
    error = new HttpError(500, "internal", "Something went wrong on our side.");
  }

  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.details && { details: error.details }),
    },
  });
};

module.exports = { notFound, errorHandler };
