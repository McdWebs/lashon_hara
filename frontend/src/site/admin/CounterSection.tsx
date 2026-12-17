import { useState } from "react";
import { adminConfig, type StoredConfig } from "../../lib/adminConfig";
import { DEFAULT_COUNTER } from "../../lib/siteConfig";
import { ConfirmDialog, SaveBar, SectionHead, Switch, errorText, useAdmin } from "./ui";

export function CounterSection({ stored, onSaved }: { stored: StoredConfig | null; onSaved: () => void }) {
  const { toast, fail } = useAdmin();
  const custom = Boolean(stored?.counter);
  const saved = stored?.counter ? stored.counter.value : DEFAULT_COUNTER;
  const [sample, setSample] = useState(saved === null);
  const [text, setText] = useState(saved === null ? "" : String(saved));
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");

  const value = sample ? null : /^\d{1,10}$/.test(text.replace(/[,\s]/g, "")) ? Number(text.replace(/[,\s]/g, "")) : undefined;
  const dirty = value !== saved;

  async function save() {
    if (value === undefined) {
      setError("יש להזין מספר שלם.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await adminConfig.save("counter", { value });
      toast("המספר נשמר");
      onSaved();
    } catch (err) {
      fail(err);
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setResetting(false);
    try {
      await adminConfig.reset("counter");
      setSample(false);
      setText(String(DEFAULT_COUNTER));
      toast("חזרנו למספר המקורי");
      onSaved();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <div className="adm-section">
      <SectionHead title="מונה הצמידים" text="זה המספר בראש עמוד הפעילות. נוגעים בו כדי לשנות." onReset={custom ? () => setResetting(true) : undefined} resetText="חזרה למספר המקורי" />

      <section className={`adm-odo${sample ? " sample" : ""}`}>
        <input
          dir="ltr"
          inputMode="numeric"
          aria-label="כמה צמידים חולקו"
          value={sample ? "000,000" : /^\d+$/.test(text) && text.length <= 10 ? Number(text).toLocaleString("en-US") : text}
          disabled={sample}
          onChange={(e) => { setText(e.target.value.replace(/[,\s]/g, "")); setError(""); }}
        />
        <span>צמידים חולקו</span>
        {!sample ? (
          <div className="adm-odo-b">
            {[100, 1000, 10000].map((n) => (
              <button key={n} type="button" onClick={() => { setText(String((value || 0) + n)); setError(""); }} dir="ltr">+{n.toLocaleString("en-US")}</button>
            ))}
          </div>
        ) : null}
      </section>
      <section className="adm-sec">
        <Switch on={sample} onChange={setSample} label="עדיין אין מספר סופי, להציג 000,000" />
        {error ? <p className="adm-err" role="alert">{error}</p> : null}
      </section>

      <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => { setSample(saved === null); setText(saved === null ? "" : String(saved)); setError(""); }} />
      {resetting ? <ConfirmDialog title="לחזור למספר המקורי?" text="המספר שהזנתם יוחלף במספר שהיה באתר מההתחלה." confirmLabel="חזרה" onConfirm={() => void reset()} onCancel={() => setResetting(false)} /> : null}
    </div>
  );
}
