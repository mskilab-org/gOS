/** @jest-environment node */

import { getGnomadVariant, getGnomadVariantUrl } from "./gnomad";

describe("gnomAD variant links", () => {
  test.each([
    [
      "1:3329058-3329058 G>T",
      {
        chromosome: "1",
        position: "3329058",
        referenceAllele: "G",
        alternateAllele: "T",
      },
    ],
    [
      "chrX:123-124 ac>a",
      {
        chromosome: "X",
        position: "123",
        referenceAllele: "AC",
        alternateAllele: "A",
      },
    ],
    [
      "chrM:100-101 a > g",
      {
        chromosome: "M",
        position: "100",
        referenceAllele: "A",
        alternateAllele: "G",
      },
    ],
  ])("reads the gnomAD variant from %s", (variantG, expected) => {
    expect(getGnomadVariant({ Variant_g: variantG })).toEqual(expected);
  });

  test("builds the gnomAD 2.1 variant URL", () => {
    expect(
      getGnomadVariantUrl({ Variant_g: "1:3329058-3329058 G>T" }),
    ).toBe(
      "https://gnomad.broadinstitute.org/variant/1-3329058-G-T?dataset=gnomad_r2_1",
    );
  });

  test("prefers the record's own gnomAD variant over Variant_g", () => {
    const record = {
      Variant_g: "1:109594671-109594671 GC>T",
      gnomad_variant: "1-109594670-TG-T",
    };

    expect(getGnomadVariant(record)).toEqual({
      chromosome: "1",
      position: "109594670",
      referenceAllele: "TG",
      alternateAllele: "T",
    });
    expect(getGnomadVariantUrl(record, "gnomad_r3")).toBe(
      "https://gnomad.broadinstitute.org/variant/1-109594670-TG-T?dataset=gnomad_r3",
    );
  });

  test("falls back to Variant_g when the gnomAD variant is malformed", () => {
    expect(
      getGnomadVariantUrl({
        Variant_g: "1:3329058-3329058 G>T",
        gnomad_variant: "1-3329058",
      }),
    ).toBe(
      "https://gnomad.broadinstitute.org/variant/1-3329058-G-T?dataset=gnomad_r2_1",
    );
  });

  test.each([
    null,
    {},
    { Variant_g: null },
    { Variant_g: "" },
    { Variant_g: "1:100-100" },
    { Variant_g: "1:100 G>T" },
    { Variant_g: "1:100-100 G>" },
    { Variant_g: "1:100-100 G>T extra" },
  ])("does not link a record without a valid genomic variant", (record) => {
    expect(getGnomadVariant(record)).toBeNull();
    expect(getGnomadVariantUrl(record)).toBeNull();
  });
});
