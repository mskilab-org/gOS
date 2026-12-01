// Session-local history: only explicit column layout/filter/sort actions enter these stacks.
export const COLUMN_LAYOUT_HISTORY_LIMIT = 50;

const equalKeys = (left, right) => left.length === right.length &&
  left.every((key, index) => key === right[index]);

export function snapshotColumnFilters(filters) {
  return Object.fromEntries(Object.entries(filters || {})
    .filter(([, values]) => Array.isArray(values) && values.length > 0)
    .map(([key, values]) => [key, [...values]]));
}

export function equalColumnFilters(left, right) {
  const previous = snapshotColumnFilters(left);
  const next = snapshotColumnFilters(right);
  return Object.keys(previous).length === Object.keys(next).length &&
    Object.keys(previous).every((key) => equalKeys(previous[key], next[key] || []));
}

export function snapshotColumnLayout(state) {
  return {
    columnFilters: snapshotColumnFilters(state.columnFilters),
    sortState: {
      columnKey: state.sortState?.order ? state.sortState.columnKey : null,
      order: state.sortState?.order || null,
    },
    selectedColumnKeys: [...state.selectedColumnKeys],
    columnOrderKeys: [...state.columnOrderKeys],
    columnWidths: { ...state.columnWidths },
    pinnedColumnKeys: [...state.pinnedColumnKeys],
  };
}

// Visibility, filters and sorting stay session-local. Null removes a saved width so undo
// of a first resize restores the configured default even after a reload.
export function getColumnLayoutPersistencePatch(previous, next) {
  const patch = {};
  const widths = {};
  new Set([...Object.keys(previous.columnWidths), ...Object.keys(next.columnWidths)])
    .forEach((key) => {
      if (previous.columnWidths[key] !== next.columnWidths[key]) {
        widths[key] = next.columnWidths[key] ?? null;
      }
    });
  if (Object.keys(widths).length) patch.columnWidths = widths;
  for (const key of ["columnOrderKeys", "pinnedColumnKeys"]) {
    if (!equalKeys(previous[key], next[key])) patch[key] = [...next[key]];
  }
  return patch;
}

export function recordColumnLayoutChange(state, patch) {
  const previous = snapshotColumnLayout(state);
  const next = snapshotColumnLayout({ ...state, ...patch });
  if (equalKeys(previous.selectedColumnKeys, next.selectedColumnKeys) &&
      equalColumnFilters(previous.columnFilters, next.columnFilters) &&
      previous.sortState.columnKey === next.sortState.columnKey &&
      previous.sortState.order === next.sortState.order &&
      Object.keys(getColumnLayoutPersistencePatch(previous, next)).length === 0) return null;
  return {
    ...next,
    columnLayoutPast: [...state.columnLayoutPast, previous].slice(-COLUMN_LAYOUT_HISTORY_LIMIT),
    columnLayoutFuture: [],
  };
}

export function stepColumnLayoutHistory(state, direction) {
  const undo = direction === "undo";
  const source = undo ? state.columnLayoutPast : state.columnLayoutFuture;
  if (source.length === 0) return null;
  const current = snapshotColumnLayout(state);
  return {
    ...snapshotColumnLayout(source[source.length - 1]),
    columnLayoutPast: undo ? source.slice(0, -1) : [...state.columnLayoutPast, current],
    columnLayoutFuture: undo ? [...state.columnLayoutFuture, current] : source.slice(0, -1),
  };
}
