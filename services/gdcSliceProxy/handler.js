/**
 * GDC BAM slicing proxy, htsget flavoured.
 *
 * Browsers cannot call the GDC slicing API directly (it does not allow the
 * X-Auth-Token header cross-site), so this small service sits in between:
 *
 *   GET /htsget/reads/<gdc file id>?class=header&format=BAM
 *   GET /htsget/reads/<gdc file id>?format=BAM&referenceName=chr7&start=..&end=..
 *       -> htsget ticket pointing at /slice below
 *   GET /slice/<gdc file id>?region=chr7:100-200
 *       -> the BAM slice, fetched from GDC with the caller's token
 *   GET /session
 *       -> checks the token against one controlled-access file and, if GDC
 *          accepts it, sets the cookies that unlock the site's locked files
 *   GET /session/end
 *       -> clears those cookies
 *
 * Limits are enforced here, not trusted to the client: region width, bytes
 * per slice, request time and concurrent requests. Only api.gdc.cancer.gov is
 * ever contacted, and tokens are never logged or stored.
 *
 * This file has no dependencies and no server of its own, so the same handler
 * can run behind the local dev server (localServer.js) or a Lambda.
 */

const https = require("https");
const crypto = require("crypto");

const DEFAULT_LIMITS = {
  maxRegionBp: 20000,
  maxSliceBytes: 25 * 1024 * 1024,
  timeoutMs: 120000,
  maxConcurrent: 4,
  maxCachedHeaders: 50,
};

const GDC_HOST = "api.gdc.cancer.gov";
const FILE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REFERENCE_NAME = /^[A-Za-z0-9_.\-]{1,64}$/;
const REGION = /^([A-Za-z0-9_.\-]{1,64}):(\d{1,10})-(\d{1,10})$/;
// A region with no reads: asking for it returns just the BAM header.
const HEADER_REGION = "chr1:1-2";

class ProxyError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// htsget start is 0-based inclusive, end is exclusive; GDC regions are 1-based inclusive.
function htsgetRangeToRegion(referenceName, start, end, limits) {
  if (!REFERENCE_NAME.test(referenceName || "")) {
    throw new ProxyError(400, "InvalidInput", "referenceName is required");
  }
  const s = Number(start);
  const e = Number(end);
  if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e <= s) {
    throw new ProxyError(400, "InvalidRange", "start and end must be integers with end > start");
  }
  if (e - s > limits.maxRegionBp) {
    throw new ProxyError(
      400,
      "InvalidRange",
      `Region is ${e - s} bp wide; the limit is ${limits.maxRegionBp} bp. Zoom in.`
    );
  }
  return `${referenceName}:${s + 1}-${e}`;
}

function validateRegion(region, limits) {
  const m = REGION.exec(region || "");
  if (!m) throw new ProxyError(400, "InvalidInput", "region must look like chr7:100-200");
  const s = Number(m[2]);
  const e = Number(m[3]);
  if (s < 1 || e < s) throw new ProxyError(400, "InvalidRange", "region end must be >= start");
  if (e - s + 1 > limits.maxRegionBp) {
    throw new ProxyError(400, "InvalidRange", `Region exceeds the ${limits.maxRegionBp} bp limit`);
  }
  return region;
}

// Fetch one slice from GDC, buffered so an oversized slice fails cleanly.
function fetchGdcSlice({ fileId, region, token, limits, request = https.request }) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: GDC_HOST,
        method: "GET",
        path: `/slicing/view/${fileId}?region=${encodeURIComponent(region)}`,
        headers: { "X-Auth-Token": token },
        timeout: limits.timeoutMs,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          const status = [400, 401, 403, 404].includes(res.statusCode) ? res.statusCode : 502;
          const hint =
            res.statusCode === 403 || res.statusCode === 401
              ? "GDC refused the token for this file (expired, or no dbGaP access)."
              : `GDC slicing returned ${res.statusCode}.`;
          reject(new ProxyError(status, "UpstreamError", hint));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > limits.maxSliceBytes) {
            req.destroy();
            reject(
              new ProxyError(
                413,
                "SliceTooLarge",
                `Slice exceeds the ${limits.maxSliceBytes} byte limit. Zoom in.`
              )
            );
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", () => reject(new ProxyError(502, "UpstreamError", "GDC connection failed")));
      }
    );
    req.on("timeout", () => {
      req.destroy();
      reject(new ProxyError(504, "UpstreamTimeout", "GDC slicing timed out"));
    });
    req.on("error", () => reject(new ProxyError(502, "UpstreamError", "GDC connection failed")));
    req.end();
  });
}

