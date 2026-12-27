const { randomUUID } = require('crypto');

const ms = (value) => `${value.toFixed(1)}ms`;

// Logs one line per request, showing where the time went:
//   total  request received -> response finished
//   db     waiting for MongoDB, with each query listed in brackets
//   json   building the response body
//   send   handing the response to the network
//   other  everything else (middleware, waiting for a busy Node process)
// Queries can overlap, so db is the time from the first start to the last end.
//
// The id and timings are also sent as X-Request-Id and Server-Timing headers,
// so a slow page in the browser's Network panel can be matched to its line.
function requestLogger(req, res, next) {
  const start = performance.now();
  const queries = [];
  let jsonStart;
  let headersAt;

  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);

  // Runs a query and records how long it took, even if it fails.
  req.timeQuery = async (name, run) => {
    const query = { name, from: performance.now() };
    queries.push(query);
    try {
      return await run();
    } finally {
      query.to = performance.now();
    }
  };

  // A query still running when the client gives up counts up to now.
  const endOf = (query) => query.to ?? performance.now();
  const dbTime = () =>
    queries.length === 0
      ? 0
      : Math.max(...queries.map(endOf)) - Math.min(...queries.map((q) => q.from));

  const originalJson = res.json;
  res.json = function json(body) {
    jsonStart = performance.now();
    return originalJson.call(this, body);
  };

  // Last moment at which headers can still be added.
  const originalWriteHead = res.writeHead;
  res.writeHead = function writeHead(...args) {
    headersAt = performance.now();
    if (!res.headersSent) {
      const json = jsonStart === undefined ? 0 : headersAt - jsonStart;
      res.setHeader(
        'Server-Timing',
        `db;dur=${dbTime().toFixed(1)}, json;dur=${json.toFixed(1)}, backend;dur=${(headersAt - start).toFixed(1)}`
      );
    }
    return originalWriteHead.apply(this, args);
  };

  // 'close' fires after a finished response and also when the client gives up.
  res.on('close', () => {
    const end = performance.now();
    const total = end - start;
    const db = dbTime();
    const json = headersAt === undefined || jsonStart === undefined ? 0 : headersAt - jsonStart;
    const send = headersAt === undefined ? 0 : end - headersAt;
    const detail = queries.map((q) => `${q.name}=${ms(endOf(q) - q.from)}${q.to ? '' : ' unfinished'}`).join(' ');

    console.log(
      [
        `id=${req.id}`,
        req.method,
        req.originalUrl,
        res.writableFinished ? res.statusCode : 'aborted',
        `total=${ms(total)}`,
        `db=${ms(db)}${detail && ` (${detail})`}`,
        `json=${ms(json)}`,
        `send=${ms(send)}`,
        `other=${ms(Math.max(total - db - json - send, 0))}`,
        `bytes=${res.getHeader('Content-Length') || 0}`
      ].join(' ')
    );
  });

  next();
}

module.exports = requestLogger;
