import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { adminConfig, type StoredConfig } from "../../lib/adminConfig";
import { adminApi, adminToken } from "../../lib/media";
import { CalendarSection } from "../admin/CalendarSection";
import { CounterSection } from "../admin/CounterSection";
import { ImagesSection } from "../admin/ImagesSection";
import { FlagsSection } from "../admin/FlagsSection";
import { LecturesSection } from "../admin/LecturesSection";
import { NewCollectionSection } from "../admin/NewCollectionSection";
import { MediaSection } from "../admin/MediaSection";
import { CategoriesSection } from "../admin/CategoriesSection";
import { ProductsSection } from "../admin/ProductsSection";
import { SchoolRequestsSection } from "../admin/SchoolRequestsSection";
import { ShopSection } from "../admin/ShopSection";
import { StatsSection } from "../admin/StatsSection";
import { StoriesSection } from "../admin/StoriesSection";
import { AdminContext, Brand, ERRORS, I, NAV, errorText, type AdminTools } from "../admin/ui";
import "../admin.css";

type SectionKey = "stats" | "schoolRequests" | "media" | "stories" | "lectures" | "calendar" | "products" | "categories" | "shop" | "newCollection" | "images" | "counter" | "flags";
type Section = { key: SectionKey; label: string; text: string; page: string; icon: () => ReactNode };
type Group = { key: string; label: string; icon: () => ReactNode; sections: Section[] };

/** The five tabs of the admin, in reading order, and what each one holds. */
const GROUPS: Group[] = [
  { key: "stats", label: "מספרים", icon: NAV.chart, sections: [
    { key: "stats", label: "סטטיסטיקות", text: "", page: "/", icon: NAV.chart },
  ] },
  { key: "store", label: "חנות", icon: NAV.bag, sections: [
    { key: "products", label: "מוצרים", text: "מחירים, תמונות, מלאי וסדר", page: "/shop", icon: NAV.tag },
    { key: "categories", label: "קטגוריות", text: "איך המוצרים מחולקים", page: "/shop", icon: NAV.folder },
    { key: "shop", label: "עמוד החנות", text: "לשוניות, מיון וטווחי מחיר", page: "/shop", icon: NAV.sliders },
    { key: "newCollection", label: "הקולקציה החדשה", text: "מה שמוצג בעמוד הבית", page: "/", icon: NAV.spark },
  ] },
  { key: "schools", label: "בתי ספר", icon: NAV.school, sections: [
    { key: "schoolRequests", label: "בקשות מבתי ספר", text: "", page: "/join?panel=school", icon: NAV.school },
  ] },
  { key: "talks", label: "הרצאות", icon: NAV.mic, sections: [
    { key: "lectures", label: "ההרצאות", text: "מי מרצה ועל מה", page: "/activity", icon: NAV.mic },
    { key: "calendar", label: "יומן ותאריכים", text: "מתי אפשר להזמין", page: "/activity", icon: NAV.calendar },
  ] },
  { key: "site", label: "האתר", icon: NAV.globe, sections: [
    { key: "images", label: "תמונות", text: "התמונות בעמודי האתר", page: "/", icon: NAV.photo },
    { key: "media", label: "שגרירים", text: "תמונות וסרטונים של השגרירים", page: "/activity/ambassadors", icon: NAV.people },
    { key: "stories", label: "סיפורים", text: "מה ששלחו, ומה מוצג", page: "/activity/stories", icon: NAV.quote },
    { key: "counter", label: "מונה צמידים", text: "כמה צמידים חולקו", page: "/activity", icon: NAV.hash },
    { key: "flags", label: "חסמים", text: "מה פתוח באתר ומה סגור", page: "/", icon: NAV.lock },
  ] },
];

/** Where we are: a tab, and inside it a section (none = the tab's own list of rows). */
type Place = { group: Group; section: Section | null };

function placeFrom(hash: string): Place {
  for (const group of GROUPS) {
    if (hash === `#tab-${group.key}`) return { group, section: group.sections.length === 1 ? group.sections[0] : null };
    const section = group.sections.find((s) => hash === `#${s.key}`);
    if (section) return { group, section };
  }
  return { group: GROUPS[0], section: GROUPS[0].sections[0] };
}

const hashOf = (place: Place) => (place.section ? `#${place.section.key}` : `#tab-${place.group.key}`);

type Toast = { id: number; text: string; bad?: boolean };

