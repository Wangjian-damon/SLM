import type { CanonicalCase } from "../src/runtime/run-canonical-case";
import { C001_C010 } from "./c001-c010";
import { C011_C020 } from "./c011-c020";
import { C021_C030 } from "./c021-c030";

/** The frozen canonical corpus: C001-C030 (R03 §7). Order is part of the contract. */
export const CANONICAL_CASES: readonly CanonicalCase[] = [
  ...C001_C010,
  ...C011_C020,
  ...C021_C030,
];
