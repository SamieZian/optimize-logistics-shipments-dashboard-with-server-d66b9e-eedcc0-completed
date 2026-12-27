const shipmentService = require('../services/shipmentService');

// Controllers for shipments. Input is already validated by the route's
// middleware; the service does the filtering, sorting and pagination in MongoDB.

async function listShipments(req, res, next) {
  try {
    const { status, page, limit } = req.listQuery;

    const { total, items } = await shipmentService.fetchShipmentsPage(
      { status, page, limit },
      req.timeQuery
    );

    res.json({ total, page, limit, items });
  } catch (err) {
    next(err);
  }
}

async function getShipment(req, res, next) {
  try {
    const shipment = await shipmentService.fetchShipmentById(req.params.id, req.timeQuery);

    if (!shipment) {
      const err = new Error('Shipment not found');
      err.status = 404;
      throw err;
    }

    res.json(shipment);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listShipments,
  getShipment
};