/* ---- sign in ---- */
function Login({ onDone, notice }: { onDone: () => void; notice?: string }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice ?? "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      adminToken.set((await adminApi.login(password)).token);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-login-wrap">
      <form className="adm-card adm-login" onSubmit={submit}>
        <Brand />
        <div className="adm-login-t">
          <h1>ניהול האתר</h1>
          <p>כניסה לצוות. כאן מעדכנים תמונות, הרצאות, יומן וחנות.</p>
        </div>
        <div className="adm-field">
          <label htmlFor="adm-pass">סיסמה</label>
          <span className="adm-pass">
            <input id="adm-pass" type={show ? "text" : "password"} autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="adm-eye" onClick={() => setShow((v) => !v)} aria-label={show ? "הסתרת הסיסמה" : "הצגת הסיסמה"} aria-pressed={show}>{I.eye()}</button>
          </span>
        </div>
        {error ? <p className="adm-err" role="alert">{error}</p> : null}
        <button className="adm-btn primary big" type="submit" disabled={busy || !password}>{busy ? "נכנסים…" : "כניסה"}</button>
      </form>
    </div>
  );
}

/* ---- the manager ---- */

/** The bottom tab bar. The highlight travels to the chosen tab, leading edge first. Holding a tab peeks at what is inside it. */
function TabBar({ active, onTab, onSection }: { active: Group; onTab: (group: Group) => void; onSection: (section: Section) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; right: number; dir: "l" | "r" | "" }>({ left: 0, right: 0, dir: "" });
  const [peek, setPeek] = useState<Group | null>(null);
  const hold = useRef(0);
  const held = useRef(false);

  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => {
      const tab = el.querySelector<HTMLElement>(`[data-tab="${active.key}"]`);
      if (!tab || !el.clientWidth) return;
      const left = tab.offsetLeft;
      const right = el.clientWidth - left - tab.offsetWidth;
      setPill((was) => ({ left, right, dir: !was.right && !was.left ? "" : left < was.left ? "l" : left > was.left ? "r" : was.dir }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [active]);

  useEffect(() => {
    if (!peek) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.(".adm-peek")) setPeek(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [peek]);

  const cancel = () => window.clearTimeout(hold.current);
  useEffect(() => cancel, []);

  return (
    <nav className="adm-tabbar" aria-label="חלקי הניהול">
      {peek ? (
        <div className="adm-peek">
          {peek.sections.map((s) => (
            <button key={s.key} type="button" onClick={() => { setPeek(null); onSection(s); }}>{s.icon()}<span>{s.label}</span></button>
          ))}
        </div>
      ) : null}
      <div className="adm-tabbar-in" ref={bar}>
        <i className={`adm-pillnav${pill.dir ? ` ${pill.dir}` : ""}`} style={{ left: pill.left, right: pill.right }} aria-hidden="true" />
        {GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            data-tab={g.key}
            className={`adm-tabbtn${g === active ? " on" : ""}`}
            aria-current={g === active ? "page" : undefined}
            onPointerDown={() => {
              held.current = false;
              cancel();
              if (g.sections.length > 1) hold.current = window.setTimeout(() => { held.current = true; setPeek(g); }, 450);
            }}
            onPointerUp={cancel}
            onPointerLeave={cancel}
            onPointerCancel={cancel}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (held.current) { held.current = false; return; }
              setPeek(null);
              onTab(g);
            }}
          >
            {g.icon()}
            <span>{g.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

function Manager({ onLogout }: { onLogout: (notice?: string) => void }) {
  const [place, setPlace] = useState<Place>(() => placeFrom(window.location.hash));
  /** The side the new screen arrives from. Right-to-left: further on is on the left. */
  const [from, setFrom] = useState<"" | "left" | "right">("");
  const current = useRef(place);
  const [stored, setStored] = useState<StoredConfig | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const toast = useCallback((text: string, bad = false) => {
    const id = (counter.current += 1);
    setToasts((list) => [...list, { id, text, bad }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), bad ? 5000 : 2600);
  }, []);

  const fail = useCallback(
    (err: unknown) => {
      if (!adminToken.get() || (err instanceof Error && err.message === "unauthorized")) {
        adminToken.set(null);
        onLogout(ERRORS.unauthorized);
      } else toast(errorText(err), true);
    },
    [onLogout, toast],
  );

  const reload = useCallback(async () => {
    try {
      setStored(await adminConfig.get());
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const tools = useMemo<AdminTools>(() => ({ toast, fail }), [toast, fail]);

  const show = useCallback((next: Place) => {
    const was = current.current;
    if (hashOf(was) === hashOf(next)) return;
    const a = GROUPS.indexOf(was.group);
    const b = GROUPS.indexOf(next.group);
    setFrom(a !== b ? (b > a ? "left" : "right") : next.section && !was.section ? "left" : !next.section ? "right" : "left");
    current.current = next;
    setPlace(next);
    window.scrollTo({ top: 0, behavior: "instant" } as ScrollToOptions);
  }, []);

  useEffect(() => {
    const sync = () => show(placeFrom(window.location.hash));
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [show]);

  function go(next: Place) {
    if (hashOf(next) === hashOf(current.current)) return;
    window.history.pushState({ adm: true }, "", hashOf(next));
    show(next);
  }
  const openSection = (section: Section) => go({ section, group: GROUPS.find((g) => g.sections.includes(section))! });
  const openTab = (group: Group) => go({ group, section: group.sections.length === 1 ? group.sections[0] : null });
  const logout = () => { adminToken.set(null); onLogout(); };

  const { group, section } = place;
  const key = section?.key ?? null;
  const inside = section !== null && group.sections.length > 1;
  const page = section?.page ?? group.sections[0].page;
  const loading = <p className="adm-loading">טוענים…</p>;

  return (
    <AdminContext.Provider value={tools}>
      <div className="adm-app">
        <aside className="adm-rail">
          <Brand />
          <nav aria-label="חלקי הניהול">
            {GROUPS.map((g) => (
              <div key={g.key} className="adm-rail-g">
                {g.sections.length > 1 ? <h2>{g.label}</h2> : null}
                {g.sections.map((s) => (
                  <button key={s.key} type="button" className={`adm-rail-i${key === s.key ? " on" : ""}`} aria-current={key === s.key ? "page" : undefined} onClick={() => openSection(s)}>
                    {s.icon()}<span>{g.sections.length > 1 ? s.label : g.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="adm-rail-f">
            <a className="adm-rail-i" href={page} target="_blank" rel="noreferrer">{I.ext()}<span>לצפייה באתר</span></a>
            <button type="button" className="adm-rail-i" onClick={logout}>{NAV.exit()}<span>יציאה</span></button>
          </div>
        </aside>

        <header className="adm-top-bar">
          {inside ? (
            <button type="button" className="adm-back" onClick={() => openTab(group)}>{I.right()}<span>{group.label}</span></button>
          ) : (
            <span className="adm-mark"><Brand /></span>
          )}
          <a className="adm-round" href={page} target="_blank" rel="noreferrer" aria-label="לצפייה באתר">{I.ext()}</a>
        </header>

        <main className="adm-main">
          <div key={hashOf(place)} className={`adm-screen${from ? ` from-${from}` : ""}`}>
            {!section ? (
              <div className="adm-hub">
                <h1>{group.label}</h1>
                <ul>
                  {group.sections.map((s) => (
                    <li key={s.key}>
                      <button type="button" onClick={() => openSection(s)}>
                        <span className="adm-hub-i">{s.icon()}</span>
                        <span className="adm-hub-t"><b>{s.label}</b><small>{s.text}</small></span>
                        <span className="adm-hub-go">{I.left()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {group.key === "site" ? <button type="button" className="adm-out" onClick={logout}>{NAV.exit()}<span>יציאה מהניהול</span></button> : null}
              </div>
            ) : null}
            {key === "stats" ? <StatsSection /> : null}
            {key === "media" ? <MediaSection /> : null}
            {key === "lectures" ? (stored ? <LecturesSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "calendar" ? (stored ? <CalendarSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "products" ? (stored ? <ProductsSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "categories" ? (stored ? <CategoriesSection stored={stored} /> : loading) : null}
            {key === "shop" ? (stored ? <ShopSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "counter" ? (stored ? <CounterSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "newCollection" ? (stored ? <NewCollectionSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "images" ? (stored ? <ImagesSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
            {key === "schoolRequests" ? <SchoolRequestsSection /> : null}
            {key === "stories" ? <StoriesSection /> : null}
            {key === "flags" ? (stored ? <FlagsSection stored={stored} onSaved={() => void reload()} /> : loading) : null}
          </div>
        </main>

        <TabBar active={group} onTab={openTab} onSection={openSection} />

        <div className="adm-toasts" aria-live="polite">
          {toasts.map((t) => (
            <span key={t.id} className={`adm-toast${t.bad ? " bad" : ""}`}>{t.bad ? null : I.check()}{t.text}</span>
          ))}
        </div>
      </div>
    </AdminContext.Provider>
  );
}

export function AdminPage() {
  const [authed, setAuthed] = useState(() => Boolean(adminToken.get()));
  const [notice, setNotice] = useState("");

  // Not for search engines, and its own tab title.
  useEffect(() => {
    const before = document.title;
    document.title = "ניהול האתר · לשון הרע לא מדבר אליי";
    document.documentElement.lang = "he";
    document.documentElement.dir = "rtl";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    // Where the last tap was, so a sheet or dialog can grow out of it.
    const tap = (e: PointerEvent) => {
      document.documentElement.style.setProperty("--adm-tap-x", `${e.clientX}px`);
      document.documentElement.style.setProperty("--adm-tap-y", `${e.clientY}px`);
    };
    document.addEventListener("pointerdown", tap, true);
    return () => {
      document.removeEventListener("pointerdown", tap, true);
      meta.remove();
      document.title = before;
    };
  }, []);

  return (
    <div className="adm-root" dir="rtl" lang="he">
      {authed ? (
        <Manager onLogout={(message) => { setNotice(message ?? ""); setAuthed(false); }} />
      ) : (
        <Login onDone={() => { setNotice(""); setAuthed(true); }} notice={notice} />
      )}
    </div>
  );
}
