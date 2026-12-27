const Shipment = require('../models/Shipment');

// Service responsible for interacting with the shipments collection.
// Filtering, sorting and pagination all happen in MongoDB.
//
// `timeQuery(name, run)` records how long each query takes for the request log.

// Oldest first. _id is unique, so rows never repeat or go missing between
// pages because of ties.
const LIST_SORT = { _id: 1 };

// Must stay below the frontend's 15 s timeout, so users get the real answer.
const QUERY_TIMEOUT_MS = 5000;
// Stops the query inside MongoDB too. Slightly longer, so the limit above wins.
const MAX_TIME_MS = QUERY_TIMEOUT_MS + 1000;

// Gives up on a query when MongoDB is down, frozen or too slow. The driver
// alone waits 30 s for a lost connection and has no limit for a frozen one.
async function withTimeout(query) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Database is not responding, please try again');
      err.status = 503;
      reject(err);
    }, QUERY_TIMEOUT_MS);
  });

  try {
    return await Promise.race([query.maxTimeMS(MAX_TIME_MS).exec(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchShipmentsPage({ status, page, limit }, timeQuery) {
  // $eq means the value is only ever compared, never read as an operator.
  const filter = status ? { status: { $eq: status } } : {};

  const [total, items] = await Promise.all([
    // The unfiltered total comes from collection metadata, not a full scan.
    timeQuery('count', () =>
      withTimeout(status ? Shipment.countDocuments(filter) : Shipment.estimatedDocumentCount())
    ),
    timeQuery('find', () =>
      withTimeout(
        Shipment.find(filter).sort(LIST_SORT).skip((page - 1) * limit).limit(limit).lean()
      )
    )
  ]);

  return { total, items };
}

function fetchShipmentById(id, timeQuery) {
  return timeQuery('findById', () => withTimeout(Shipment.findById(id).lean()));
}

module.exports = {
  fetchShipmentsPage,
  fetchShipmentById
};
