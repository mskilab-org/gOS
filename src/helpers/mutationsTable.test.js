/** @jest-environment node */

import { tableFromArrays, tableFromIPC, tableToIPC } from "apache-arrow";
import MutationsTable from "./mutationsTable";
import {
  findNearestIndex,
  maxYInDomain,
  prepareIntervalData,
} from "../components/mutationsPlotWebGL/dataTransformer";

jest.mock("d3", () => ({
  rgb: (color) => ({ toString: () => color }),
  color: () => ({ r: 0, g: 0, b: 1 }),
  format: () => (value) => `${value}`,
}));
jest.mock("./utility", () => ({
  guid: () => "id",
  humanize: (text) => text,
  splitFloat64: (x) => [Math.fround(x), x - Math.fround(x)],
}));

const chromoBins = {
  1: { startPlace: 0, color: "red" },
  2: { startPlace: 1000, color: "blue" },
};
const table = tableFromIPC(
  tableToIPC(
    tableFromArrays({
      chromosome: ["1", "decoy", "2"],
      startPoint: Int32Array.of(101, 5, 51),
      endPoint: Int32Array.of(101, 5, 51),
      y: Float32Array.of(0.7026, 9, 2.5),
      Type: ["intron_variant", "x", "missense_variant"],
      Gene: ["AAA", "x", "TP53"],
      Variant: ["c.1", "x", "c.2"],
      Protein_variant: ["", "x", "p.2"],
      Genomic_variant: ["A>G", "x", "C>T"],
      VAF: Float32Array.of(0.121, 0.5, 0.25),
      Alt_count: Int32Array.of(16, 1, 5),
      Ref_count: Int32Array.of(116, 1, 15),
      Normal_alt_count: Int32Array.of(1, 1, 0),
      Normal_ref_count: Int32Array.of(60, 1, 30),
      Filter: ["PASS", "x", "PASS"],
      Oncogenicity: ["", "x", "Likely Oncogenic"],
      Effect: ["", "", "Loss-of-function"],
      Level: ["", "x", ""],
    })
  )
);

describe("MutationsTable", () => {
  const mutations = new MutationsTable(table, chromoBins);

  it("places mutations on the genome and drops unknown chromosomes", () => {
    expect(mutations.length).toBe(2);
    expect([...mutations.startPlace]).toEqual([101, 1051]);
    const data = prepareIntervalData(mutations);
    expect([...data.dataShape]).toEqual([0, 2]);
    expect(data.dataOpacity[0]).toBeCloseTo(0.33);
    expect(data.dataOpacity[1]).toBe(1);
  });

  it("builds the full record for the mutation being looked at", () => {
    const content = Object.fromEntries(
      mutations.getInterval(0).tooltipContent.map((d) => [d.label, d.value])
    );
    expect(content).toMatchObject({
      Locus: "1: 101 - 101",
      CN: 0.7026,
      Gene: "AAA",
      Filter: "PASS",
    });
    expect(mutations.getInterval(1)).toMatchObject({ startPlace: 1051, y: 2.5 });
  });

  it("finds the mutation under the pointer within the visible range", () => {
    const xScale = Object.assign((x) => x / 10, { invert: (x) => x * 10 });
    const panel = { domain: [0, 2000], xScale, yScale: (y) => y * 10 };
    expect(findNearestIndex(mutations, panel, 105, 25, 8)).toBe(1);
    expect(findNearestIndex(mutations, panel, 60, 25, 8)).toBe(-1);
    expect(maxYInDomain(mutations, [0, 500])).toBeCloseTo(0.7026);
    expect(maxYInDomain(mutations, [300, 500])).toBeUndefined();
  });
});
