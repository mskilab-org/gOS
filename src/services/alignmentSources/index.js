/**
 * Alignment sources decide where the IGV read tracks for a case come from.
 *
 * A dataset opts in through its datasets.json entry:
 *   "alignmentSource": { "type": "gdc-slice", "endpoint": "https://..." }
 * Datasets without that field keep the built-in behaviour (BAM and index
 * files stored next to the case data).
 */

import { GdcSliceAlignmentSource } from "./GdcSliceAlignmentSource";

export const ALIGNMENT_SOURCE_TYPES = {
  GDC_SLICE: "gdc-slice",
};

const creators = new Map();

export function registerAlignmentSource(type, creator) {
  creators.set(String(type).toLowerCase(), creator);
}

registerAlignmentSource(
  ALIGNMENT_SOURCE_TYPES.GDC_SLICE,
  (config) => new GdcSliceAlignmentSource(config)
);

// Returns null when the dataset uses the built-in static-file behaviour.
export function getAlignmentSource(dataset) {
  const config = dataset?.alignmentSource;
  if (!config?.type) return null;
  const creator = creators.get(String(config.type).toLowerCase());
  if (!creator) {
    console.warn(`Unknown alignmentSource type: ${config.type}`);
    return null;
  }
  return creator(config);
}

export { GdcSliceAlignmentSource };
