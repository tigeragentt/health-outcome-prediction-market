// datasource.ts
// Reads CDC (data.cdc.gov / Socrata) or WHO (GHO) data through the CRE HTTP
// capability. The request is fanned out across CRE nodes and aggregated with
// identical consensus, so every node must read the same value for the market
// to settle — that is what makes resolution trustless.

import {
  cre,
  ok,
  consensusIdenticalAggregation,
  type Runtime,
  type HTTPSendRequester,
} from "@chainlink/cre-sdk";
import type { Config, DataQuery, ObservedValue } from "./types";

/**
 * Parse the on-chain `dataQuery` string into a structured query.
 * Format: semicolon-separated key=value pairs, e.g.
 *   "source=cdc;dataset= secdcdc-1234 ;select=sum(case_count) as total;where=year='2026';valueField=total"
 *   "source=who;indicator=WHOSIS_000001;filter=SpatialDim eq 'USA';valueField=NumericValue"
 */
export const parseDataQuery = (raw: string): DataQuery => {
  const parts = raw.split(";");
  const map: Record<string, string> = {};
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = val;
  }

  const source = map.source as DataQuery["source"];
  if (source !== "cdc" && source !== "who") {
    throw new Error(`dataQuery: unsupported source "${map.source}" (expected cdc|who)`);
  }

  return {
    source,
    dataset: map.dataset,
    select: map.select,
    where: map.where,
    indicator: map.indicator,
    filter: map.filter,
    valueField: map.valueField || (source === "who" ? "NumericValue" : ""),
  };
};

/** Build the upstream URL for a parsed query. */
const buildUrl = (q: DataQuery): string => {
  if (q.source === "cdc") {
    if (!q.dataset) throw new Error("dataQuery(cdc): missing dataset");
    if (!q.valueField) throw new Error("dataQuery(cdc): missing valueField (alias from $select)");
    const params = new URLSearchParams();
    if (q.select) params.set("$select", q.select);
    if (q.where) params.set("$where", q.where);
    params.set("$limit", "1");
    return `https://data.cdc.gov/resource/${q.dataset.trim()}.json?${params.toString()}`;
  }
  // WHO GHO (OData v4)
  if (!q.indicator) throw new Error("dataQuery(who): missing indicator");
  const base = `https://ghoapi.azureedge.net/api/${q.indicator.trim()}`;
  return q.filter ? `${base}?$filter=${encodeURIComponent(q.filter)}` : base;
};

/** Extract the numeric value from the first row of the upstream JSON response. */
const extractValue = (q: DataQuery, bodyText: string): number => {
  const json = JSON.parse(bodyText) as unknown;

  let row: Record<string, unknown> | undefined;
  if (q.source === "cdc") {
    // Socrata returns a top-level array.
    const arr = json as Array<Record<string, unknown>>;
    if (!Array.isArray(arr) || arr.length === 0) throw new Error("CDC response had no rows");
    row = arr[0];
  } else {
    // GHO returns { value: [ ... ] }.
    const arr = (json as { value?: Array<Record<string, unknown>> }).value;
    if (!Array.isArray(arr) || arr.length === 0) throw new Error("WHO response had no rows");
    row = arr[0];
  }

  const raw = row[q.valueField];
  if (raw === undefined || raw === null) {
    throw new Error(`valueField "${q.valueField}" not present in response row`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) throw new Error(`valueField "${q.valueField}" is not numeric: ${String(raw)}`);
  return num;
};

/**
 * HTTP request builder. Returns the function CRE invokes on each node.
 * The on-chain market threshold is an integer (uint256), so we round the
 * observed value to the nearest integer before comparison/settlement.
 */
const buildObservedValueRequest =
  (q: DataQuery) =>
  (sendRequester: HTTPSendRequester, _config: Config): ObservedValue => {
    const req = {
      url: buildUrl(q),
      method: "GET" as const,
      headers: { Accept: "application/json" },
      cacheSettings: { readFromCache: true, maxAgeMs: 60_000 },
    };

    const resp = sendRequester.sendRequest(req).result();
    const bodyText = new TextDecoder().decode(resp.body);
    if (!ok(resp)) {
      throw new Error(`HTTP request failed (status ${resp.statusCode}): ${bodyText}`);
    }

    const num = extractValue(q, bodyText);
    return { value: String(Math.round(num)) };
  };

/**
 * Fetch the observed value for a market, with cross-node identical consensus.
 * @returns the observed integer value as a bigint.
 */
export const fetchObservedValue = (runtime: Runtime<Config>, dataQuery: string): bigint => {
  const q = parseDataQuery(dataQuery);
  runtime.log(`Fetching observed value from ${q.source.toUpperCase()} — ${buildUrl(q)}`);

  const httpClient = new cre.capabilities.HTTPClient();
  const observed: ObservedValue = httpClient
    .sendRequest(
      runtime,
      buildObservedValueRequest(q),
      consensusIdenticalAggregation<ObservedValue>()
    )(runtime.config)
    .result();

  runtime.log(`Observed value (consensus): ${observed.value}`);
  return BigInt(observed.value);
};
