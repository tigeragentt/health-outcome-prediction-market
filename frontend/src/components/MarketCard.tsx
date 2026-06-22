import { Link } from "react-router-dom";
import { useRead } from "@/lib/hooks";
import {
  CONTRACT_ADDRESS,
  MARKET_ABI,
  OUTCOME_LABEL,
  conditionText,
  marketStatus,
} from "@/lib/contract";

type CardMarket = {
  question: string;
  threshold: bigint;
  comparator: number;
  resolutionDate: bigint;
  outcome: number;
  observedValue: bigint;
  settled: boolean;
};

export function MarketCard({ marketId }: { marketId: bigint }) {
  const { data: market, isLoading } = useRead<CardMarket>(
    {
      address: CONTRACT_ADDRESS,
      abi: MARKET_ABI,
      functionName: "getMarket",
      args: [marketId],
    },
    [marketId.toString()]
  );

  if (isLoading) return (
    <div className="card skeleton">
      <div className="skel-bar skel-h6 skel-w34 mb-3" />
      <div className="skel-bar skel-h4 skel-w12" />
    </div>
  );
  if (!market) return null;

  const { question, threshold, comparator, resolutionDate, outcome, observedValue, settled } = market;
  const status = marketStatus(settled, resolutionDate);
  const resolutionDateStr = new Date(Number(resolutionDate) * 1000).toLocaleDateString(undefined, {
    dateStyle: "medium",
  });

  return (
    <Link to={`/market/${marketId.toString()}`} className="card-link">
      <div className="card card-hover">
        <div className="card-head">
          <h3 className="match-title">{question}</h3>
          <span className={`badge ${status.color}`}>{status.label}</span>
        </div>

        <p className="condition-line">
          YES if <span className="mono">{conditionText(comparator, threshold)}</span>
        </p>

        {settled ? (
          <p className="result-line">
            Result:{" "}
            <span className={outcome === 1 ? "outcome-yes" : "outcome-no"}>
              {OUTCOME_LABEL[outcome]}
            </span>{" "}
            <span className="muted-xs">(observed {observedValue.toString()})</span>
          </p>
        ) : (
          <p className="pool-line">Resolves {resolutionDateStr}</p>
        )}
      </div>
    </Link>
  );
}
