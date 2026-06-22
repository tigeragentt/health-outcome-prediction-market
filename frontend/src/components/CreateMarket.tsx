import { useEffect, useState } from "react";
import { useWrite } from "@/lib/hooks";
import { useWallet } from "@/lib/wallet";
import { CONTRACT_ADDRESS, MARKET_ABI, COMPARATORS } from "@/lib/contract";

const DATA_QUERY_PLACEHOLDER =
  "source=cdc;dataset=<id>;select=sum(case_count) as total;where=year='2026';valueField=total";

export function CreateMarket({ onMarketCreated }: { onMarketCreated?: () => void }) {
  const { walletClient } = useWallet();
  const create = useWrite(walletClient);

  const [question, setQuestion] = useState("");
  const [dataQuery, setDataQuery] = useState("");
  const [threshold, setThreshold] = useState("");
  const [comparator, setComparator] = useState(0);
  const [resolutionDate, setResolutionDate] = useState("");

  useEffect(() => {
    if (create.isSuccess) {
      setQuestion("");
      setDataQuery("");
      setThreshold("");
      setComparator(0);
      setResolutionDate("");
      onMarketCreated?.();
      create.reset();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [create.isSuccess]);

  const thresholdValid = /^\d+$/.test(threshold);
  const resolutionTs = resolutionDate ? Math.floor(new Date(resolutionDate).getTime() / 1000) : 0;
  const canSubmit =
    question.trim() !== "" &&
    dataQuery.trim() !== "" &&
    thresholdValid &&
    resolutionTs > 0 &&
    !create.isBusy;

  const onSubmit = () =>
    create.write({
      address: CONTRACT_ADDRESS,
      abi: MARKET_ABI,
      functionName: "createMarket",
      args: [
        question.trim(),
        dataQuery.trim(),
        BigInt(threshold),
        comparator,
        BigInt(resolutionTs),
      ],
    });

  return (
    <section className="panel create-panel">
      <div className="create-head">
        <h2 className="section-title">Create a Market</h2>
        <span className="muted-xs">Anyone can open a market</span>
      </div>

      <div className="field">
        <label className="field-label">Question</label>
        <input
          className="input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Will US measles cases exceed 300 by 2026-09-01?"
        />
      </div>

      <div className="field">
        <label className="field-label">CRE data query (CDC Socrata / WHO GHO)</label>
        <textarea
          className="input textarea mono"
          rows={3}
          value={dataQuery}
          onChange={(e) => setDataQuery(e.target.value)}
          placeholder={DATA_QUERY_PLACEHOLDER}
        />
        <p className="field-hint">
          The workflow reads this source at resolution time. See the project README for the
          <span className="mono"> dataQuery</span> format.
        </p>
      </div>

      <div className="form-row">
        <div className="field">
          <label className="field-label">YES condition</label>
          <select
            className="input select"
            value={comparator}
            onChange={(e) => setComparator(Number(e.target.value))}
          >
            {COMPARATORS.map((c) => (
              <option key={c.value} value={c.value}>
                observed {c.symbol} threshold ({c.label})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label">Threshold (integer)</label>
          <input
            className="input"
            type="number"
            min="0"
            step="1"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="300"
          />
        </div>
      </div>

      <div className="field">
        <label className="field-label">Resolution date</label>
        <input
          className="input"
          type="datetime-local"
          value={resolutionDate}
          onChange={(e) => setResolutionDate(e.target.value)}
        />
        <p className="field-hint">Resolution can be requested at/after this time.</p>
      </div>

      {create.error && <p className="field-error">{create.error}</p>}

      <button onClick={onSubmit} disabled={!canSubmit} className="btn btn-primary btn-block">
        {create.isBusy ? "Confirming…" : "Create Market"}
      </button>
    </section>
  );
}
