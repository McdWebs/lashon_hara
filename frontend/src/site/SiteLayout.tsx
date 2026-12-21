import { Drawer } from "@mui/material";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { t, Link, NavLink, setSiteLang, siteLang } from "./i18n";
import { AccessibilityWidget } from "../components/AccessibilityWidget";
import { SkipLink } from "../components/SkipLink";
import { ContactContext, ContactPanel, DonatePanel, useContact } from "./contact";
import { langFromPath, stripLocale, withLocale } from "../i18n/locale";
import { LocaleContext, buildLocale } from "../i18n/useLocale";
import { useCart } from "../lib/cart";
import { useSiteConfig } from "../lib/siteConfig";
import { SITE } from "../lib/site";
import { CookieBanner } from "./CookieBanner";
import { Icon } from "./ui";
import "./site.css";

const DOORS = [
  { to: "/who-we-are", label: "אודות" },
  { to: "/activity", label: "הפעילות שלנו" },
  { to: "/shop", label: "הקולקציה" },
  { to: "/join", label: "הצטרפו" },
] as const;

/** The collection door also owns the product, cart and checkout pages. */
function doorIsCurrent(pathname: string, to: string) {
  const inner = stripLocale(pathname);
  if (to === "/shop") return /^\/(shop|cart|checkout|order-confirmation)/.test(inner);
  return inner === to || inner.startsWith(`${to}/`);
}

function Logo() {
  return (
    <Link className="logo" to="/" aria-label={t("לשון הרע, לא מדבר אליי! — לעמוד הבית")}>
      {siteLang() === "en"
        ? <img src="/images/site/logo-en.svg" alt="" width="1635" height="134" />
        : <img src="/images/site/logo.svg" alt="" width="1347" height="180" />}
    </Link>
  );
}

/** The same page in the other language. */
function LangSwitch({ className, short, onClick }: { className?: string; short?: boolean; onClick?: () => void }) {
  const { pathname, search, hash } = useLocation();
  const { config } = useSiteConfig();
  // The language switch is part of the English feature flag. It stays on a page that is already in English, so nobody is stranded.
  if (!config.flags.english && siteLang() !== "en") return null;
  const other = siteLang() === "en" ? "he" : "en";
  const label = other === "en" ? (short ? "EN" : "English") : (short ? "HE" : "עברית");
  return <RouterLink className={className} to={`${withLocale(pathname, other)}${search}${hash}`} lang={other} onClick={onClick}>{label}</RouterLink>;
}