function createHandler(options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const allowedOrigins = options.allowedOrigins || [];
  const fallbackToken = options.fallbackToken || null; // local development only
  const fetchSlice = options.fetchSlice || fetchGdcSlice;
  // { fileId, createCookies, endCookies }: what to check a token against, and
  // the cookies that grant and withdraw access.
  const session = options.session || null;
  const headerCache = new Map();
  let inFlight = 0;

  const corsHeaders = (origin) =>
    origin && allowedOrigins.includes(origin)
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": "X-Auth-Token, Content-Type",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Max-Age": "600",
          Vary: "Origin",
        }
      : {};

  const json = (status, body, cors) => ({
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
    body: Buffer.from(JSON.stringify(body)),
  });

  async function slice(fileId, region, token) {
    if (inFlight >= limits.maxConcurrent) {
      throw new ProxyError(429, "TooManyRequests", "Too many slices in progress; try again shortly");
    }
    inFlight += 1;
    try {
      return await fetchSlice({ fileId, region, token, limits });
    } finally {
      inFlight -= 1;
    }
  }

  async function header(fileId, token) {
    const key = crypto.createHash("sha256").update(`${fileId}:${token}`).digest("hex");
    let body = headerCache.get(key);
    if (!body) {
      body = await slice(fileId, HEADER_REGION, token);
      if (headerCache.size >= limits.maxCachedHeaders) headerCache.clear();
      headerCache.set(key, body);
    }
    return body;
  }

  // request: { method, path, query (object), headers (lower-cased keys), baseUrl }
  return async function handle(request) {
    const cors = corsHeaders(request.headers.origin);
    try {
      if (request.method === "OPTIONS") {
        return { status: 204, headers: cors, body: Buffer.alloc(0) };
      }
      if (request.method !== "GET") {
        throw new ProxyError(405, "MethodNotAllowed", "Only GET is supported");
      }
      if (session && request.path === "/session/end") {
        return {
          status: 204,
          headers: { "Cache-Control": "no-store", ...cors },
          cookies: session.endCookies(),
          body: Buffer.alloc(0),
        };
      }
      if (session && request.path === "/session") {
        const token = request.headers["x-auth-token"];
        if (!token) {
          throw new ProxyError(401, "InvalidAuthentication", "A GDC token is required");
        }
        // Always ask GDC: a cached answer could outlive the token.
        await slice(session.fileId, HEADER_REGION, token);
        return {
          status: 204,
          headers: { "Cache-Control": "no-store", ...cors },
          cookies: await session.createCookies(),
          body: Buffer.alloc(0),
        };
      }
      const route = /^\/(htsget\/reads|slice)\/([^/]+)$/.exec(request.path);
      if (!route || !FILE_ID.test(route[2])) {
        throw new ProxyError(404, "NotFound", "Unknown path or malformed GDC file id");
      }
      const fileId = route[2].toLowerCase();
      const callerToken = request.headers["x-auth-token"] || null;
      const token = callerToken || fallbackToken;
      if (!token) {
        throw new ProxyError(401, "InvalidAuthentication", "A GDC token is required");
      }
      const query = request.query || {};

      if (route[1] === "htsget/reads") {
        if (query.format && String(query.format).toUpperCase() !== "BAM") {
          throw new ProxyError(400, "UnsupportedFormat", "Only BAM is supported");
        }
        const sliceQuery =
          query.class === "header"
            ? "header=1"
            : `region=${encodeURIComponent(
                htsgetRangeToRegion(query.referenceName, query.start, query.end, limits)
              )}`;
        return json(
          200,
          {
            htsget: {
              format: "BAM",
              urls: [
                {
                  url: `${request.baseUrl}/slice/${fileId}?${sliceQuery}`,
                  // Hand the caller's own token back for the follow-up request.
                  headers: callerToken ? { "X-Auth-Token": callerToken } : {},
                },
              ],
            },
          },
          cors
        );
      }

      let body;
      if (query.header) {
        body = await header(fileId, token);
      } else {
        body = await slice(fileId, validateRegion(query.region, limits), token);
      }
      return {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "no-store",
          ...cors,
        },
        body,
      };
    } catch (err) {
      if (err instanceof ProxyError) {
        return json(err.status, { htsget: { error: err.code, message: err.message } }, cors);
      }
      return json(500, { htsget: { error: "InternalError", message: "Unexpected proxy error" } }, cors);
    }
  };
}

module.exports = {
  createHandler,
  htsgetRangeToRegion,
  validateRegion,
  ProxyError,
  DEFAULT_LIMITS,
};
