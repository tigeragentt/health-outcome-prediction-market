export const CONTRACT_ADDRESS = (
  import.meta.env.CONTRACT_ADDRESS ?? "0x0000000000000000000000000000000000000000"
) as `0x${string}`;

export const MARKET_ABI = [
  {
    name: "marketCount",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "owner",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    name: "createMarket",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "question", type: "string" },
      { name: "dataQuery", type: "string" },
      { name: "threshold", type: "uint256" },
      { name: "comparator", type: "uint8" },
      { name: "resolutionDate", type: "uint64" },
    ],
    outputs: [{ name: "marketId", type: "uint256" }],
  },
  {
    name: "requestResolution",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [],
  },
  {
    name: "getMarket",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "question", type: "string" },
          { name: "dataQuery", type: "string" },
          { name: "threshold", type: "uint256" },
          { name: "comparator", type: "uint8" },
          { name: "resolutionDate", type: "uint64" },
          { name: "outcome", type: "uint8" },
          { name: "observedValue", type: "uint256" },
          { name: "settled", type: "bool" },
        ],
      },
    ],
  },
] as const;

// ─── Outcome (HealthOutcomeMarket.Outcome) ──────────────────────────────────
// 0 = Unresolved, 1 = Yes, 2 = No
export const OUTCOME_LABEL: Record<number, string> = {
  0: "Unresolved",
  1: "YES",
  2: "NO",
};

// ─── Comparator (HealthOutcomeMarket.Comparator) ────────────────────────────
// 0 = >, 1 = >=, 2 = <, 3 = <=
export const COMPARATORS = [
  { value: 0, symbol: ">", label: "greater than" },
  { value: 1, symbol: "≥", label: "greater or equal" },
  { value: 2, symbol: "<", label: "less than" },
  { value: 3, symbol: "≤", label: "less or equal" },
] as const;

export const COMPARATOR_SYMBOL = (c: number) =>
  COMPARATORS.find((x) => x.value === c)?.symbol ?? "?";

/** Human-readable YES condition, e.g. "observed > 300". */
export const conditionText = (comparator: number, threshold: bigint) =>
  `observed ${COMPARATOR_SYMBOL(comparator)} ${threshold.toString()}`;

// ─── Derived status ─────────────────────────────────────────────────────────
// The contract has no status enum, so we derive a badge from `settled` and the
// resolution date the same way the world-cup market surfaces Open/Pending/Settled.
export interface StatusBadge {
  label: string;
  color: string; // CSS class: badge-open | badge-pending | badge-settled
}

export function marketStatus(settled: boolean, resolutionDate: bigint): StatusBadge {
  if (settled) return { label: "Settled", color: "badge-settled" };
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (now >= resolutionDate) return { label: "Ready to Resolve", color: "badge-pending" };
  return { label: "Open", color: "badge-open" };
}
