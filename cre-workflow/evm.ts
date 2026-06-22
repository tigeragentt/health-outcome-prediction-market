// evm.ts
// On-chain settlement via CRE's report + EVM Write capability.
// Signs an ABI-encoded resolution report and delivers it to the market
// contract's onReport() through the Keystone Forwarder.

import {
  cre,
  type Runtime,
  getNetwork,
  bytesToHex,
  hexToBase64,
} from "@chainlink/cre-sdk";
import { encodeAbiParameters, parseAbiParameters } from "viem";
import type { Config } from "./types";

/**
 * Settle a market on-chain.
 * @param marketId      market being resolved
 * @param outcome       1 = Yes, 2 = No (HealthOutcomeMarket.Outcome)
 * @param observedValue integer value read from CDC/WHO at resolution time
 * @returns settlement transaction hash
 */
export function settleMarket(
  runtime: Runtime<Config>,
  marketId: bigint,
  outcome: number,
  observedValue: bigint
): string {
  const evmCfg = runtime.config.evms[0];

  const network = getNetwork({
    chainFamily: "evm",
    chainSelectorName: evmCfg.chainSelectorName,
    isTestnet: true,
  });
  if (!network) throw new Error(`Unknown chain name: ${evmCfg.chainSelectorName}`);

  runtime.log(`Settling market ${marketId} at ${evmCfg.marketAddress} → outcome=${outcome}, observed=${observedValue}`);

  const evmClient = new cre.capabilities.EVMClient(network.chainSelector.selector);

  // Report payload MUST match HealthOutcomeMarket.onReport's abi.decode.
  const reportData = encodeAbiParameters(
    parseAbiParameters("uint256 marketId, uint8 outcome, uint256 observedValue"),
    [marketId, outcome, observedValue]
  );

  // Sign the report (ECDSA over keccak256 — EVM-compatible).
  const reportResponse = runtime
    .report({
      encodedPayload: hexToBase64(reportData),
      encoderName: "evm",
      signingAlgo: "ecdsa",
      hashingAlgo: "keccak256",
    })
    .result();

  // Deliver the signed report to the contract via onReport().
  const writeReportResult = evmClient
    .writeReport(runtime, {
      receiver: evmCfg.marketAddress,
      report: reportResponse,
      gasConfig: { gasLimit: evmCfg.gasLimit },
    })
    .result();

  const txHash = bytesToHex(writeReportResult.txHash ?? new Uint8Array(32));
  runtime.log(`Settlement tx hash: ${txHash}`);
  return txHash;
}
