export const rowId = (row) => `${row.type}|${row.name}`;

// Most unusual first, whichever direction.
export const sortByDeviation = (rows) =>
  [...rows].sort((a, b) => Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0));

// An event can name several genes, as fusions do.
export const rowsForEvent = (rows, gene) => {
  const genes = `${gene ?? ""}`.split(/[^A-Za-z0-9.-]+/).filter(Boolean);
  return rows.filter((row) => (row.genes || []).some((d) => genes.includes(d)));
};

export const matchesSearch = (row, query) =>
  [...(row.genes || []), row.name].some((d) =>
    d.toUpperCase().includes(`${query}`.trim().toUpperCase())
  );

export const getPlotUrl = (dataset, key) =>
  `${dataset.dataPath}expression/${encodeURIComponent(key)}.json`;

export const findMeasure = (plot, row) =>
  (plot?.measures || []).find(
    (d) => d.type === row.type && d.name === row.name
  );

// Axis range that holds every mark, with a little room at the ends.
export const paddedExtent = (values) => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = (high - low) * 0.05 || 1;
  return [low - pad, high + pad];
};
