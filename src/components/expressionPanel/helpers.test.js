/** @jest-environment node */

import {
  findMeasure,
  getPlotUrl,
  matchesSearch,
  paddedExtent,
  rowsForEvent,
  sortByDeviation,
} from "./helpers";

const rows = [
  { genes: ["AKT1"], name: "AKT1", type: "RNA", z: 0.5 },
  { genes: ["AKT1", "AKT2"], name: "AKT_pS473", type: "Protein", z: -3 },
  { genes: ["NTRK3"], name: "NTRK3", type: "RNA", z: 2 },
  { genes: [], name: "PAR", type: "Protein", z: null },
];

describe("expression rows", () => {
  it("finds a gene's RNA and every protein measured for it", () => {
    expect(rowsForEvent(rows, "AKT1").map((d) => d.name)).toEqual([
      "AKT1",
      "AKT_pS473",
    ]);
    expect(rowsForEvent(rows, "AKT2").map((d) => d.name)).toEqual(["AKT_pS473"]);
  });

  it("covers both genes of a fusion and none for an event without a gene", () => {
    expect(rowsForEvent(rows, "ETV6::NTRK3").map((d) => d.name)).toEqual([
      "NTRK3",
    ]);
    expect(rowsForEvent(rows, null)).toEqual([]);
    expect(rowsForEvent(rows, "AKT")).toEqual([]);
  });

  it("puts the most unusual values first in either direction", () => {
    expect(sortByDeviation(rows).map((d) => d.z)).toEqual([-3, 2, 0.5, null]);
  });

  it("searches gene and protein names", () => {
    expect(rows.filter((d) => matchesSearch(d, " akt2 "))).toHaveLength(1);
    expect(rows.filter((d) => matchesSearch(d, "ps473"))).toHaveLength(1);
  });
});

describe("expression plots", () => {
  it("reads the distribution by measure, not only by gene", () => {
    const plot = {
      measures: [
        { type: "RNA", name: "EGFR", groups: [1] },
        { type: "Protein", name: "EGFR", groups: [2] },
      ],
    };
    expect(findMeasure(plot, { type: "Protein", name: "EGFR" }).groups).toEqual([2]);
    expect(findMeasure(null, { type: "RNA", name: "EGFR" })).toBeUndefined();
  });

  it("builds the file address", () => {
    expect(getPlotUrl({ dataPath: "data/tcga/" }, "HLA-A")).toBe(
      "data/tcga/expression/HLA-A.json"
    );
  });

  it("keeps a usable axis when all values are equal", () => {
    expect(paddedExtent([2, 2])).toEqual([1, 3]);
  });
});
