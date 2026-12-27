// API tests for shipments. They run the real Express app against a separate
// database, which is emptied first and dropped at the end.
//
// Run with: docker compose exec backend npm test

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const app = require('../server');
const Shipment = require('../models/Shipment');

const TEST_DB = 'mongodb://mongo:27017/utkrusht_logistics_test';

// 45 shipments: 25 pending, 20 delivered, none in_transit or cancelled.
const PENDING = 25;
const DELIVERED = 20;
const TOTAL = PENDING + DELIVERED;

const ITEM_FIELDS = [
  '_id', 'trackingNumber', 'customerId', 'carrierId', 'originLocationId',
  'destinationLocationId', 'routeId', 'status', 'weightKg', 'createdAt',
  'updatedAt', 'priority'
];

const originalConsole = { log: console.log, error: console.error };
let server;
let seeded;

async function get(path) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/shipments${path}`);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  return { status: res.status, body: await res.json() };
}

before(async () => {
  // Hide the request log so the test output stays readable.
  console.log = () => {};
  console.error = () => {};

  await mongoose.connect(TEST_DB);
  await Shipment.init().catch(() => {}); // let index builds settle first
  await Shipment.deleteMany({});

  const id = () => new mongoose.Types.ObjectId();
  seeded = Array.from({ length: TOTAL }, (_, i) => ({
    _id: id(),
    trackingNumber: `TEST-${i}`,
    customerId: id(),
    carrierId: id(),
    originLocationId: id(),
    destinationLocationId: id(),
    routeId: id(),
    // Mixed together, so a filter can't pass by returning a contiguous block.
    status: i < DELIVERED * 2 && i % 2 === 0 ? 'delivered' : 'pending',
    weightKg: i + 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    priority: 'normal'
  }));
  // The raw driver, like init_database.js, so Mongoose adds no extra fields.
  await Shipment.collection.insertMany(seeded);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});

after(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.name === 'utkrusht_logistics_test') {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
  Object.assign(console, originalConsole);
});

describe('response shape', () => {
  test('list has exactly total, page, limit and items', async () => {
    const { status, body } = await get('?page=1&limit=20');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), ['total', 'page', 'limit', 'items']);
    assert.equal(body.total, TOTAL);
    assert.equal(body.page, 1);
    assert.equal(body.limit, 20);
    assert.equal(body.items.length, 20);
  });

  test('each item keeps its field names, types and values', async () => {
    const { body } = await get('?limit=100');
    for (const item of body.items) {
      assert.deepEqual(Object.keys(item).sort(), [...ITEM_FIELDS].sort());
    }
    // JSON round trip turns ids and dates into the strings the API should send.
    assert.deepEqual(body.items, JSON.parse(JSON.stringify(seeded)));
  });

  test('defaults to page 1 with 20 items', async () => {
    const { body } = await get('');
    assert.equal(body.page, 1);
    assert.equal(body.limit, 20);
    assert.equal(body.items.length, 20);
  });

  test('a single shipment has the same fields as a list item', async () => {
    const { status, body } = await get(`/${seeded[0]._id}`);
    assert.equal(status, 200);
    assert.deepEqual(body, JSON.parse(JSON.stringify(seeded[0])));
  });
});

describe('filters', () => {
  for (const [name, count] of [['pending', PENDING], ['delivered', DELIVERED]]) {
    test(`status=${name} returns every match and nothing else`, async () => {
      const { body } = await get(`?status=${name}&limit=100`);
      const expected = seeded.filter((s) => s.status === name).map((s) => String(s._id));
      assert.equal(body.total, count);
      assert.deepEqual(body.items.map((s) => s._id), expected);
    });
  }

  test('an empty status means all', async () => {
    const { status, body } = await get('?status=');
    assert.equal(status, 200);
    assert.equal(body.total, TOTAL);
  });

  test('total counts all matches, not just the page', async () => {
    const { body } = await get('?status=pending&page=1&limit=10');
    assert.equal(body.items.length, 10);
    assert.equal(body.total, PENDING);
  });
});

describe('last page', () => {
  test('holds only the remaining shipments', async () => {
    const { body } = await get('?page=3&limit=20');
    assert.equal(body.total, TOTAL);
    assert.deepEqual(
      body.items.map((s) => s._id),
      seeded.slice(40).map((s) => String(s._id))
    );
  });

  test('is full when the total divides evenly', async () => {
    const last = await get('?status=delivered&page=2&limit=10');
    const beyond = await get('?status=delivered&page=3&limit=10');
    assert.equal(last.body.items.length, 10);
    assert.equal(beyond.body.items.length, 0);
  });

  test('walking every page shows each shipment once, in order', async () => {
    const seen = [];
    for (let page = 1; page <= 7; page++) {
      const { body } = await get(`?page=${page}&limit=7`);
      seen.push(...body.items.map((s) => s._id));
    }
    assert.deepEqual(seen, seeded.map((s) => String(s._id)));
  });
});

describe('empty results', () => {
  test('a valid status with no shipments', async () => {
    const { status, body } = await get('?status=cancelled');
    assert.equal(status, 200);
    assert.deepEqual(body, { total: 0, page: 1, limit: 20, items: [] });
  });

  test('a page past the end still reports the real total', async () => {
    const { status, body } = await get('?page=99&limit=20');
    assert.equal(status, 200);
    assert.deepEqual(body, { total: TOTAL, page: 99, limit: 20, items: [] });
  });
});

describe('database failures', () => {
  test('503 within the limit when the database stops responding', async (t) => {
    // A query that never finishes, as when MongoDB is frozen or unreachable.
    t.mock.method(Shipment, 'estimatedDocumentCount', () => ({
      maxTimeMS() { return this; },
      exec: () => new Promise(() => {})
    }));
    const start = Date.now();
    const { status, body } = await get('');
    assert.equal(status, 503);
    assert.deepEqual(body, { error: 'Database is not responding, please try again' });
    assert.ok(Date.now() - start < 10000);
  });

  test('500 does not reveal internal details', async (t) => {
    t.mock.method(Shipment, 'find', () => {
      throw new Error('connect ECONNREFUSED 10.0.0.1:27017');
    });
    const { status, body } = await get('');
    assert.equal(status, 500);
    assert.deepEqual(body, { error: 'Internal Server Error' });
  });
});

describe('bad input', () => {
  const PAGE = 'page must be a whole number of 1 or more';
  const LIMIT = 'limit must be a whole number between 1 and 100';
  const STATUS = 'status must be one of: pending, in_transit, delivered, cancelled';
  const OPERATOR = 'Query parameters must not contain MongoDB operators';
  const ID = 'id must be a 24-character hex string';

  const cases = [
    ['?page=abc', PAGE],
    ['?page=0', PAGE],
    ['?page=-1', PAGE],
    ['?page=1.5', PAGE],
    ['?page=', PAGE],
    ['?page=1&page=2', PAGE],
    ['?page=99999999999999999', 'page is too large'],
    ['?limit=0', LIMIT],
    ['?limit=101', LIMIT],
    ['?limit=20abc', LIMIT],
    ['?status=bogus', STATUS],
    ['?status=PENDING', STATUS],
    ['?status=pending&status=delivered', STATUS],
    ['?status[$ne]=pending', OPERATOR],
    ['?status[%24ne]=pending', OPERATOR],
    ['?$where=1', OPERATOR],
    ['?a[b][c][d][e][f][g][$ne]=1', OPERATOR],
    ['/not-an-id', ID],
    ['/twelve-chars', ID]
  ];

  for (const [path, message] of cases) {
    test(`400 for ${path}`, async () => {
      const { status, body } = await get(path);
      assert.equal(status, 400);
      assert.deepEqual(body, { error: message });
    });
  }

  test('404 for a valid id that does not exist', async () => {
    const { status, body } = await get('/507f1f77bcf86cd799439011');
    assert.equal(status, 404);
    assert.deepEqual(body, { error: 'Shipment not found' });
  });
});
