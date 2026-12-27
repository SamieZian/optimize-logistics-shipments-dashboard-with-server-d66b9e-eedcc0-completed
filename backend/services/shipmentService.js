const Shipment = require('../models/Shipment');

// Service responsible for interacting with the shipments collection.
// Filtering, sorting and pagination all happen in MongoDB.
//
// `timeQuery(name, run)` records how long each query takes for the request log.

// Oldest first. _id is unique, so rows never repeat or go missing between
// pages because of ties.
const LIST_SORT = { _id: 1 };

async function fetchShipmentsPage({ status, page, limit }, timeQuery) {
  // $eq means the value is only ever compared, never read as an operator.
  const filter = status ? { status: { $eq: status } } : {};

  const [total, items] = await Promise.all([
    // The unfiltered total comes from collection metadata, not a full scan.
    timeQuery('count', () =>
      status ? Shipment.countDocuments(filter).exec() : Shipment.estimatedDocumentCount().exec()
    ),
    timeQuery('find', () =>
      Shipment.find(filter).sort(LIST_SORT).skip((page - 1) * limit).limit(limit).lean().exec()
    )
  ]);

  return { total, items };
}

function fetchShipmentById(id, timeQuery) {
  return timeQuery('findById', () => Shipment.findById(id).lean().exec());
}

module.exports = {
  fetchShipmentsPage,
  fetchShipmentById
};
