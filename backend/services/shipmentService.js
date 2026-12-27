const Shipment = require('../models/Shipment');

// Service responsible for interacting with the shipments collection.
// Filtering, sorting and pagination all happen in MongoDB.

// Oldest first. _id is unique, so rows never repeat or go missing between
// pages because of ties.
const LIST_SORT = { _id: 1 };

function buildFilter(status) {
  if (!status) return {};
  // ?status[$ne]=x arrives as an object. Only plain strings may reach the
  // query; anything else matches nothing.
  return { status: { $in: typeof status === 'string' ? [status] : [] } };
}

async function fetchShipmentsPage({ status, page, limit }) {
  const filter = buildFilter(status);
  // MongoDB rejects skip values beyond a 64-bit integer.
  const skip = Math.min((page - 1) * limit, Number.MAX_SAFE_INTEGER);

  const [total, items] = await Promise.all([
    // The unfiltered total comes from collection metadata, not a full scan.
    status ? Shipment.countDocuments(filter).exec() : Shipment.estimatedDocumentCount().exec(),
    Shipment.find(filter).sort(LIST_SORT).skip(skip).limit(limit).lean().exec()
  ]);

  return { total, items };
}

module.exports = {
  fetchShipmentsPage
};
