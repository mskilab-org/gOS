/** @jest-environment node */
import {
  COLUMN_LAYOUT_HISTORY_LIMIT,
  equalColumnFilters,
  getColumnLayoutPersistencePatch,
  recordColumnLayoutChange,
  snapshotColumnFilters,
  snapshotColumnLayout,
  stepColumnLayoutHistory,
} from "./columnLayoutHistory";

const initial = () => ({
  selectedColumnKeys: ["gene", "tier"],
  columnOrderKeys: [],
  columnWidths: {},
  pinnedColumnKeys: [],
  columnLayoutPast: [],
  columnLayoutFuture: [],
  columnFilters: {},
  sortState: { columnKey: null, order: null },
  currentPage: 2,
});
const change = (state, patch) => ({ ...state, ...recordColumnLayoutChange(state, patch) });
const step = (state, direction) => ({ ...state, ...stepColumnLayoutHistory(state, direction) });

describe("column layout history", () => {
  it("undoes and redoes full layouts without including unrelated state", () => {
    const before = initial();
    const first = change(before, { selectedColumnKeys: ["gene"], columnWidths: { gene: 280 } });
    const second = change(first, { columnOrderKeys: ["tier", "gene"], pinnedColumnKeys: ["tier"] });
    expect(second.columnLayoutPast).toEqual([snapshotColumnLayout(before), snapshotColumnLayout(first)]);
    const undone = step(second, "undo");
    expect(snapshotColumnLayout(undone)).toEqual(snapshotColumnLayout(first));
    expect(snapshotColumnLayout(step(step(undone, "undo"), "undo"))).toEqual(snapshotColumnLayout(before));
    expect(snapshotColumnLayout(step(undone, "redo"))).toEqual(snapshotColumnLayout(second));
    expect(undone.currentPage).toBe(2);
  });

  it("ignores no-ops without clearing redo, and discards redo on a new edit", () => {
    const original = initial();
    expect(recordColumnLayoutChange(original, snapshotColumnLayout(original))).toBeNull();
    expect(stepColumnLayoutHistory(original, "undo")).toBeNull();
    expect(stepColumnLayoutHistory(original, "redo")).toBeNull();
    const undone = step(change(original, { columnWidths: { gene: 280 } }), "undo");
    const unchanged = change(undone, { selectedColumnKeys: ["gene", "tier"] });
    expect(unchanged.columnLayoutFuture).toHaveLength(1);
    expect(change(unchanged, { pinnedColumnKeys: ["tier"] }).columnLayoutFuture).toEqual([]);
  });

  it("compares widths independently of object insertion order and copies mutable input", () => {
    const widths = { gene: 280, tier: 150 };
    const keys = ["gene"];
    const state = change(initial(), { columnWidths: widths, selectedColumnKeys: keys });
    expect(recordColumnLayoutChange(state, { columnWidths: { tier: 150, gene: 280 } })).toBeNull();
    keys.push("tier");
    widths.gene = 500;
    expect(state.selectedColumnKeys).toEqual(["gene"]);
    expect(state.columnWidths.gene).toBe(280);
    const undone = step(state, "undo");
    expect(undone.columnLayoutFuture[0].columnWidths).not.toBe(state.columnWidths);
  });

  it("snapshots filter values and sort state without sharing inputs or persisting them", () => {
    const filters = { gene: ["TP53"], tier: [1], frequency: [0.1, 0.5], absent: null, empty: [] };
    const sorting = { columnKey: "gene", order: "ascend" };
    const state = change(initial(), { columnFilters: filters, sortState: sorting });
    expect(state.columnFilters).toEqual({ gene: ["TP53"], tier: [1], frequency: [0.1, 0.5] });
    expect(equalColumnFilters(state.columnFilters, { frequency: [0.1, 0.5], tier: [1], gene: ["TP53"] })).toBe(true);
    expect(equalColumnFilters(state.columnFilters, { ...filters, frequency: [0.5, 0.1] })).toBe(false);
    expect(snapshotColumnFilters(null)).toEqual({});
    filters.gene.push("EGFR");
    sorting.order = "descend";
    expect(state.columnFilters.gene).toEqual(["TP53"]);
    expect(state.sortState.order).toBe("ascend");
    const undone = step(state, "undo");
    expect(undone.columnFilters).toEqual({});
    expect(undone.sortState).toEqual({ columnKey: null, order: null });
    expect(snapshotColumnLayout(step(undone, "redo"))).toEqual(snapshotColumnLayout(state));
    expect(getColumnLayoutPersistencePatch(initial(), state)).toEqual({});
  });

  it("ignores equivalent filter objects and inactive sort column keys", () => {
    const original = change(initial(), { columnFilters: { gene: ["TP53"], tier: [1] } });
    expect(recordColumnLayoutChange(original, { columnFilters: { tier: [1], gene: ["TP53"], empty: [] } })).toBeNull();
    expect(recordColumnLayoutChange(original, { sortState: { columnKey: "gene", order: null } })).toBeNull();
    const sorted = change(original, { sortState: { columnKey: "gene", order: "ascend" } });
    expect(recordColumnLayoutChange(sorted, { sortState: { columnKey: "gene", order: "ascend" } })).toBeNull();
  });

  it("bounds session history and can undo/redo every retained action", () => {
    let state = initial();
    for (let index = 0; index < COLUMN_LAYOUT_HISTORY_LIMIT + 10; index++) {
      state = change(state, { columnWidths: { gene: 200 + index } });
    }
    expect(state.columnLayoutPast).toHaveLength(COLUMN_LAYOUT_HISTORY_LIMIT);
    const latest = snapshotColumnLayout(state);
    for (let index = 0; index < COLUMN_LAYOUT_HISTORY_LIMIT; index++) state = step(state, "undo");
    expect(state.columnLayoutPast).toEqual([]);
    expect(state.columnWidths.gene).toBe(209);
    expect(state.columnLayoutFuture).toHaveLength(COLUMN_LAYOUT_HISTORY_LIMIT);
    for (let index = 0; index < COLUMN_LAYOUT_HISTORY_LIMIT; index++) state = step(state, "redo");
    expect(snapshotColumnLayout(state)).toEqual(latest);
    expect(state.columnLayoutPast).toHaveLength(COLUMN_LAYOUT_HISTORY_LIMIT);
    expect(state.columnLayoutFuture).toEqual([]);
  });

  it("persists only changed portable fields, with explicit width removals", () => {
    const previous = { ...initial(), columnWidths: { gene: 300, otherDataset: 400 } };
    const next = { ...previous, columnWidths: { otherDataset: 400 }, selectedColumnKeys: [] };
    expect(getColumnLayoutPersistencePatch(previous, next)).toEqual({ columnWidths: { gene: null } });
    expect(getColumnLayoutPersistencePatch(initial(), { ...initial(), selectedColumnKeys: [] })).toEqual({});
  });
});
