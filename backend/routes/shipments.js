const express = require('express');
const router = express.Router();

const shipmentsController = require('../controllers/shipmentsController');
const { validateListQuery, validateId } = require('../middleware/validateRequest');

router.get('/', validateListQuery, shipmentsController.listShipments);
router.get('/:id', validateId, shipmentsController.getShipment);

module.exports = router;
