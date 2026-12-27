const shipmentService = require('../services/shipmentService');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Controller for listing shipments.
// Reads the query parameters and shapes the response; the service does the
// filtering, sorting and pagination in MongoDB.

async function listShipments(req, res, next) {
  try {
    const { status, page, limit } = req.query;

    const pageNumber = Math.max(parseInt(page, 10) || 1, 1);
    const requestedLimit = parseInt(limit, 10);
    const pageSize = requestedLimit >= 1 ? Math.min(requestedLimit, MAX_LIMIT) : DEFAULT_LIMIT;

    const { total, items } = await shipmentService.fetchShipmentsPage({
      status,
      page: pageNumber,
      limit: pageSize
    });

    res.json({
      total,
      page: pageNumber,
      limit: pageSize,
      items
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listShipments
};
