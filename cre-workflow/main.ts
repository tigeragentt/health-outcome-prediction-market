// main.ts
// Health-outcome prediction market resolver.
// Listens for ResolutionRequested events, reads CDC/WHO data at resolution
// time, computes the binary outcome, and settles the market on-chain.

import { cre, type Runtime, Runner, getNetwork, bytesToHex, EVMLog } from "@chainlink/cre-sdk";
import { keccak256, toHex, decodeEventLog, parseAbi } from "viem";
import { configSchema, type Config, Comparator, Outcome } from "./types";
import { fetchObservedValue } from "./datasource";
import { settleMarket } from "./evm";

/** Event emitted by HealthOutcomeMarket.requestResolution(). */
const eventAbi = parseAbi([
  "event ResolutionRequested(uint256 indexed marketId, string dataQuery, uint256 threshold, uint8 comparator)",
]);
const eventSignature = "ResolutionRequested(uint256,string,uint256,uint8)";

/** Apply the market's comparator: does `observed` satisfy the YES condition? */
const isYes = (observed: bigint, threshold: bigint, comparator: number): boolean => {
  switch (comparator) {
    case Comparator.GreaterThan:
      return observed > threshold;
    case Comparator.GreaterOrEqual:
      return observed >= threshold;
    case Comparator.LessThan:
      return observed < threshold;
    case Comparator.LessOrEqual:
      return observed <= threshold;
    default:
      throw new Error(`Unknown comparator: ${comparator}`);
  }
};

/*********************************
 * Log Trigger Handler
 *********************************/

const onLogTrigger = (runtime: Runtime<Config>, log: EVMLog): string => {
  try {
    // 1. Decode the ResolutionRequested event.
    const topics = log.topics.map((t) => bytesToHex(t)) as [`0x${string}`, ...`0x${string}`[]];
    const data = bytesToHex(log.data);
    const decoded = decodeEventLog({ abi: eventAbi, data, topics });

    const marketId = decoded.args.marketId as bigint;
    const dataQuery = decoded.args.dataQuery as string;
    const threshold = decoded.args.threshold as bigint;
    const comparator = Number(decoded.args.comparator as bigint | number);

    runtime.log(`Resolution requested — market ${marketId}, threshold ${threshold}, comparator ${comparator}`);
    runtime.log(`dataQuery: ${dataQuery}`);

    // 2. Read CDC/WHO data at resolution time (cross-node consensus).
    const observed = fetchObservedValue(runtime, dataQuery);

    // 3. Compute the binary outcome.
    const outcome = isYes(observed, threshold, comparator) ? Outcome.Yes : Outcome.No;
    runtime.log(`Outcome: ${outcome === Outcome.Yes ? "YES" : "NO"} (observed ${observed} vs threshold ${threshold})`);

    // 4. Settle on-chain.
    const txHash = settleMarket(runtime, marketId, outcome, observed);
    runtime.log(`Market ${marketId} settled in ${txHash}`);

    return "Resolution Processed";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    runtime.log(`onLogTrigger error: ${msg}`);
    throw err;
  }
};

/*********************************
 * Workflow Initialization
 *********************************/

const initWorkflow = (config: Config) => {
  const network = getNetwork({
    chainFamily: "evm",
    chainSelectorName: config.evms[0].chainSelectorName,
    isTestnet: true,
  });
  if (!network) {
    throw new Error(`Network not found for chain selector name: ${config.evms[0].chainSelectorName}`);
  }

  const evmClient = new cre.capabilities.EVMClient(network.chainSelector.selector);
  const resolutionRequestedHash = keccak256(toHex(eventSignature));

  return [
    cre.handler(
      evmClient.logTrigger({
        addresses: [config.evms[0].marketAddress],
        topics: [{ values: [resolutionRequestedHash] }],
        confidence: "CONFIDENCE_LEVEL_FINALIZED",
      }),
      onLogTrigger
    ),
  ];
};

/*********************************
 * Entry Point
 *********************************/

export async function main() {
  const runner = await Runner.newRunner<Config>({ configSchema });
  await runner.run(initWorkflow);
}

main();
