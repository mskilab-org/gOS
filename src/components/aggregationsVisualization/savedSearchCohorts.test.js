/** @jest-environment node */
/* eslint-disable import/first */
jest.mock("d3", () => {
  const path = require("path");
  return jest.requireActual(
    path.join(path.dirname(require.resolve("d3")), "../dist/d3.js"),
  );
});

import { buildSavedSearchCohorts } from "./savedSearchCohorts";

const record = (id, datasetId = "a") => ({ datasetId, caseReportId: id, pair: id });
const build = (overrides) => buildSavedSearchCohorts({
  currentRecords: [record("1"), record("2"), record("3")],
  selectedFavorites: [
    { id: "f1", searchId: "s1", name: "BRCA" },
    { id: "f2", searchId: "s2", name: "High HRD" },
  ],
  comparisonCohorts: {
    s1: { records: [record("2"), record("3")] },
    s2: { records: [record("3"), record("4"), record("1", "b")] },
  },
  labels: { title: "Saved", current: "Current", multiple: "Several" },
  ...overrides,
});

it("plots each case once, adds cases outside the current query, and draws cohorts on top", () => {
  const { records } = build();
  expect(records.map(({ datasetId, pair }) => `${datasetId}${pair}`))
    .toEqual(["a1", "a4", "b1", "a2", "a3"]);
});

it("draws a small cohort over a larger one, whatever the selection order", () => {
  const { records } = build({
    currentRecords: [],
    comparisonCohorts: {
      s1: { records: [record("small")] },
      s2: { records: [record("big-1"), record("big-2")] },
    },
  });
  expect(records.map(({ pair }) => pair)).toEqual(["big-1", "big-2", "small"]);
});

it("separates current-only, single-search and overlapping cases", () => {
  const { records, colorConfig } = build();
  const { colorAccessor, colorScale, colorCategories, categoryLabels } = colorConfig;
  const label = (item) => categoryLabels[colorAccessor(item)];
  expect(records.map(label))
    .toEqual(["Current", "High HRD", "High HRD", "BRCA", "Several"]);
  expect(new Set(colorCategories.map((item) => colorScale(item))).size).toBe(4);
  expect(records.map(colorConfig.describeRecord))
    .toEqual(["Current", "High HRD", "High HRD", "BRCA", "BRCA, High HRD"]);
});

it("keeps the current query plotted while a saved search is loading", () => {
  const { records, colorConfig } = build({ comparisonCohorts: {} });
  expect(records).toHaveLength(3);
  expect(colorConfig.colorCategories.map((item) => colorConfig.categoryLabels[item]))
    .toEqual(["Current", "BRCA", "High HRD"]);
});
