import * as d3 from "d3";
import Interval from "./interval";
import { getShapeType } from "../components/mutationsPlotWebGL/dataTransformer";

// Annotation fields, in the order a mutations.json annotation lists them.
const ANNOTATIONS = [
  "Type",
  "Gene",
  "Variant",
  "Protein_variant",
  "Genomic_variant",
  "VAF",
  "Alt_count",
  "Ref_count",
  "Normal_alt_count",
  "Normal_ref_count",
  "Filter",
  "Oncogenicity",
  "Effect",
  "Level",
];

/**
 * Mutations read from an Arrow file, kept as columns. Tumors can have millions,
 * so nothing is built per mutation except the few numbers the plot draws; the
 * full Interval is made only for the one being looked at.
 */
class MutationsTable {
  constructor(table, chromoBins) {
    this.table = table;
    const chromosomes = this.lookup("chromosome", (name) => chromoBins[name]);
    const starts = table.getChild("startPoint").toArray();
    const ends = table.getChild("endPoint").toArray();
    const y = table.getChild("y").toArray();

    // Rows on chromosomes the reference does not have are left out.
    const rows = new Int32Array(table.numRows);
    let length = 0;
    for (let row = 0; row < table.numRows; row += 1) {
      if (chromosomes(row)) {
        rows[length] = row;
        length += 1;
      }
    }
    this.length = length;
    this.rows = rows.subarray(0, length);
    this.startPlace = new Float64Array(length);
    this.endPlace = new Float64Array(length);
    this.y = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const row = rows[i];
      const { startPlace } = chromosomes(row);
      this.startPlace[i] = startPlace + starts[row];
      this.endPlace[i] = startPlace + ends[row];
      this.y[i] = y[row];
    }

    const colors = this.lookup("chromosome", (name) =>
      chromoBins[name] ? d3.rgb(chromoBins[name].color).toString() : null
    );
    const oncogenic = this.lookup("Oncogenicity", (value) =>
      getShapeType({ annotation: `Oncogenicity: ${value}` })
    );
    const effects = this.lookup("Effect", (value) =>
      getShapeType({ annotation: `Effect: ${value}` })
    );
    const coding = this.lookup(
      "Type",
      (value) => new Interval({ annotation: `Type: ${value}` }).isProteinCoded
    );
    this.color = (i) => colors(rows[i]);
    this.shape = (i) => effects(rows[i]) || oncogenic(rows[i]);
    this.isProteinCoded = (i) => coding(rows[i]);
  }

  // Works a value out once per distinct entry of a dictionary column.
  lookup(name, compute) {
    const column = this.table.getChild(name);
    const { indices, dictionary } = dictionaryColumn(column);
    const values = Array.from(dictionary, compute);
    return (row) => values[indices[row]];
  }

  getInterval(i) {
    const row = this.rows[i];
    const value = (name) => this.table.getChild(name).get(row);
    const annotation = ANNOTATIONS.map((name) => {
      const entry = value(name);
      const text = name === "VAF" && entry != null ? entry.toFixed(3) : entry;
      return `${name}: ${text ?? "NA"}`;
    }).join("; ");
    const interval = new Interval({
      iid: row + 1,
      title: row + 1,
      type: "interval",
      chromosome: value("chromosome"),
      startPoint: value("startPoint"),
      endPoint: value("endPoint"),
      // Stored in single precision; the source has four decimals.
      y: +this.y[i].toFixed(4),
      annotation,
    });
    interval.startPlace = this.startPlace[i];
    interval.endPlace = this.endPlace[i];
    interval.color = this.color(i);
    return interval;
  }
}

function dictionaryColumn(column) {
  const [first, ...rest] = column.data;
  if (rest.length > 0) {
    throw new Error("Mutation files must hold a single record batch");
  }
  return { indices: first.values, dictionary: first.dictionary };
}

export default MutationsTable;
