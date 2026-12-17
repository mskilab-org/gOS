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
 *   SESSION_FILE_ID  controlled-access GDC BAM that tokens are checked against
 *   SESSION_RESOURCE locked address, e.g. https://example.cloudfront.net/data/*
 *   SESSION_KEY_ID   CloudFront public key id
 *   SESSION_KEY_PARAMETER  SSM SecureString holding the matching private key
 * The four SESSION_ settings go together; without them /session does not exist.
 *
 * There is deliberately no token fallback here: every request must carry the
 * visitor's own GDC token. Only the path and status are logged.
 */

/* global awslambda */
const { createHandler } = require("./handler");
const { createSignedCookies, createExpiredCookies } = require("./signedCookies");

const PATH_PREFIX = process.env.PATH_PREFIX || "";
const SESSION_SECONDS = 12 * 60 * 60;

let privateKey = null;
async function getPrivateKey() {
  if (!privateKey) {
    // Part of the Lambda runtime, so it is not a dependency of this repository.
    const { SSMClient, GetParameterCommand } = require("@aws-sdk/client-ssm");
    const result = await new SSMClient({}).send(
      new GetParameterCommand({
        Name: process.env.SESSION_KEY_PARAMETER,
        WithDecryption: true,
      })
    );
    privateKey = result.Parameter.Value;
  }
  return privateKey;
}

const session = process.env.SESSION_FILE_ID && {
  fileId: process.env.SESSION_FILE_ID,
  createCookies: async () =>
    createSignedCookies({
      resource: process.env.SESSION_RESOURCE,
      keyPairId: process.env.SESSION_KEY_ID,
      privateKey: await getPrivateKey(),
      maxAgeSeconds: SESSION_SECONDS,
    }),
  endCookies: () => createExpiredCookies({ resource: process.env.SESSION_RESOURCE }),
};

const handle = createHandler({
  session,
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
    ...(response.cookies ? { cookies: response.cookies } : {}),
  });
  stream.write(response.body);
  stream.end();
  console.log(
    `${path} ${event.rawQueryString ? "?" + event.rawQueryString : ""} -> ${response.status} ${response.body.length}B ${Date.now() - started}ms`
  );
});
