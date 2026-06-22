// types.ts
// Configuration schema and shared types for the health-outcome resolver workflow.

import { z } from "zod";

/*********************************
 * Configuration Schemas
 *********************************/

/** Per-chain config: which chain, which market contract, and the write gas limit. */
const evmConfigSchema = z.object({
  chainSelectorName: z.string().min(1),
  marketAddress: z
    .string()
    .regex(/^0x[a-fA-F0-9]{40}$/u, "marketAddress must be a 0x-prefixed 20-byte hex"),
  // Numeric string (parsed from JSON config).
  gasLimit: z
    .string()
    .regex(/^\d+$/, "gasLimit must be a numeric string")
    .refine((val) => Number(val) > 0, { message: "gasLimit must be greater than 0" }),
});

/** Main workflow config (config.json). Public data → no API keys required. */
export const configSchema = z.object({
  evms: z.array(evmConfigSchema).min(1, "At least one EVM config is required"),
});

export type Config = z.infer<typeof configSchema>;

/*********************************
 * Data-source types
 *********************************/

/**
 * The value the workflow observed from CDC/WHO at resolution time.
 * Returned as a decimal integer STRING so CRE's identical-consensus
 * aggregation compares byte-for-byte across nodes (bigint/number can
 * serialize inconsistently).
 */
export type ObservedValue = { value: string };

/** Parsed form of the on-chain `dataQuery` string. */
export type DataQuery = {
  source: "cdc" | "who";
  // CDC (Socrata): dataset id, e.g. " secdcdc-1234 "
  dataset?: string;
  // CDC: raw SoQL $select / $where clauses
  select?: string;
  where?: string;
  // WHO (GHO): indicator code, e.g. "WHOSIS_000001"
  indicator?: string;
  // WHO: OData $filter, e.g. "SpatialDim eq 'USA'"
  filter?: string;
  // Field to read the numeric value from in the first returned row.
  // CDC default: the alias used in $select. WHO default: "NumericValue".
  valueField: string;
};

/** Comparator enum — MUST match HealthOutcomeMarket.Comparator in Solidity. */
export enum Comparator {
  GreaterThan = 0,
  GreaterOrEqual = 1,
  LessThan = 2,
  LessOrEqual = 3,
}

/** Outcome enum — MUST match HealthOutcomeMarket.Outcome in Solidity. */
export enum Outcome {
  Unresolved = 0,
  Yes = 1,
  No = 2,
}
