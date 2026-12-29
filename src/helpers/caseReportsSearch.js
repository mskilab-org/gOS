import * as d3 from "d3";
import {
  defaultSearchFilters,
  getValueByPath,
  orderListViewFilters,
} from "./utility";
import { reportFilters } from "./filters";
import { getNumericFilterExtent } from "./numericFilterExtent";
import { normalizeNumericFilterValue } from "./numericRangeFilter";
import {
  datasetHasField,
  getSourceScopedFieldValue,
  sourceCaseIdentityKey,
  sourceDatasetHasField,
} from "./browseScope";
import {
  normalizeSpecimenDateRangeFilter,
  parseSpecimenDate,
  specimenDateEndKey,
  specimenDateMatchesRangeFilter,
  specimenDateSortKey,
} from "./specimenDate";

export const emptyInterpretationSummary = () => ({
  all: new Set(),
  withTierChange: new Set(),
  byAuthor: new Map(),
  byGene: new Map(),
});

const nonEmptyFilterEntries = (searchFilters = {}) =>
  Object.entries(searchFilters).filter(
    ([key, value]) =>
      key !== "page" &&
      key !== "per_page" &&
      key !== "orderId" &&
      key !== "operator" &&
      !key.endsWith("-operator") &&
      value !== null &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0),
  );

const normalizeValues = (value) => (Array.isArray(value) ? value : [value]);

// Identity and event selections always require an explicit match.
const STRICT_FILTER_FIELDS = new Set([
  "datasetId",
  "sourceDatasetTitle",
  "caseReportId",
  "id",
  "pair",
  "patient_id",
  "tags",
]);

