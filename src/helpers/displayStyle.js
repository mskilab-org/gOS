export const DEFAULT_DISPLAY_STYLE = "default";
export const LONGITUDINAL_DISPLAY_STYLE = "longitudinal";

/** Stock prerelease card/header layout is the default; longitudinal requires an explicit opt-in. */
export function resolveDisplayStyle(dataset) {
  return dataset?.displayStyle === LONGITUDINAL_DISPLAY_STYLE
    ? LONGITUDINAL_DISPLAY_STYLE
    : DEFAULT_DISPLAY_STYLE;
}

export function isLongitudinalDisplayStyle(dataset) {
  return resolveDisplayStyle(dataset) === LONGITUDINAL_DISPLAY_STYLE;
}
