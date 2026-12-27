# Task Overview



Utkrusht's logistics customers track shipments through a dashboard: a React application backed by a Node.js (Express) API and MongoDB, holding shipments, customers, carriers, locations, routes and events. The service is fully functional and the data it shows is correct.

It has been running for some time, and the teams that depend on it have reported behaviour that does not fit; their reports are listed under Objectives. This environment receives continuous live traffic for as long as your session runs, whether or not you are using it. Look into each report and make the outcome right, without changing what the business logic means.

## Environment

- **Stack:** three docker-compose services — `mongo` (27017), `backend` (5000), `frontend` (3000).
- **Database:** `utkrusht_logistics`, user `utkrusht_user`, password `utkrusht_pass`. The backend reaches it at `mongodb://mongo:27017/utkrusht_logistics` inside the Docker network.
- **Surfaces:** the dashboard opens from the App Preview link in your task environment. From a terminal inside the sandbox, the dashboard is `http://localhost:3000` and the API is `http://localhost:5000/api/v1`.
- The database is pre-populated with realistic logistics data: shipments, customers, carriers, locations, routes, shipment events and users.

## Objectives




- Operations reported that opening the shipments list takes long enough that they assume it has stalled. It has been getting worse.
- A network review found the browser receiving far more than the page was showing.
- An engineer tracing a slow page could not tell which part of the round trip the time belonged to.
- Testers found the whole page flickers when moving between pages. They also could not tell whether it was loading or had failed.
- A QA pass found malformed requests answered with something other than a clear status.
- Responses keep the shape and field names the React application relies on, and the work sits inside the existing architecture.

## Helpful Tips




- Get the stack running and browse the dashboard the way an operations user would before you touch anything.
- Reproduce what each team saw before deciding what to change.
- Think about what correct means for a dashboard people work in all day, not just whether the page loads without errors.
- Whatever you change should still be checkable by hand afterwards.

## How to Verify



- Opening the shipments list and moving through it should feel immediate, however large the collection grows.
- The browser should receive no more than the view it is showing.
- A slow page should be explainable from the service's own output, without guessing.
- Moving between pages should redraw only what changed, and the page should make its state plain while it waits.
- A malformed request should come back with a clear status rather than an error page.
- Every response should keep the shape and field names the React application relies on.


# Solution notes

## Root causes

- **Slow list, too much data:** the API ran `find({})` on every request, then filtered and paged in Node. React sent no page, limit or status, so it received all 15,000 shipments and drew 1,000 rows.
- **Slow pages hard to explain:** the log had one combined time per request, with no database time and no request ID.
- **Flicker and unclear state:** the table was removed during loading, there was no request timeout, and failures had no retry.
- **Malformed requests:** bad `page` and `limit` values were silently corrected (`limit=0` returned everything) and an unknown `status` returned an empty list.

## Changes and why

- **Filter, sort and page in MongoDB**, so work depends on the page, not the whole collection. Sorted by `_id` to keep the original order.
- **One new index, `{ status: 1, _id: 1 }`**, for the status filter. The unfiltered list uses the built-in `_id` index.
- **React requests 20 rows at a time.** The API defaults to 20, maximum 100.
- **One log line per request** with database, JSON and send time. The ID and timings are also sent as `X-Request-Id` and `Server-Timing`. Replaces morgan.
- **Rows stay in place while paging.** Added a loading message after 0.2 s, a 15 s timeout, Retry and "No shipments found."
- **Clear errors:** 400 for bad input and MongoDB operators, 404 for a missing shipment, using the existing `{ "error": "message" }` format.
- **Added `GET /api/v1/shipments/:id`**, which the 404 needed.
- **A 5 s limit on each query.** If MongoDB is down or frozen, the API returns a clear 503 in about 5 s. A lost connection used to take 30 s and return connection details. Other server errors now return a generic message, with the details in the log.
- **35 API tests** using Node's built-in runner and a separate database.

## Before and after

Measured on one Mac with the 15,000 seeded shipments.

| Opening the list | Before | After |
|---|---|---|
| Response size | 6.16 MB | 8 KB |
| Request time through the frontend | about 190 ms (one request) | 3.4 ms (median of 9) |
| Rows drawn | 1,000 | 20 |

| Documents examined | Before | After |
|---|---|---|
| Page 1 | 15,000 | 20 |
| `delivered`, page 1 | 15,000 | 20 |
| `delivered`, last page | 15,000 | 10 |

Queries on a temporary 300,000-row database: first page 0.4 ms, last page 40 ms, loading everything about 800 ms.

The full stall that operations reported was not reproduced locally.

## Trade-offs

- Calls without `limit` now get 20 rows instead of all of them, and limits above 100 get a 400. Other API clients may need to page.
- All item fields are kept, including six the page does not show, so the response shape stays the same.
- Page numbers were kept instead of cursor paging, so very deep pages cost more.
- A query that needs more than 5 s now fails with a 503 instead of finishing late.
- The unfiltered total uses `estimatedDocumentCount`: fast, but it can be slightly off after a database crash.

## Known limits

- When a user leaves a slow page, the backend keeps working and logs a 200.
- If the backend is down, the proxy returns a plain-text 504, not JSON.
- Going to Home and back resets the page and filter.
- After a failed filter change, the page count is wrong until a retry works.
- Each malformed request also writes a stack trace to the log.
- Oldest shipments come first, as before, so the newest are on the last page.
- The React page and the timing log have no automated tests.

## How AI was used

Claude Code traced the code, proposed the plan, wrote the code and tests, and ran the checks. I set the scope of each step, starting with a read-only trace and a plan before any edits, and approved the main changes.

Checks included comparing API responses with the original code, query plans, browser testing, pausing MongoDB, and breaking a copy of the code on purpose to confirm the tests fail. They also caught mistakes in the AI's own code: the timing log blamed the wrong step when a client gave up, and a deeply nested MongoDB operator was not rejected. Both were fixed. A later AI review found the database outage problem, now fixed, and open issues listed above.

## Run the tests

```
docker compose exec backend npm test
```
