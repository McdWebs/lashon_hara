import { t } from "./i18n";
import { useSchoolDelivery } from "../lib/schoolOrder";
import { moneyLabel } from "./ui";

/** Pickup point or courier. The bracelets are free, so this is all a school pays. */
export function SchoolDeliveryField({ id, value, error, onChange }: { id?: string; value: string; error?: string; onChange: (id: string) => void }) {
  const { data, isError, refetch } = useSchoolDelivery();
  return (
    <div className={`fld sdel${error ? " bad" : ""}`} id={id} tabIndex={-1} role="radiogroup" aria-label={t("אופן משלוח")}>
      <span className="flabel">{t("אופן משלוח")}{" "}<span className="req" aria-hidden="true">*</span></span>
      {!data && !isError ? <p className="fnote" role="status">{t("בודקים אפשרויות משלוח…")}</p> : null}
      {isError ? <button type="button" className="btn btn-line" onClick={() => void refetch()}><span>{t("לא הצלחנו לטעון את אפשרויות המשלוח. נסו שוב.")}</span></button> : null}
      <div className="rates">
        {data?.map((d) => (
          <label className="rate" key={d.id}>
            <input type="radio" name="school-delivery" checked={value === d.id} onChange={() => onChange(d.id)} />
            <span className="rd" aria-hidden="true" />
            <span dir="auto">{t(d.title)}</span>
            <b>{moneyLabel(Math.round(Number(d.price) * 100))}</b>
          </label>
        ))}
      </div>
      <span className="fnote">{t("הצמידים חינם. בשלב הבא משלמים בכרטיס אשראי על המשלוח בלבד.")}</span>
      <span className="err" role="alert">{error}</span>
    </div>
  );
}
