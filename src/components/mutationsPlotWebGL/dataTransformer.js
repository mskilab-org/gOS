import * as d3 from "d3";
import { splitFloat64 } from "../../helpers/utility";
import { SHAPE_TYPES, SHAPE_SIZES } from "./constants";

export function getShapeType(interval) {
  if (!interval.annotation) return SHAPE_TYPES.CIRCLE;

  const annotations = interval.annotation.split(";").map((item) => {
    if (!item.includes(":")) return null;
    const [key, value] = item.split(":");
    return { key: key.trim(), value: value.trim() };
  });

  const oncogenicity = annotations.find(
    (item) => item?.key === "Oncogenicity"
  )?.value;
  const effect = annotations.find((item) => item?.key === "Effect")?.value;

  let shape = SHAPE_TYPES.CIRCLE;
  if (oncogenicity) shape = SHAPE_TYPES.DIAMOND;
  if (effect) shape = SHAPE_TYPES.TRIANGLE;
  return shape;
}

export function getShapeSize(shapeType) {
  return SHAPE_SIZES[shapeType] || SHAPE_SIZES[SHAPE_TYPES.CIRCLE];
}

export function packColor(colorStr) {
  const color = d3.color(colorStr);
  if (!color) return 0;
  return color.r * 65536 + color.g * 256 + color.b;
}

// -1 offset to align with IGV browser (matches original Konva implementation)
export const centerPlace = (startPlace, endPlace) =>
  Math.floor((startPlace + endPlace) / 2) - 1;

// Mutations from an Arrow file are already in columns (see MutationsTable);
// an array of intervals, from a JSON file, is put in the same form here.
const toColumns = (intervals) =>
  Array.isArray(intervals)
    ? {
        length: intervals.length,
        startPlace: Float64Array.from(intervals, (d) => d.startPlace),
        endPlace: Float64Array.from(intervals, (d) => d.endPlace),
        y: Float32Array.from(intervals, (d) => d.y),
        color: (i) => intervals[i].fill || intervals[i].color,
        shape: (i) => getShapeType(intervals[i]),
        isProteinCoded: (i) => intervals[i].isProteinCoded,
        getInterval: (i) => intervals[i],
      }
    : intervals;

export function prepareIntervalData(intervals) {
  const columns = toColumns(intervals);
  const { length: n, startPlace, endPlace, y } = columns;
  const dataXHigh = new Float32Array(n);
  const dataXLow = new Float32Array(n);
  const dataColor = new Float32Array(n);
  const dataShape = new Float32Array(n);
  const dataOpacity = new Float32Array(n);
  const dataSize = new Float32Array(n);
  const packed = new Map();

  for (let i = 0; i < n; i += 1) {
    const [xHigh, xLow] = splitFloat64(centerPlace(startPlace[i], endPlace[i]));
    dataXHigh[i] = xHigh;
    dataXLow[i] = xLow;
    const color = columns.color(i);
    if (!packed.has(color)) packed.set(color, packColor(color));
    dataColor[i] = packed.get(color);
    const shape = columns.shape(i);
    dataShape[i] = shape;
    dataOpacity[i] = columns.isProteinCoded(i) ? 1.0 : 0.33;
    dataSize[i] = getShapeSize(shape);
  }

  return {
    columns,
    dataXHigh,
    dataXLow,
    dataY: y,
    dataColor,
    dataShape,
    dataOpacity,
    dataSize,
  };
}

// Highest y among the mutations inside a domain; undefined when there are none.
export function maxYInDomain({ length, startPlace, endPlace, y }, domain) {
  let max;
  for (let i = 0; i < length; i += 1) {
    if (
      startPlace[i] <= domain[1] &&
      endPlace[i] >= domain[0] &&
      (max === undefined || y[i] > max)
    ) {
      max = y[i];
    }
  }
  return max;
}

// Index of the mutation drawn closest to the pointer, or -1.
export function findNearestIndex(columns, panel, mouseX, mouseY, hitRadius) {
  const { length, startPlace, endPlace, y } = columns;
  const { domain, xScale, yScale } = panel;
  const low = xScale.invert(mouseX - hitRadius);
  const high = xScale.invert(mouseX + hitRadius);
  let nearest = -1;
  let minDist = hitRadius;
  for (let i = 0; i < length; i += 1) {
    const center = centerPlace(startPlace[i], endPlace[i]);
    if (
      center >= low &&
      center <= high &&
      startPlace[i] <= domain[1] &&
      endPlace[i] >= domain[0]
    ) {
      const dist = Math.hypot(xScale(center) - mouseX, yScale(y[i]) - mouseY);
      if (dist < minDist) {
        minDist = dist;
        nearest = i;
      }
    }
  }
  return nearest;
}
