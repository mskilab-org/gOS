import * as d3 from "d3";
import { sourceCaseIdentityKey } from "../../helpers/browseScope";

export const SAVED_SEARCH_COLOR = "saved_search";

const CURRENT = "__current__";
const MULTIPLE = "__multiple__";

const caseKey = (record) => sourceCaseIdentityKey(record) || record.pair;

/**
 * Combine the current query with the selected saved searches for one plot.
 * Cases in several selected searches get their own color, not an arbitrary one.
 */
export const buildSavedSearchCohorts = ({
  currentRecords = [],
  selectedFavorites = [],
  comparisonCohorts = {},
  labels = {},
}) => {
  const recordsByKey = new Map(
    currentRecords.map((record) => [caseKey(record), record]),
  );
  const favoritesByKey = new Map();

  selectedFavorites.forEach((favorite) => {
    (comparisonCohorts?.[favorite.searchId]?.records || []).forEach((record) => {
      const key = caseKey(record);
      if (!recordsByKey.has(key)) recordsByKey.set(key, record);
      if (!favoritesByKey.has(key)) favoritesByKey.set(key, new Set());
      favoritesByKey.get(key).add(favorite);
    });
  });

  const favoritesFor = (record) =>
    Array.from(favoritesByKey.get(caseKey(record)) || []);
  const colorAccessor = (record) => {
    const favorites = favoritesFor(record);
    if (favorites.length === 0) return CURRENT;
    return favorites.length === 1 ? favorites[0].id : MULTIPLE;
  };

  const records = Array.from(recordsByKey.values());
  const sizes = d3.rollup(records, (group) => group.length, colorAccessor);
  const favoriteIds = selectedFavorites.map(({ id }) => id);
  const names = Object.fromEntries(
    selectedFavorites.map(({ id, name }) => [id, name]),
  );
  const colorCategories = [CURRENT, ...favoriteIds, MULTIPLE].filter(
    (category) => category !== MULTIPLE || sizes.has(MULTIPLE),
  );
  const favoriteColor = d3.scaleOrdinal(d3.schemeTableau10).domain(favoriteIds);

  return {
    // Later cases are drawn on top: gray first, then the largest group down, so
    // small cohorts stay visible.
    records: d3.sort(records, (record) => {
      const category = colorAccessor(record);
      return category === CURRENT ? -Infinity : -sizes.get(category);
    }),
    colorConfig: {
      colorAccessor,
      colorScale: d3
        .scaleOrdinal()
        .domain(colorCategories)
        .range(
          colorCategories.map((category) => {
            if (category === CURRENT) return "#bfbfbf";
            return category === MULTIPLE ? "#262626" : favoriteColor(category);
          }),
        ),
      colorCategories,
      categoryLabels: {
        ...names,
        [CURRENT]: labels.current,
        [MULTIPLE]: labels.multiple,
      },
      label: labels.title,
      describeRecord: (record) =>
        favoritesFor(record).map(({ name }) => name).join(", ") ||
        labels.current,
    },
  };
};
