// Plain Node checks (no test framework): node services/gdcSliceProxy/handler.test.js
const assert = require("assert");
const crypto = require("crypto");
const { createHandler, htsgetRangeToRegion, ProxyError, DEFAULT_LIMITS } = require("./handler");
const { createSignedCookies, createExpiredCookies } = require("./signedCookies");

const ID = "cb27f77e-6f6f-4b89-bd72-62a7379d21f5";
const ORIGIN = "http://localhost:3001";
const calls = [];
const handle = createHandler({
  allowedOrigins: [ORIGIN],
  limits: { maxRegionBp: 1000 },
  fetchSlice: async (args) => {
    calls.push(args);
    return Buffer.from("BAM");
  },
});
const get = (path, query = {}, headers = {}) =>
  handle({ method: "GET", path, query, headers: { origin: ORIGIN, ...headers }, baseUrl: "http://p" });
const parse = (r) => JSON.parse(r.body.toString());

(async () => {
  // htsget 0-based half-open -> GDC 1-based inclusive
  assert.strictEqual(htsgetRangeToRegion("chr7", 99, 200, DEFAULT_LIMITS), "chr7:100-200");

  // no token -> 401, and GDC is never called
  let r = await get(`/htsget/reads/${ID}`, { class: "header" });
  assert.strictEqual(r.status, 401);

  const auth = { "x-auth-token": "tok" };

  // ticket echoes the caller's token and points at /slice
  r = await get(`/htsget/reads/${ID}`, { format: "BAM", referenceName: "chr7", start: "99", end: "200" }, auth);
  assert.strictEqual(r.status, 200);
  const ticket = parse(r).htsget.urls[0];
  assert.strictEqual(ticket.url, `http://p/slice/${ID}?region=chr7%3A100-200`);
  assert.deepStrictEqual(ticket.headers, { "X-Auth-Token": "tok" });
  assert.strictEqual(r.headers["Access-Control-Allow-Origin"], ORIGIN);

  // region wider than the limit is refused at the ticket and at the slice
  r = await get(`/htsget/reads/${ID}`, { referenceName: "chr7", start: "0", end: "1001" }, auth);
  assert.strictEqual(r.status, 400);
  assert.strictEqual(parse(r).htsget.error, "InvalidRange");
  r = await get(`/slice/${ID}`, { region: "chr7:1-1001" }, auth);
  assert.strictEqual(r.status, 400);
  assert.strictEqual(calls.length, 0);

  // malformed ids and injected regions never reach GDC
  r = await get("/slice/not-a-uuid", { region: "chr7:1-10" }, auth);
  assert.strictEqual(r.status, 404);
  r = await get(`/slice/${ID}`, { region: "chr7:1-10&x=1" }, auth);
  assert.strictEqual(r.status, 400);
  assert.strictEqual(calls.length, 0);

  // a valid slice is fetched once; the header is fetched once and then cached
  r = await get(`/slice/${ID}`, { region: "chr7:1-1000" }, auth);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(calls[0].region, "chr7:1-1000");
  await get(`/slice/${ID}`, { header: "1" }, auth);
  await get(`/slice/${ID}`, { header: "1" }, auth);
  assert.strictEqual(calls.length, 2);

  // unknown origins get no CORS headers
  r = await handle({ method: "OPTIONS", path: "/x", query: {}, headers: { origin: "http://evil" }, baseUrl: "" });
  assert.strictEqual(r.headers["Access-Control-Allow-Origin"], undefined);

  // a session is granted only when GDC accepts the token, and is asked for every time
  const asked = [];
  const gate = createHandler({
    session: { fileId: ID, createCookies: async () => ["a=1"], endCookies: () => ["a="] },
    fetchSlice: async ({ fileId, token }) => {
      asked.push(fileId);
      if (token !== "good") throw new ProxyError(403, "UpstreamError", "refused");
      return Buffer.from("BAM");
    },
  });
  const open = (headers) => gate({ method: "GET", path: "/session", query: {}, headers, baseUrl: "" });
  r = await open({});
  assert.strictEqual(r.status, 401);
  assert.strictEqual(asked.length, 0);
  r = await open({ "x-auth-token": "bad" });
  assert.strictEqual(r.status, 403);
  assert.strictEqual(r.cookies, undefined);
  r = await open({ "x-auth-token": "good" });
  assert.strictEqual(r.status, 204);
  assert.deepStrictEqual(r.cookies, ["a=1"]);
  await open({ "x-auth-token": "good" });
  assert.deepStrictEqual(asked, [ID, ID, ID]);
  r = await gate({ method: "GET", path: "/session/end", query: {}, headers: {}, baseUrl: "" });
  assert.deepStrictEqual([r.status, r.cookies, asked.length], [204, ["a="], 3]);
  assert.ok(createExpiredCookies({ resource: "https://x.test/data/*" }).every((c) => c.includes("=; Path=/data/; Max-Age=0")));
  // without session settings the route does not exist
  r = await get("/session", {}, auth);
  assert.strictEqual(r.status, 404);

  // the cookies carry a policy for the locked path that the public key verifies
  const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const cookies = createSignedCookies({
    resource: "https://x.test/data/*", keyPairId: "K1", privateKey: pair.privateKey, maxAgeSeconds: 60, now: () => 1000,
  });
  const decode = (c) =>
    Buffer.from(c.split(";")[0].split(/=(.*)/)[1].replace(/-/g, "+").replace(/_/g, "=").replace(/~/g, "/"), "base64");
  const policy = decode(cookies[0]);
  assert.deepStrictEqual(JSON.parse(policy).Statement[0], {
    Resource: "https://x.test/data/*", Condition: { DateLessThan: { "AWS:EpochTime": 61 } },
  });
  assert.ok(crypto.createVerify("RSA-SHA1").update(policy).verify(pair.publicKey, decode(cookies[1])));
  assert.ok(cookies.every((c) => c.includes("Path=/data/;") && c.includes("HttpOnly") && c.includes("Secure")));

  console.log("gdcSliceProxy handler: all checks passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
