/** @jest-environment node */

import {
  DEFAULT_DISPLAY_STYLE,
  LONGITUDINAL_DISPLAY_STYLE,
  isLongitudinalDisplayStyle,
  resolveDisplayStyle,
} from "./displayStyle";

describe("dataset display style", () => {
  it.each([
    [undefined, DEFAULT_DISPLAY_STYLE],
    [null, DEFAULT_DISPLAY_STYLE],
    [{}, DEFAULT_DISPLAY_STYLE],
    [{ displayStyle: "unknown" }, DEFAULT_DISPLAY_STYLE],
    [{ displayStyle: "default" }, DEFAULT_DISPLAY_STYLE],
    [{ displayStyle: "longitudinal" }, LONGITUDINAL_DISPLAY_STYLE],
  ])("resolves %p to %s", (dataset, expected) => {
    expect(resolveDisplayStyle(dataset)).toBe(expected);
  });

  it("requires an explicit longitudinal displayStyle", () => {
    expect(isLongitudinalDisplayStyle()).toBe(false);
    expect(isLongitudinalDisplayStyle({ displayStyle: "unknown" })).toBe(false);
    expect(isLongitudinalDisplayStyle({ displayStyle: "default" })).toBe(false);
    expect(isLongitudinalDisplayStyle({ displayStyle: "longitudinal" })).toBe(
      true,
    );
  });
});
