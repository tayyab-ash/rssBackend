// An error that becomes an HTTP response: { error: { code, message, details } }.
class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

module.exports = {
  HttpError,
  badRequest: (message, details) =>
    new HttpError(400, "validation_failed", message, details),
  unauthorized: (message = "Log in to continue.") =>
    new HttpError(401, "unauthorized", message),
  forbidden: (message = "You are not allowed to do that.") =>
    new HttpError(403, "forbidden", message),
  notFound: (message = "Not found.") => new HttpError(404, "not_found", message),
  conflict: (message) => new HttpError(409, "conflict", message),
};
