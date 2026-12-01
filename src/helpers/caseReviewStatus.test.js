/** @jest-environment node */
/* eslint-disable import/first */
jest.mock("./field", () => class Field {});

import {
  getCaseReviewStorageKey,
  readCaseReviewStatus,
  saveCaseReviewStatus,
} from "./caseReviewStatus";

const scope = { userId: "alice", datasetId: "dataset", caseReportId: "case" };
const empty = { viewed: false, signedOut: false };
let storage;
beforeEach(() => {
  const items = new Map();
  storage = {
    getItem: jest.fn(key => items.get(key) ?? null),
    setItem: jest.fn((key, value) => items.set(key, value)),
  };
});

it("scopes to user, source dataset and source case ID, not the displayed pair or row ID", () => {
  const keys = [scope, { ...scope, userId: null }, { ...scope, userId: "bob" },
    { ...scope, datasetId: "other" }, { ...scope, caseReportId: "other" },
    { userId: "alice/dataset", datasetId: "case", caseReportId: "other" }]
    .map(getCaseReviewStorageKey);
  expect(new Set(keys).size).toBe(keys.length);
  expect(getCaseReviewStorageKey({ ...scope, pair: "display-name", id: "row-1" })).toBe(keys[0]);
  expect(getCaseReviewStorageKey({ datasetId: 1, id: 2 })).toBe(
    getCaseReviewStorageKey({ datasetId: "1", caseReportId: "2" }),
  );
  expect(getCaseReviewStorageKey()).toBeNull();
  expect(getCaseReviewStorageKey({ datasetId: "a", pair: "not-an-id" })).toBeNull();
  expect(getCaseReviewStorageKey({ ...scope, caseReportId: " " })).toBeNull();
  expect(getCaseReviewStorageKey({ ...scope, datasetId: null })).toBeNull();
});

it("persists viewed and signed out independently, including clearing signed out on reload", () => {
  const key = getCaseReviewStorageKey(scope);
  expect(readCaseReviewStatus(key, storage)).toEqual(empty);
  expect(saveCaseReviewStatus(key, "signedOut", true, storage)).toBe(true);
  expect(readCaseReviewStatus(key, storage)).toEqual({ viewed: false, signedOut: true });
  expect(saveCaseReviewStatus(key, "viewed", true, storage)).toBe(true);
  expect(readCaseReviewStatus(key, storage)).toEqual({ viewed: true, signedOut: true });
  expect(saveCaseReviewStatus(key, "signedOut", false, storage)).toBe(true);
  expect(readCaseReviewStatus(key, storage)).toEqual({ viewed: true, signedOut: false });
  expect(readCaseReviewStatus(getCaseReviewStorageKey({ ...scope, datasetId: "other" }), storage)).toEqual(empty);
  expect(readCaseReviewStatus(getCaseReviewStorageKey({ ...scope, userId: "bob" }), storage)).toEqual(empty);
});

it("merges with a view saved by another tab rather than overwriting it", () => {
  const key = getCaseReviewStorageKey(scope);
  readCaseReviewStatus(key, storage);
  saveCaseReviewStatus(key, "viewed", true, storage);
  saveCaseReviewStatus(key, "signedOut", true, storage);
  expect(readCaseReviewStatus(key, storage)).toEqual({ viewed: true, signedOut: true });
});

it.each(["invalid json", "null", "[]", '"text"', '{"viewed":"true","signedOut":1}',
  '{"__proto__":{"viewed":true}}'])
  ("treats malformed or nonboolean status as false: %s", value => {
    storage.getItem.mockReturnValue(value);
    expect(readCaseReviewStatus("key", storage)).toEqual(empty);
  });

it("ignores unrecognized fields and retains only boolean status", () => {
  storage.getItem.mockReturnValue('{"viewed":true,"signedOut":false,"other":true}');
  expect(readCaseReviewStatus("key", storage)).toEqual({ viewed: true, signedOut: false });
});

it("handles missing, denied or full storage and rejects invalid writes", () => {
  const denied = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); } };
  expect(readCaseReviewStatus("key", denied)).toEqual(empty);
  expect(saveCaseReviewStatus("key", "viewed", true, denied)).toBe(false);
  expect(readCaseReviewStatus(null, storage)).toEqual(empty);
  expect(saveCaseReviewStatus(null, "viewed", true, storage)).toBe(false);
  expect(saveCaseReviewStatus("key", "__proto__", true, storage)).toBe(false);
  expect(saveCaseReviewStatus("key", "signedOut", "true", storage)).toBe(false);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(readCaseReviewStatus("key")).toEqual(empty);
  expect(saveCaseReviewStatus("key", "viewed", true)).toBe(false);
});

it("handles a blocked browser localStorage getter", () => {
  global.window = Object.defineProperty({}, "localStorage", {
    get() { throw new Error("denied"); },
  });
  try {
    expect(readCaseReviewStatus("key")).toEqual(empty);
    expect(saveCaseReviewStatus("key", "viewed", true)).toBe(false);
  } finally {
    delete global.window;
  }
});
