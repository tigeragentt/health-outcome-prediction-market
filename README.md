# Health-Outcome Prediction Market Resolver

A binary prediction market — **"Will reported cases of X exceed Y by date Z?"** — that is
resolved **trustlessly** by a Chainlink CRE workflow reading official public-health data
(**CDC** `data.cdc.gov` / Socrata, or **WHO** Global Health Observatory) at resolution time.

> Oracle-resolved markets are a proven pattern; the healthcare-data angle makes it fresh.
> No AI judge, no trusted reporter — the outcome is a deterministic comparison of an
> official statistic against an on-chain threshold, agreed by CRE node consensus.

---

## How it works

```
   createMarket(question, dataQuery, threshold, comparator, resolutionDate)
            │
            ▼
   ┌──────────────────────┐     after date Z, anyone calls
   │ HealthOutcomeMarket  │ ──► requestResolution(marketId)
   │      (Solidity)      │         │
   └──────────────────────┘         │ emits ResolutionRequested(...)
            ▲                        ▼
            │            ┌────────────────────────────┐
            │            │  CRE workflow (TypeScript)  │
            │            │  1. decode event            │
   onReport │            │  2. GET CDC / WHO data ─────┼──► data.cdc.gov
   (via      ◄───────────┤  3. observed vs threshold   │     ghoapi.azureedge.net
   Forwarder)            │  4. sign + writeReport      │
                         └────────────────────────────┘
            (every CRE node must read the SAME value → identical consensus)
```

1. **Create** a market with a machine-readable `dataQuery` describing exactly which
   public dataset/metric resolves it.
2. After the resolution date, **anyone** calls `requestResolution(marketId)`, emitting
   `ResolutionRequested`.
3. The **CRE workflow** (EVM log trigger) catches it, fetches the metric from CDC/WHO via
   the HTTP capability, fanned out across nodes with **identical consensus**.
4. It compares the observed value to the threshold using the market's comparator and
   **settles on-chain** with a signed report delivered to `onReport()`.

Trust comes from: a fixed, public data source + identical cross-node consensus + a
forwarder/workflow-owner check in the contract. No single party can move the outcome.

---

## Project layout

```
health-outcome-prediction-market/
├── project.yaml                      # CRE project (RPCs, targets)
├── secrets.yaml                      # empty — public data needs no secrets
├── contracts/
│   ├── HealthOutcomeMarket.sol       # market + CRE report receiver
│   └── interfaces/ReceiverTemplate.sol  # reusable CRE forwarder/identity base
├── cre-workflow/
│   ├── main.ts                      # EVM log trigger + orchestration
│   ├── datasource.ts                # CDC/WHO HTTP fetch + consensus
│   ├── evm.ts                       # sign report + writeReport
│   ├── types.ts                     # config schema + shared enums
│   ├── config.json                  # market address, chain, gas
│   ├── workflow.yaml                # workflow targets
│   └── package.json
└── frontend/                        # React + Vite dApp (viem, MetaMask)
    └── src/                         # create markets, browse, request resolution
```

---

## The `dataQuery` format

A semicolon-separated `key=value` string stored on-chain and emitted in the event.

**CDC (Socrata)** — aggregate query, read the alias from `$select`:
```
source=cdc;dataset=<dataset-id>;select=sum(case_count) as total;where=year='2026';valueField=total
```
→ `https://data.cdc.gov/resource/<dataset-id>.json?$select=sum(case_count) as total&$where=year='2026'&$limit=1`

**WHO (GHO, OData v4)** — read `NumericValue` from the first filtered row:
```
source=who;indicator=WHOSIS_000001;filter=SpatialDim eq 'USA';valueField=NumericValue
```
→ `https://ghoapi.azureedge.net/api/WHOSIS_000001?$filter=SpatialDim eq 'USA'`

> Pick a dataset/indicator whose value is **stable at resolution time** (already-finalized
> reporting period), so all CRE nodes read an identical number. The observed value is
> rounded to an integer to match the `uint256` threshold.

`comparator` (uint8): `0`=`>`, `1`=`>=`, `2`=`<`, `3`=`<=`. YES = condition satisfied.

---

## Run it

### CRE workflow — simulate (no deploy needed)
```bash
bun install --cwd ./cre-workflow
cre workflow simulate cre-workflow --target local-simulation
```

> Deployment (`cre workflow deploy`) requires Early Access approval, a funded wallet, and a
> linked key — simulate first.

### Frontend — React + Vite dApp
A minimal dApp (viem + MetaMask, Sepolia) to create markets, browse them, and trigger
resolution. Connect a wallet to open a market (question, CRE `dataQuery`, threshold,
comparator, resolution date); once a market's date passes, **Request Resolution** emits the
event the CRE workflow settles.

```bash
cd frontend
cp .env.example .env        # set CONTRACT_ADDRESS to the deployed market + an RPC_URL
npm install
npm run dev                 # http://localhost:5173
```

> Until `CONTRACT_ADDRESS` points at a deployed `HealthOutcomeMarket`, the app runs but lists
> no markets. `npm run build` produces a static bundle in `frontend/dist/`.

---

## Wiring before a real run

- Deploy `HealthOutcomeMarket` with the correct **Keystone Forwarder** address (constructor arg).
- Optionally lock down the workflow identity via the inherited `ReceiverTemplate` setters:
  `setExpectedAuthor(workflowOwner)` and `setExpectedWorkflowName("health-resolver")`.
- Put the deployed market address into `cre-workflow/config.json`.
- Create at least one market and call `requestResolution` after its date to trigger the workflow.

## Open items
- **`chainSelectorName`** in `config.json` / `project.yaml` — defaulted to
  `ethereum-testnet-sepolia`; confirm for your target network.
