import assert from "node:assert/strict";
import test from "node:test";
import { getZodiacForYear, ZODIAC_ANIMALS } from "@/utils/zodiac";

test("getZodiacForYear uses 2020 as the rat baseline", () => {
  assert.equal(getZodiacForYear(2020).key, "rat");
  assert.equal(getZodiacForYear(2024).key, "dragon");
  assert.equal(getZodiacForYear(2025).key, "snake");
  assert.equal(getZodiacForYear(2026).key, "horse");
});

test("getZodiacForYear cycles through all twelve animals in order", () => {
  const years = Array.from({ length: 12 }, (_, index) =>
    getZodiacForYear(2020 + index)
  );

  assert.deepEqual(years, [...ZODIAC_ANIMALS]);
  assert.equal(getZodiacForYear(2019).key, "pig");
  assert.equal(getZodiacForYear(2000).key, "dragon");
  assert.equal(getZodiacForYear(1900).key, "rat");
});