const isMetadataFieldAbsent = (record, path) => {
  if (Object.prototype.hasOwnProperty.call(record, path)) return false;

  let value = record;
  for (const key of `${path}`.split(".")) {
    // A present but unusable parent (e.g. qc: null) is not absent metadata.
    if (value == null || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    if (!Object.prototype.hasOwnProperty.call(value, key)) return true;
    value = value[key];
  }
  return false;
};

/**
 * Across all datasets, a filter does not apply to a source dataset in which no
 * case carries the field. Where any case carries it, missing values are NA.
 */
const buildFieldNotApplicable = (records, key, dataset) => {
  if (dataset?.isAllDatasets !== true || STRICT_FILTER_FIELDS.has(key)) {
    return () => false;
  }
  const datasetIdsWithField = new Set(
    records
      .filter((record) => !isMetadataFieldAbsent(record, key))
      .map((record) => record.datasetId),
  );
  return (record) => !datasetIdsWithField.has(record.datasetId);
};

const recordMatchesSelection = (recordValue, selectedValue) => {
  if (selectedValue === "null") return recordValue == null;

  const recordValues = normalizeValues(recordValue);
  return normalizeValues(selectedValue).some((value) =>
    recordValues.includes(value),
  );
};

const buildInterpretationIdResolver = (records) => {
  const sourceIds = new Set(
    records.map((record) => record.caseReportId).filter(Boolean),
  );
  const pairCounts = records.reduce((counts, record) => {
    if (record.pair) counts.set(record.pair, (counts.get(record.pair) || 0) + 1);
    return counts;
  }, new Map());

  return (record = {}) => {
    const canonicalId = record.caseReportId || record.pair;
    const ids = canonicalId ? [canonicalId] : [];
    if (
      record.pair &&
      record.pair !== canonicalId &&
      !sourceIds.has(record.pair) &&
      pairCounts.get(record.pair) === 1
    ) {
      ids.push(record.pair);
    }
    return ids;
  };
};

const interpretationRecordKey = (record) =>
  sourceCaseIdentityKey(record) ||
  JSON.stringify([record.caseReportId || record.pair]);

export const applyExternalFilters = (
  records,
  searchFilters,
  casesWithInterpretations = emptyInterpretationSummary(),
) => {
  const selectedValues = searchFilters?.has_interpretations;
  if (!Array.isArray(selectedValues) || selectedValues.length === 0) {
    return records;
  }

  const operator = (
    searchFilters["has_interpretations-operator"] || "OR"
  ).toUpperCase();
  const interpretationIdsForRecord = buildInterpretationIdResolver(records);
  const interpretationSetHasRecord = (set, record) =>
    interpretationIdsForRecord(record).some((caseId) => set?.has(caseId));
  const matchingSets = selectedValues.map((value) => {
    const path = Array.isArray(value) ? value : [value];
    const category = path[0];
    const specificValue = path.length > 1 ? path[1] : null;
    const matchingRecords = new Set();

    records.forEach((record) => {
      const hasAnyInterpretation = interpretationSetHasRecord(
        casesWithInterpretations.all,
        record,
      );
      const hasTierChange = interpretationSetHasRecord(
        casesWithInterpretations.withTierChange,
        record,
      );
      if (category === "tier_change" && hasTierChange) {
        matchingRecords.add(interpretationRecordKey(record));
      } else if (
        category === "other_changes" &&
        hasAnyInterpretation &&
        !hasTierChange
      ) {
        matchingRecords.add(interpretationRecordKey(record));
      } else if (
        category === "author" &&
        specificValue &&
        interpretationSetHasRecord(
          casesWithInterpretations.byAuthor?.get(specificValue),
          record,
        )
      ) {
        matchingRecords.add(interpretationRecordKey(record));
      } else if (
        category === "gene" &&
        specificValue &&
        interpretationSetHasRecord(
          casesWithInterpretations.byGene?.get(specificValue),
          record,
        )
      ) {
        matchingRecords.add(interpretationRecordKey(record));
      } else if (category === "without" && !hasAnyInterpretation) {
        matchingRecords.add(interpretationRecordKey(record));
      }
    });

    return matchingRecords;
  });

  if (operator === "AND") {
    return records.filter((record) =>
      matchingSets.every((set) => set.has(interpretationRecordKey(record))),
    );
  }

  const union = new Set();
  matchingSets.forEach((set) => set.forEach((key) => union.add(key)));
  return records.filter((record) =>
    operator === "NOT"
      ? !union.has(interpretationRecordKey(record))
      : union.has(interpretationRecordKey(record)),
  );
};

const compareNullable = (left, right, sort) => {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return sort === "ascending"
    ? d3.ascending(left, right)
    : d3.descending(left, right);
};

export const filterCaseReportRecords = (
  sourceRecords = [],
  searchFilters = {},
  fields = [],
  externalData = {},
) => {
  let records = sourceRecords.filter((record) => record.visible !== false);
  records = applyExternalFilters(
    records,
    searchFilters,
    externalData.casesWithInterpretations,
  );
  const hasFieldContext =
    externalData.dataset != null || (externalData.datasets || []).length > 0;
  const recordHasField = (record, field) =>
    !hasFieldContext ||
    (datasetHasField(externalData.dataset, field) &&
      sourceDatasetHasField(
        record,
        externalData.datasets,
        field,
        externalData.dataset,
      ));
  const recordFieldValue = (record, field) =>
    hasFieldContext
      ? recordHasField(record, field)
        ? getSourceScopedFieldValue(
            record,
            externalData.datasets,
            field,
            externalData.dataset,
          )
        : undefined
      : getValueByPath(record, field);

  nonEmptyFilterEntries(searchFilters).forEach(([key, selectedValue]) => {
    const fallbackFilter = reportFilters().find((filter) => filter.name === key);
    const field = fields.find((candidate) => candidate.name === key);
    const renderer = field?.renderer || fallbackFilter?.renderer;

    if (fallbackFilter?.external || field?.external) return;

    const fieldNotApplicable = buildFieldNotApplicable(
      sourceRecords,
      key,
      externalData.dataset,
    );

    if (key === "texts") {
      const searchText = `${selectedValue}`.toLowerCase();
      const searchableFields = fields.filter(
        (candidate) => candidate.renderer === "select",
      );
      records = records.filter((record) =>
        searchableFields
          .map((candidate) => recordFieldValue(record, candidate.name) ?? "")
          .flat()
          .join(",")
          .toLowerCase()
          .includes(searchText),
      );
      return;
    }

    if (renderer === "date-range") {
      const range = normalizeSpecimenDateRangeFilter(selectedValue);
      if (!range) return;
      records = records.filter(
        (record) =>
          !range.invalid &&
          (fieldNotApplicable(record) ||
            (recordHasField(record, key) &&
              specimenDateMatchesRangeFilter(recordFieldValue(record, key), range))),
      );
      return;
    }

    if (renderer === "slider" && Array.isArray(selectedValue)) {
      // Reset can submit an empty extent, serialized as [null, null] when saved.
      if (selectedValue.every((value) => value == null)) return;

      const extent = getNumericFilterExtent(
        sourceRecords.map((record) => recordFieldValue(record, key)).flat(),
      );
      // NA cases are kept only while the lower bound is at the slider's minimum.
      const includesNA = Number(selectedValue[0]) <= (extent[0] ?? 0);

      records = records.filter((record) => {
        const value = normalizeNumericFilterValue(recordFieldValue(record, key));
        if (value === undefined) return includesNA;
        return value >= selectedValue[0] && value <= selectedValue[1];
      });
      return;
    }

    if (renderer === "select") {
      const selectedValues = normalizeValues(selectedValue);
      records = records.filter(
        (record) =>
          fieldNotApplicable(record) ||
          (recordHasField(record, key) &&
            selectedValues.some((item) =>
              recordMatchesSelection(recordFieldValue(record, key), item),
            )),
      );
      return;
    }

    if (renderer === "cascader") {
      const selectedValues = normalizeValues(selectedValue);
      const operator = (searchFilters.operator || "OR").toUpperCase();
      const matches = (record, item) =>
        recordHasField(record, key) &&
        recordMatchesSelection(recordFieldValue(record, key), item);

      records = records.filter((record) => {
        if (fieldNotApplicable(record)) return true;
        if (operator === "AND") {
          return selectedValues.every((item) => matches(record, item));
        }
        if (operator === "NOT") {
          return selectedValues.every((item) => !matches(record, item));
        }
        return selectedValues.some((item) => matches(record, item));
      });
    }
  });

  const orderId = searchFilters.orderId || defaultSearchFilters().orderId;
  const ordering =
    orderListViewFilters.find((entry) => entry.id === orderId) ||
    orderListViewFilters[0];

  return records.sort((left, right) => {
    const orderingValue = (record) =>
      ordering.attribute === "pair"
        ? getValueByPath(record, ordering.attribute)
        : recordFieldValue(record, ordering.attribute);
    let result = 0;
    if (ordering.attribute === "specimen_date") {
      const leftParsed = parseSpecimenDate(orderingValue(left));
      const rightParsed = parseSpecimenDate(orderingValue(right));
      result = compareNullable(
        specimenDateSortKey(leftParsed),
        specimenDateSortKey(rightParsed),
        ordering.sort,
      );
      if (result === 0 && leftParsed && rightParsed) {
        result = compareNullable(
          specimenDateEndKey(leftParsed),
          specimenDateEndKey(rightParsed),
          ordering.sort,
        );
      }
    } else {
      result = compareNullable(
        orderingValue(left),
        orderingValue(right),
        ordering.sort,
      );
    }
    if (result !== 0) return result;
    return d3.ascending(
      sourceCaseIdentityKey(left) || left.pair,
      sourceCaseIdentityKey(right) || right.pair,
    );
  });
};

export const searchCaseReportRecords = (
  records,
  searchFilters,
  fields,
  externalData,
) => {
  const matchedRecords = filterCaseReportRecords(
    records,
    searchFilters,
    fields,
    externalData,
  );
  const page = searchFilters?.page || defaultSearchFilters().page;
  const perPage =
    searchFilters?.per_page || defaultSearchFilters().per_page;

  return {
    matchedRecords,
    pageRecords: matchedRecords.slice((page - 1) * perPage, page * perPage),
  };
};

export const buildPopulationMaps = (
  records = [],
  kpiFields = [],
  fieldContext = {},
) => {
  const populations = {};
  const hasFieldContext =
    fieldContext.dataset != null || (fieldContext.datasets || []).length > 0;

  kpiFields.forEach((field) => {
    populations[field.id] = records
      .map((record) => ({
        pair: record.pair,
        datasetId: record.datasetId,
        caseReportId: record.caseReportId,
        value: hasFieldContext
          ? getSourceScopedFieldValue(
              record,
              fieldContext.datasets,
              field.id,
              fieldContext.dataset,
            )
          : getValueByPath(record, field.id),
        tumor_type: hasFieldContext
          ? getSourceScopedFieldValue(
              record,
              fieldContext.datasets,
              "tumor_type",
              fieldContext.dataset,
            )
          : record.tumor_type,
      }))
      .filter((item) => item.value != null && !isNaN(item.value));
  });

  return populations;
};

let localSearchSequence = 0;

export const createLocalSearchId = () => {
  localSearchSequence += 1;
  return `local-search-${Date.now()}-${localSearchSequence}`;
};
