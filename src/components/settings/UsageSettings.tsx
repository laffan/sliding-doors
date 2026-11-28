// Settings → Usage: what the app's requests have cost, by model (the
// expert in text, the expert in voice, and the transcription of what the
// person says in voice) and by day. Estimates from published prices; the
// provider's billing page is authoritative.
import { useEffect, useState } from "react";
import { formatUsd, modelLabel, realtimeLabel } from "../../lib/ai/models";
import { amountOf, loadUsage, resetUsage, usageByDay, usageByModel, type UsageEvent } from "../../lib/ai/usage";
import { providerLabel } from "../../lib/settings";

const USE_LABEL = { chat: "Text", voice: "Voice", transcribe: "Voice transcript", read: "Read aloud", outline: "Topics covered" } as const;

export function UsageSettings() {
  const [events, setEvents] = useState<UsageEvent[] | null>(null);
  const [armed, setArmed] = useState(false);
  const load = () => void loadUsage().then(setEvents).catch(() => setEvents([]));
  useEffect(load, []);
  const rows = events ? usageByModel(events) : [];
  const days = events ? usageByDay(events) : [];
  const total = rows.reduce((t, r) => t + r.costUsd, 0);
  const unpriced = rows.some((r) => r.unpriced);
  const cost = (n: number, u: boolean) => `${u ? "≥ " : ""}${formatUsd(n)}`;
  return (
    <>
      <p className="hint">
        Estimated from published prices, by tokens: the expert in text, the expert in voice (OpenAI Realtime, audio and
        text), the transcription of what you say in voice, replies read aloud and voice samples (Realtime), and the outline
        of topics covered. Your provider's billing page is authoritative.
      </p>
      <div className="usage-total">
        <span>All time</span>
        <strong>{cost(total, unpriced)}</strong>
      </div>
      <h3>By model</h3>
      {events?.length === 0 && <p className="hint">No requests yet.</p>}
      <ul className="usage-rows">
        {rows.map((r) => (
          <li key={r.key}>
            <div>
              <div className="usage-name">{r.use === "chat" || r.use === "outline" ? modelLabel(r.model) : r.use === "transcribe" ? r.model : realtimeLabel(r.model)}</div>
              <div className="usage-sub">
                {USE_LABEL[r.use]} · {providerLabel(r.provider)} · {r.requests} request{r.requests === 1 ? "" : "s"} · {amountOf(r)}
              </div>
            </div>
            <div className="usage-cost">{cost(r.costUsd, r.unpriced)}</div>
          </li>
        ))}
      </ul>
      {days.length > 0 && <h3>By day</h3>}
      <ul className="usage-rows">
        {days.map((d) => (
          <li key={d.key}>
            <div>
              <div className="usage-name">{d.label}</div>
              <div className="usage-sub">
                {d.requests} request{d.requests === 1 ? "" : "s"}
              </div>
            </div>
            <div className="usage-cost">{cost(d.costUsd, d.unpriced)}</div>
          </li>
        ))}
      </ul>
      <button
        className={`btn small${armed ? " danger" : ""}`}
        onClick={() => {
          if (!armed) {
            setArmed(true);
            setTimeout(() => setArmed(false), 4000);
            return;
          }
          setArmed(false);
          void resetUsage().then(load);
        }}
      >
        {armed ? "Press again to reset" : "Reset usage"}
      </button>
    </>
  );
}
