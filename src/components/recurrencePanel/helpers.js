/**
 * Pure helpers for the cohort recurrence view. The recurrence file lists, for
 * each recurrent event, the cases that carry it as indices into a shared case
 * list, so counts can be recomputed for any subset of cases.
 */

export const UNTIERED = "none";

/** The recurrence file sits beside the per-case folders, under this name. */
export const RECURRENCE_FILENAME = "recurrence.json";

/** Where a dataset's recurrence file would be, or null if it has no data folder. */
export const getRecurrenceUrl = (dataset) =>
  dataset?.dataPath ? `${dataset.dataPath}${RECURRENCE_FILENAME}` : null;

/** Map each case index to its tumor type, using the dataset's case records. */
export function buildCaseTumorTypes(caseIds = [], records = []) {
  const byId = new Map(
    (records || []).map((record) => [`${record.pair}`, record.tumor_type]),
  );
  return (caseIds || []).map((id) => byId.get(`${id}`) || null);
}

/**
 * Mark which cases of the recurrence file are among the given case records,
 * so counts can follow whatever case filters are active.
 */
export function buildCaseScope(caseIds = [], records = []) {
  const ids = new Set((records || []).map((record) => `${record.pair}`));
  return (caseIds || []).map((id) => ids.has(`${id}`));
}

/** Distinct values of a field across rows, most frequent first. */
export function distinctValues(rows = [], accessor) {
  const counts = new Map();
  (rows || []).forEach((row) => {
    const value = accessor(row);
    if (value === undefined || value === null || value === "") return;
    counts.set(value, (counts.get(value) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/** Filter key for a tier, with one shared key for events that carry none. */
export const tierKey = (tier) =>
  tier === undefined || tier === null ? UNTIERED : `${tier}`;

/**
 * Recount each event within the cases in scope. Returns the events still seen
 * in at least `minCases` of them, most frequent first, each with its case
 * indices, count, share of the cases in scope and per-tumor-type breakdown.
 */
export function summariseRecurrence(rows = [], caseTumorTypes = [], options = {}) {
  const { minCases = 2, caseScope = null } = options;
  const inScope = (index) => !caseScope || caseScope[index];
  const denominator = caseTumorTypes.filter((_, index) => inScope(index)).length;

  const result = [];
  (rows || []).forEach((row, index) => {
    const cases = (row.cases || []).filter(inScope);
    if (cases.length < minCases) return;
    const byTumorType = {};
    cases.forEach((caseIndex) => {
      const type = caseTumorTypes[caseIndex] || "?";
      byTumorType[type] = (byTumorType[type] || 0) + 1;
    });
    result.push({
      ...row,
      key: index,
      cases,
      n: cases.length,
      fraction: denominator > 0 ? cases.length / denominator : 0,
      tumorTypes: Object.entries(byTumorType).sort((a, b) => b[1] - a[1]),
    });
  });
  return result.sort((a, b) => b.n - a.n);
}
