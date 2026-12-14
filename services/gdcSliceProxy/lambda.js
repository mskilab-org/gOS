/**
 * AWS Lambda entry point for the GDC slicing proxy (function URL, response
 * streaming, served behind CloudFront on the same origin as the site).
 *
 * Environment:
 *   PUBLIC_BASE_URL  address browsers use to reach this proxy, e.g.
 *                    https://example.cloudfront.net/gdc-slice
 *   PATH_PREFIX      path CloudFront routes here, e.g. /gdc-slice
 *   ALLOWED_ORIGINS  optional comma-separated origins for cross-site use
 *   MAX_SLICE_BYTES  optional override of the per-slice size limit
 *
 * There is deliberately no token fallback here: every request must carry the
 * visitor's own GDC token. Only the path and status are logged.
 */

/* global awslambda */
const { createHandler } = require("./handler");

const PATH_PREFIX = process.env.PATH_PREFIX || "";
const handle = createHandler({
  allowedOrigins: (process.env.ALLOWED_ORIGINS || "").split(",").filter(Boolean),
  limits: {
    // Lambda streams at most 20 MB per response by default.
    maxSliceBytes: Number(process.env.MAX_SLICE_BYTES || 15 * 1024 * 1024),
    timeoutMs: 50000,
  },
});

exports.handler = awslambda.streamifyResponse(async (event, responseStream) => {
  const rawPath = event.rawPath || "/";
  const path = rawPath.startsWith(PATH_PREFIX)
    ? rawPath.slice(PATH_PREFIX.length) || "/"
    : rawPath;
  const started = Date.now();
  const response = await handle({
    method: event.requestContext?.http?.method || "GET",
    path,
    query: event.queryStringParameters || {},
    headers: event.headers || {},
    baseUrl: process.env.PUBLIC_BASE_URL || "",
  });
  const stream = awslambda.HttpResponseStream.from(responseStream, {
    statusCode: response.status,
    headers: response.headers,
  });
  stream.write(response.body);
  stream.end();
  console.log(
    `${path} ${event.rawQueryString ? "?" + event.rawQueryString : ""} -> ${response.status} ${response.body.length}B ${Date.now() - started}ms`
  );
});
