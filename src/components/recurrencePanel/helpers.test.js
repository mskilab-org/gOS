/** @jest-environment node */
import {
  buildCaseScope,
  buildCaseTumorTypes,
  distinctValues,
  getRecurrenceUrl,
  summariseRecurrence,
  tierKey,
  UNTIERED,
} from "./helpers";

const caseIds = ["A", "B", "C", "D"];
const records = [
  { pair: "A", tumor_type: "GBM" },
  { pair: "B", tumor_type: "GBM" },
  { pair: "C", tumor_type: "OV" },
];
const rows = [
  { gene: "EGFR", type: "SCNA", variant: "AMP", cases: [0, 1] },
  {
    gene: "TP53",
    type: "Missense",
    variant: "p.R175H",
    tier: 1,
    cases: [0, 1, 2],
    annotations: { AlphaMissense: { class: "pathogenic" } },
  },
  {
    gene: "MUC4",
    type: "Missense",
    variant: "p.X",
    tier: 3,
    cases: [0, 2, 3],
    annotations: { AlphaMissense: { class: "benign" } },
  },
];

describe("recurrence helpers", () => {
  const tumorTypes = buildCaseTumorTypes(caseIds, records);

  it("maps case indices to tumor types, leaving unknown cases empty", () => {
    expect(tumorTypes).toEqual(["GBM", "GBM", "OV", null]);
  });

  it("locates the file in the dataset's data folder", () => {
    expect(getRecurrenceUrl({ dataPath: "data/tcga/" })).toBe("data/tcga/recurrence.json");
    expect(getRecurrenceUrl({})).toBeNull();
  });

  it("lists distinct values by frequency", () => {
    expect(distinctValues(rows, (row) => row.type)).toEqual(["Missense", "SCNA"]);
  });

  it("sorts by case count and reports the share of all cases", () => {
    const result = summariseRecurrence(rows, tumorTypes, {});
    expect(result.map((row) => row.gene)).toEqual(["TP53", "MUC4", "EGFR"]);
    expect(result[0].fraction).toBe(0.75);
    expect(result[0].tumorTypes).toEqual([["GBM", 2], ["OV", 1]]);
  });

  it("gives untiered events one shared filter key", () => {
    expect([tierKey(1), tierKey(null), tierKey(undefined)]).toEqual(["1", UNTIERED, UNTIERED]);
  });

  it("counts only cases in scope, with the share taken over that scope", () => {
    const caseScope = buildCaseScope(caseIds, [{ pair: "A" }, { pair: "C" }]);
    expect(caseScope).toEqual([true, false, true, false]);
    const result = summariseRecurrence(rows, tumorTypes, { caseScope });
    expect(result.map((row) => [row.gene, row.n])).toEqual([
      ["TP53", 2],
      ["MUC4", 2],
    ]);
    expect(result[0].fraction).toBe(1);
  });

  it("applies the minimum case count after scoping", () => {
    expect(summariseRecurrence(rows, tumorTypes, { minCases: 3 })).toHaveLength(2);
  });
});
