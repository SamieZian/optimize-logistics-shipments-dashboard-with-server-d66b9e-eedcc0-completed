const Shipment = require('../models/Shipment');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const STATUSES = Shipment.schema.path('status').enumValues;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

// Very deep nesting is left unparsed, as a single key such as "[f][$ne]".
const OPERATOR_KEY = /(^|[[.])\$/;

function hasOperatorKey(value) {
  if (value === null || typeof value !== 'object') return false;
  return Object.keys(value).some((key) => OPERATOR_KEY.test(key) || hasOperatorKey(value[key]));
}

// Express turns ?status[$ne]=x into { status: { $ne: 'x' } }.
function rejectMongoOperators(req, res, next) {
  if (hasOperatorKey(req.query)) {
    return next(badRequest('Query parameters must not contain MongoDB operators'));
  }
  next();
}

// Repeated parameters arrive as arrays, so the type check rejects those too.
function parseWholeNumber(value, fallback) {
  if (value === undefined) return fallback;
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
}

function validateListQuery(req, res, next) {
  const { status } = req.query;
  const page = parseWholeNumber(req.query.page, 1);
  const limit = parseWholeNumber(req.query.limit, DEFAULT_LIMIT);

  if (!(limit >= 1 && limit <= MAX_LIMIT)) {
    return next(badRequest(`limit must be a whole number between 1 and ${MAX_LIMIT}`));
  }
  if (!(page >= 1)) {
    return next(badRequest('page must be a whole number of 1 or more'));
  }
  // Keeps the row offset within what MongoDB accepts.
  if (!Number.isSafeInteger(page * limit)) {
    return next(badRequest('page is too large'));
  }
  // An empty status means "All".
  if (status !== undefined && status !== '' && !STATUSES.includes(status)) {
    return next(badRequest(`status must be one of: ${STATUSES.join(', ')}`));
  }

  req.listQuery = { status, page, limit };
  next();
}

function validateId(req, res, next) {
  if (!/^[0-9a-f]{24}$/i.test(req.params.id)) {
    return next(badRequest('id must be a 24-character hex string'));
  }
  next();
}

module.exports = {
  rejectMongoOperators,
  validateListQuery,
  validateId
};