function Nav() {
  const { pathname } = useLocation();
  const { openDonate } = useContact();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  // The menu grows out of the button that was pressed, and shrinks back into it.
  const [origin, setOrigin] = useState({ x: 0, y: 0, r: 0 });
  const menuBtn = useRef<HTMLButtonElement>(null);
  function openMenu() {
    const b = menuBtn.current?.getBoundingClientRect();
    const x = b ? b.left + b.width / 2 : window.innerWidth / 2;
    const y = b ? b.top + b.height / 2 : 32;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    setOrigin({ x, y, r: Math.ceil(reach) + 12 });
    setMenuClosing(false);
    setMenuOpen(true);
  }
  function closeMenu() {
    if (menuClosing) return;
    setMenuClosing(true);
    window.setTimeout(() => { setMenuOpen(false); setMenuClosing(false); }, 380);
  }
  const count = useCart((s) => s.items.reduce((sum, item) => sum + item.quantity, 0) + s.pendingAdds);
  const badge = useRef<HTMLSpanElement>(null);
  const lastCount = useRef(count);

  useEffect(() => {
    if (count > lastCount.current) {
      badge.current?.classList.remove("pop");
      void badge.current?.offsetWidth;
      badge.current?.classList.add("pop");
    }
    lastCount.current = count;
  }, [count]);

  return (
    <header className="nav">
      <div className="wrap nav-in">
        <Logo />
        <nav className="nls" aria-label={t("ניווט ראשי")}>
          {DOORS.map((door) => {
            const current = doorIsCurrent(pathname, door.to);
            return (
              <NavLink key={door.to} to={door.to} className={`nl${current ? " cur" : ""}`} aria-current={current ? "page" : undefined}>
                <span>{t(door.label)}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="nact">
          <LangSwitch className="lang" short />
          <button type="button" className="ndon" onClick={openDonate}>{t("לתרומה")}</button>
          <Link className="ncart" to="/cart" aria-label={t("סל הקניות, {n} פריטים", { n: count })}>
            <Icon.bag />
            <span className="nbadge" ref={badge}>{count}</span>
          </Link>
          <button className="nmenu" ref={menuBtn} onClick={openMenu} aria-label={t("תפריט")} aria-expanded={menuOpen}><Icon.menu /></button>
        </div>
      </div>
      <Drawer
        anchor="top"
        open={menuOpen}
        onClose={closeMenu}
        disablePortal
        transitionDuration={0}
        slotProps={{
          backdrop: { invisible: true },
          paper: {
            className: `menu-paper${menuClosing ? " closing" : ""}`,
            role: "dialog",
            "aria-label": t("תפריט"),
            style: { "--mx": `${origin.x}px`, "--my": `${origin.y}px`, "--mr": `${origin.r}px` } as React.CSSProperties,
          },
        }}
      >
        <div className="menu-top">
          <Logo />
          <button className="iconbtn menu-x" onClick={closeMenu} aria-label={t("סגירת תפריט")}><Icon.close /></button>
        </div>
        <nav className="mis" aria-label={t("ניווט ראשי")}>
          {DOORS.map((door, i) => (
            <Link key={door.to} to={door.to} className={`mi${doorIsCurrent(pathname, door.to) ? " cur" : ""}`} style={{ "--i": i } as React.CSSProperties} onClick={closeMenu}>
              <span>{t(door.label)}</span>
              <Icon.arrow />
            </Link>
          ))}
        </nav>
        <div className="menu-foot">
          <LangSwitch onClick={closeMenu} />
        </div>
      </Drawer>
    </header>
  );
}

function Footer() {
  const { openContact, openDonate } = useContact();
  return (
    <footer className="foot" id="foot">
      <div className="wrap foot-in">
        <div className="foot-a">
          <Logo />
          <p className="foot-say">{t("מה שאנחנו לובשים הופך לחלק ממה שאנחנו אומרים.")}</p>
        </div>
        <div className="foot-b">
          <button type="button" className="btn btn-red" onClick={openDonate}><span>{t("לתרומה")}</span><Icon.arrow /></button>
          <div className="foot-icons">
            <button type="button" className="iconbtn dark" onClick={openContact} aria-label={t("צרו קשר")}><Icon.mail /></button>
            <a className="iconbtn dark soc-ig" href={SITE.instagram} aria-label="Instagram"><Icon.ig /></a>
            <a className="iconbtn dark soc-fb" href={SITE.facebook} aria-label="Facebook"><Icon.fb /></a>
          </div>
        </div>
      </div>
      <div className="wrap foot-legal">
        <nav aria-label={t("מידע משפטי")}>
          <Link to="/terms">{t("תקנון ומדיניות פרטיות")}</Link>
          <Link to="/accessibility">{t("הצהרת נגישות")}</Link>
        </nav>
        <span>{t("© לשון הרע לא מדבר אליי")}</span>
      </div>
      <p className="wrap foot-credit">
        {t("האתר נבנה על ידי")} <a href="https://www.mcd-webs.com/" target="_blank" rel="noopener noreferrer">Mcd Webs</a>
      </p>
    </footer>
  );
}

/** Rises each `.rv` block into view as it reaches the screen, including blocks that arrive after data loads. */
function useReveal(root: React.RefObject<HTMLDivElement | null>, instantUntil: React.RefObject<number>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -30px 0px" },
    );
    // Coming back to a page (back or swipe) shows everything at once, instead of replaying the rise-in for the blocks below the fold.
    const watch = () => el.querySelectorAll(".rv:not(.in)").forEach((node) => (Date.now() < instantUntil.current ? node.classList.add("in") : io.observe(node)));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [root, instantUntil]);
}

/** Where each history entry was scrolled to, so going back lands exactly where the visitor left. */
const scrollByKey = new Map<string, number>();

/** Scrolls to `y` once the page is tall enough (data and images may still be arriving), giving up after a moment. */
function restoreScroll(y: number) {
  const start = performance.now();
  const step = () => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    const done = room >= y - 2 || performance.now() - start > 1500;
    window.scrollTo({ top: done ? y : Math.min(y, room), behavior: "instant" } as ScrollToOptions);
    if (!done) requestAnimationFrame(step);
  };
  step();
}

export function SiteLayout() {
  const { pathname, hash, search, key } = useLocation();
  const navType = useNavigationType();
  const navigate = useNavigate();
  const lang = langFromPath(pathname);
  setSiteLang(lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const locale = useMemo(() => buildLocale(lang), [lang]);
  const hydrateCart = useCart((s) => s.hydrate);
  const root = useRef<HTMLDivElement>(null);
  const prevPath = useRef(pathname);
  const instantUntil = useRef(0);
  const lastKey = useRef<string | null>(null);
  const [, settle] = useState(0);
  if (lastKey.current !== key) {
    if (lastKey.current !== null && navType === "POP") instantUntil.current = Date.now() + 1500;
    lastKey.current = key;
  }
  const instant = Date.now() < instantUntil.current;
  useEffect(() => {
    if (!instant) return;
    const id = window.setTimeout(() => settle((n) => n + 1), 1600);
    return () => window.clearTimeout(id);
  }, [instant, key]);
  useReveal(root, instantUntil);

  // The browser's own restore runs before our page has its content, so we remember and restore the position ourselves.
  const keyNow = useRef(key);
  keyNow.current = key;
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    const onScroll = () => scrollByKey.set(keyNow.current, window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if ("scrollRestoration" in window.history) window.history.scrollRestoration = "auto";
    };
  }, []);

  // The contact and donation panels open over whatever page the visitor is on.
  const [contactOpen, setContactOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);
  const contact = useMemo(() => ({ openContact: () => setContactOpen(true), openDonate: () => setDonateOpen(true) }), []);

  // Older links (/contact, ?panel=contact) open the same panel.
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("panel") !== "contact") return;
    setContactOpen(true);
    params.delete("panel");
    const rest = params.toString();
    navigate({ pathname, search: rest ? `?${rest}` : "", hash }, { replace: true, preventScrollReset: true });
  }, [search, pathname, hash, navigate]);

  // The bag count can wait until the page has painted; the cart and checkout pages need it straight away.
  useEffect(() => {
    if (/^\/(en\/)?(cart|checkout|order-)/.test(window.location.pathname)) {
      hydrateCart();
      return;
    }
    const id = window.setTimeout(hydrateCart, 800);
    return () => window.clearTimeout(id);
  }, [hydrateCart]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    const before = document.body.style.background;
    document.body.style.background = "#FFFFFF";
    return () => {
      document.body.style.background = before;
    };
  }, [lang, dir]);

  useLayoutEffect(() => {
    // Switching worlds keeps the visitor where they are; going back returns to where they were; every other page starts at the top.
    const sameHub = stripLocale(pathname).startsWith("/activity") && stripLocale(prevPath.current).startsWith("/activity");
    if (pathname !== prevPath.current && !sameHub && !hash) {
      const saved = navType === "POP" ? scrollByKey.get(key) : undefined;
      if (saved !== undefined) restoreScroll(saved);
      else window.scrollTo(0, 0);
    }
    prevPath.current = pathname;
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) setTimeout(() => target.scrollIntoView({ behavior: "smooth" }), 60);
    }
  }, [pathname, hash, key, navType]);

  return (
    <LocaleContext.Provider value={locale}>
      <ContactContext.Provider value={contact}>
      <SkipLink />
      <div className={`lh lh-js a11y-zoom-scope${instant ? " no-rv" : ""}`} dir={dir} key={lang} ref={root}>
        <Nav />
        <main id="main-content">
          <Outlet />
        </main>
        <Footer />
        <CookieBanner />
        <ContactPanel open={contactOpen} onClose={() => setContactOpen(false)} />
        <DonatePanel open={donateOpen} onClose={() => setDonateOpen(false)} />
      </div>
      <AccessibilityWidget />
      </ContactContext.Provider>
    </LocaleContext.Provider>
  );
}
