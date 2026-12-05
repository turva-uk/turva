import { expect, it } from "vitest";

import { hazardVersion } from "./hazardVersion";

it.each([
  [0, undefined],
  [1, "1"],
  [49, "49"],
  [50, "50 or later"],
])("gives a history of %i changes the version %s", (changes, version) => {
  expect(hazardVersion(Array.from({ length: changes }))).toBe(version);
});
