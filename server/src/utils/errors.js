export class AppError extends Error {
  constructor(statusCode, message, { expose = true, issues = undefined, code = undefined } = {}) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.expose = expose;
    this.issues = issues;
    this.code = code;
  }
}

export function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
