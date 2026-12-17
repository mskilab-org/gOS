/**
 * CloudFront signed cookies: they let one browser read the site's locked files
 * until they expire. The key pair belongs to the distribution's key group.
 */

const crypto = require("crypto");

const cloudFrontBase64 = (buffer) =>
  buffer.toString("base64").replace(/\+/g, "-").replace(/=/g, "_").replace(/\//g, "~");

const cookiePath = (resource) => new URL(resource).pathname.replace(/\*.*$/, "");

// resource: the locked address, e.g. https://example.cloudfront.net/data/*
function createSignedCookies({ resource, keyPairId, privateKey, maxAgeSeconds, now = Date.now }) {
  const expires = Math.floor(now() / 1000) + maxAgeSeconds;
  const policy = JSON.stringify({
    Statement: [{ Resource: resource, Condition: { DateLessThan: { "AWS:EpochTime": expires } } }],
  });
  const signature = crypto.createSign("RSA-SHA1").update(policy).sign(privateKey);
  const attributes = `Path=${cookiePath(resource)}; Max-Age=${maxAgeSeconds}; Secure; HttpOnly; SameSite=Strict`;
  return [
    `CloudFront-Policy=${cloudFrontBase64(Buffer.from(policy))}; ${attributes}`,
    `CloudFront-Signature=${cloudFrontBase64(signature)}; ${attributes}`,
    `CloudFront-Key-Pair-Id=${keyPairId}; ${attributes}`,
  ];
}

const createExpiredCookies = ({ resource }) =>
  ["Policy", "Signature", "Key-Pair-Id"].map(
    (name) =>
      `CloudFront-${name}=; Path=${cookiePath(resource)}; Max-Age=0; Secure; HttpOnly; SameSite=Strict`
  );

module.exports = { createSignedCookies, createExpiredCookies };
