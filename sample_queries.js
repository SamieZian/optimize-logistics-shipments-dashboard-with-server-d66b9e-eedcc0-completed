// Sample queries and API calls for the Utkrusht logistics shipments dashboard.
// Use these to check the API by hand.

// 1. List shipments, one page at a time
//    page:   1 or more (default 1)
//    limit:  1 to 100 (default 20)
//    status: pending, in_transit, delivered or cancelled (default: all)
//
// curl "http://<DROPLET_IP>:5000/api/v1/shipments"
// curl "http://<DROPLET_IP>:5000/api/v1/shipments?page=2&limit=20&status=delivered"

// 2. Fetch one shipment by _id (404 if it does not exist)
//
// curl "http://<DROPLET_IP>:5000/api/v1/shipments/<SHIPMENT_ID>"

// 3. Malformed requests return 400 with { "error": "message" }
//
// curl "http://<DROPLET_IP>:5000/api/v1/shipments?limit=0"
// curl -g "http://<DROPLET_IP>:5000/api/v1/shipments?status[\$ne]=x"

// 4. See where a request spent its time
//    Take X-Request-Id from the response and find the same id in the
//    backend log. Server-Timing also appears in the browser's Network panel.
//
// curl -i "http://<DROPLET_IP>:5000/api/v1/shipments?limit=1"
// docker logs utkrusht_backend | grep <X-Request-Id>

// 5. Check the query plan (in mongosh, database utkrusht_logistics)
//    Expect an IXSCAN and totalDocsExamined no higher than the limit.
//
// db.shipments.find({ status: 'delivered' }).sort({ _id: 1 }).limit(20).explain('executionStats')

// 6. Health check endpoint
//
// curl http://<DROPLET_IP>:5000/health
