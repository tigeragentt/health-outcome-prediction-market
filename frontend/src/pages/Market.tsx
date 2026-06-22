import { Link, useParams } from "react-router-dom";
import { useRead, useWrite } from "@/lib/hooks";
import { useWallet } from "@/lib/wallet";
import {
  CONTRACT_ADDRESS,
  MARKET_ABI,
  OUTCOME_LABEL,
  COMPARATOR_SYMBOL,
  conditionText,
  marketStatus,
} from "@/lib/contract";

type Market = {
  question: string;
  dataQuery: string;
  threshold: bigint;
  comparator: number;
  resolutionDate: bigint;
  outcome: number;
  observedValue: bigint;
  settled: boolean;
};

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
    </div>
  );
}

export function MarketPage() {
  const { id } = useParams<{ id: string }>();
  const marketId = BigInt(id ?? "0");
  const { walletClient, isConnected } = useWallet();

  const { data: market, isLoading, refetch: refetchMarket } = useRead<Market>(
    { address: CONTRACT_ADDRESS, abi: MARKET_ABI, functionName: "getMarket", args: [marketId] },
    [id]
  );

  const resolve = useWrite(walletClient);

  if (resolve.isSuccess) { refetchMarket(); resolve.reset(); }

  if (isLoading) return (
    <div className="detail skeleton">
      <div className="skel-bar skel-h4 skel-w24" />
      <div className="skel-bar skel-block skel-32" />
      <div className="skel-bar skel-block skel-40" />
    </div>
  );

  if (!market) return (
    <div className="empty">
      <p>Market not found.</p>
      <Link to="/" style={{ color: "var(--emerald-400)", textDecoration: "underline", marginTop: "0.5rem", display: "block" }}>← Back to markets</Link>
    </div>
  );

  const { question, dataQuery, threshold, comparator, resolutionDate, outcome, observedValue, settled } = market;
  const status = marketStatus(settled, resolutionDate);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const canResolve = !settled && now >= resolutionDate;
  const resolutionDateObj = new Date(Number(resolutionDate) * 1000);

  return (
    <div className="detail">
      <Link to="/" className="back-link">← All markets</Link>

      {/* Header card */}
      <div className="panel">
        <div className="detail-head">
          <h1 className="detail-title">{question}</h1>
          <span className={`badge badge-lg ${status.color}`}>{status.label}</span>
        </div>
        <p className="muted muted-top">
          Resolves <span className="strong">YES</span> if{" "}
          <span className="mono strong">{conditionText(comparator, threshold)}</span>
        </p>
        {settled ? (
          <p className="muted muted-top">
            Result:{" "}
            <span className={outcome === 1 ? "outcome-yes" : "outcome-no"}>{OUTCOME_LABEL[outcome]}</span>{" "}
            — observed value <span className="strong">{observedValue.toString()}</span>
          </p>
        ) : (
          <p className="muted muted-top">
            Resolution available after{" "}
            <span className="strong">{resolutionDateObj.toLocaleString()}</span>
          </p>
        )}
      </div>

      {/* Market parameters */}
      <div className="panel stack">
        <h2 className="section-title">Resolution criteria</h2>
        <div className="stat-grid">
          <StatBox label="Comparator" value={COMPARATOR_SYMBOL(comparator)} />
          <StatBox label="Threshold" value={threshold.toString()} />
        </div>
        <div>
          <p className="label-xs">CRE data query</p>
          <pre className="dataquery">{dataQuery}</pre>
        </div>
      </div>

      {/* Error messages */}
      {resolve.error && <p className="alert-error">{resolve.error}</p>}

      {/* Actions */}
      {isConnected && walletClient ? (
        <div className="stack-sm">
          {canResolve && (
            <button
              onClick={() => resolve.write({ address: CONTRACT_ADDRESS, abi: MARKET_ABI, functionName: "requestResolution", args: [marketId] })}
              disabled={resolve.isBusy}
              className="btn btn-warning btn-block btn-lg"
            >
              {resolve.isBusy ? "Confirming…" : "Request Resolution"}
            </button>
          )}

          {canResolve && (
            <div className="info-box info-pending">
              ⏳ After you request resolution, Chainlink CRE reads the data source and settles this
              market on-chain.
            </div>
          )}

          {!settled && !canResolve && (
            <div className="info-box">
              Resolution opens after {resolutionDateObj.toLocaleString()}.
            </div>
          )}

          {settled && (
            <div className="info-box">
              This market is settled. Outcome:{" "}
              <span className={outcome === 1 ? "outcome-yes" : "outcome-no"}>{OUTCOME_LABEL[outcome]}</span>.
            </div>
          )}
        </div>
      ) : (
        <div className="info-box">Connect your wallet to request resolution.</div>
      )}
    </div>
  );
}
