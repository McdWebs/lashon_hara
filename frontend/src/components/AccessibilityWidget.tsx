import AccessibleIcon from "@mui/icons-material/Accessible";
import CloseIcon from "@mui/icons-material/Close";
import ContrastIcon from "@mui/icons-material/Contrast";
import FormatLineSpacingIcon from "@mui/icons-material/FormatLineSpacing";
import LinkIcon from "@mui/icons-material/Link";
import MotionPhotosOffIcon from "@mui/icons-material/MotionPhotosOff";
import MouseIcon from "@mui/icons-material/Mouse";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import TextFieldsIcon from "@mui/icons-material/TextFields";
import FilterBAndWIcon from "@mui/icons-material/FilterBAndW";
import { IconButton, Popover } from "@mui/material";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../i18n/useLocale";

const STORAGE_KEY = "lh-a11y-prefs";
const ZOOM_STEPS = [1, 1.125, 1.25, 1.375, 1.5];

type Prefs = {
  zoomIndex: number;
  contrast: boolean;
  underlineLinks: boolean;
  reduceMotion: boolean;
  readableFont: boolean;
  spacing: boolean;
  grayscale: boolean;
  cursor: boolean;
};

const defaultPrefs: Prefs = { zoomIndex: 0, contrast: false, underlineLinks: false, reduceMotion: false, readableFont: false, spacing: false, grayscale: false, cursor: false };

function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPrefs;
    return { ...defaultPrefs, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    return defaultPrefs;
  }
}

function applyPrefs(prefs: Prefs) {
  const root = document.documentElement;
  root.style.setProperty("--a11y-zoom", String(ZOOM_STEPS[prefs.zoomIndex] ?? 1));
  root.classList.toggle("a11y-contrast", prefs.contrast);
  root.classList.toggle("a11y-underline-links", prefs.underlineLinks);
  root.classList.toggle("a11y-reduce-motion", prefs.reduceMotion);
  root.classList.toggle("a11y-readable", prefs.readableFont);
  root.classList.toggle("a11y-spacing", prefs.spacing);
  root.classList.toggle("a11y-gray", prefs.grayscale);
  root.classList.toggle("a11y-cursor", prefs.cursor);
}

/** One switch in the panel: a tile that goes black when on. */
function Tile({ on, onClick, icon, order = 0, children }: { on: boolean; onClick: () => void; icon: ReactNode; order?: number; children: ReactNode }) {
  return (
    <button type="button" className={`a11y-tile${on ? " on" : ""}`} style={{ "--n": order } as React.CSSProperties} aria-pressed={on} onClick={onClick}>
      <span className="a11y-ic" aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </button>
  );
}

export function AccessibilityWidget() {
  const { t, loc } = useLocale();
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const initial = readPrefs();
    setPrefs(initial);
    applyPrefs(initial);
  }, []);

  function update(next: Partial<Prefs>) {
    setPrefs((prev) => {
      const merged = { ...prev, ...next };
      applyPrefs(merged);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {
        /* ignore */
      }
      return merged;
    });
  }

  function reset() {
    update(defaultPrefs);
  }

  const open = Boolean(anchorEl);

  // The panel grows out of the button and shrinks back into it, like the mobile menu.
  const [go, setGo] = useState(false);
  const [closing, setClosing] = useState(false);
  function openPanel() {
    setClosing(false);
    setGo(false);
    setAnchorEl(buttonRef.current);
  }
  function closePanel() {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setAnchorEl(null);
      setClosing(false);
      setGo(false);
    }, prefs.reduceMotion ? 0 : 380);
  }
  useEffect(() => {
    if (!open) return;
    let second = 0;
    // Wait for the popover to place the panel, then start the circle at the button's centre.
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const panel = document.querySelector<HTMLElement>(".a11y-paper");
        const btn = buttonRef.current;
        if (!panel || !btn) return;
        const pr = panel.getBoundingClientRect();
        const br = btn.getBoundingClientRect();
        const x = br.left + br.width / 2 - pr.left;
        const y = br.top + br.height / 2 - pr.top;
        const reach = Math.hypot(Math.max(x, pr.width - x), Math.max(y, pr.height - y));
        panel.style.setProperty("--mx", `${x}px`);
        panel.style.setProperty("--my", `${y}px`);
        panel.style.setProperty("--mr", `${Math.ceil(reach) + 8}px`);
        setGo(true);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [open]);

  // On phones the button sits low, and lifts only when the page end (the footer's bottom bar) is in view.
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const left = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
        setAtEnd(left < 90);
      });
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  return (
    <>
      <style>{`
        .a11y-zoom-scope { zoom: var(--a11y-zoom, 1); }
        html.a11y-underline-links a { text-decoration: underline !important; text-underline-offset: 3px; }
        html.a11y-reduce-motion, html.a11y-reduce-motion * { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        html.a11y-contrast { filter: invert(1) hue-rotate(180deg); }
        html.a11y-contrast img, html.a11y-contrast video, html.a11y-contrast picture { filter: invert(1) hue-rotate(180deg); }
        html.a11y-gray { filter: grayscale(1); }
        html.a11y-contrast.a11y-gray { filter: invert(1) hue-rotate(180deg) grayscale(1); }
        html.a11y-readable .lh, html.a11y-readable .lh * { font-family: Arial, Helvetica, sans-serif !important; }
        html.a11y-readable .lh .disp { line-height: 1.05 !important; }
        html.a11y-spacing .lh * { letter-spacing: .05em !important; word-spacing: .16em !important; }
        html.a11y-spacing .lh p, html.a11y-spacing .lh li { line-height: 1.9 !important; }
        html.a11y-cursor, html.a11y-cursor * { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36' viewBox='0 0 24 24'%3E%3Cpath d='M5 3l14 8-6 1.8L16 20l-3 1.2-3-7.2-5 4.4z' fill='%230D0D0D' stroke='%23fff' stroke-width='1.5' stroke-linejoin='round'/%3E%3C/svg%3E") 6 3, auto !important; }
      `}</style>
      <IconButton
        ref={buttonRef}
        onClick={openPanel}
        aria-label={t("a11yMenuLabel")}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="a11y-fab"
        sx={{
          position: "fixed",
          // Above the cookie banner while it is showing (the banner sets --cookie-h); on a phone also above the footer's bottom bar at the page end.
          insetBlockEnd: {
            xs: atEnd ? "max(84px, calc(24px + var(--cookie-h, 0px)))" : "calc(24px + var(--cookie-h, 0px))",
            sm: "calc(16px + var(--cookie-h, 0px))",
            md: 16,
          },
          transition: "inset-block-end .3s ease, background .3s ease, transform .3s ease",
          insetInlineEnd: 16,
          zIndex: 1300,
          bgcolor: "#0D0D0D",
          color: "#fff",
          width: 52,
          height: 52,
          border: "2px solid #fff",
          boxShadow: "0 6px 20px rgba(0,0,0,.3)",
          "&:hover": { bgcolor: "#E21F26", transform: "translateY(-2px)" },
        }}
      >
        <AccessibleIcon />
      </IconButton>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={closePanel}
        transitionDuration={0}
        anchorOrigin={{ vertical: "top", horizontal: "left" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
        disableScrollLock
        slotProps={{ paper: { className: `a11y-paper${go ? " go" : ""}${closing ? " closing" : ""}`, role: "dialog", "aria-label": t("a11yTitle") } }}
      >
        <div className="a11y-head">
          <h2 className="a11y-h">{t("a11yTitle")}</h2>
          <button type="button" className="a11y-x" onClick={closePanel} aria-label={t("a11yClose")}>
            <CloseIcon fontSize="small" />
          </button>
        </div>

        <div className="a11y-body">
          <p className="a11y-sec">{t("a11yTextSection")}</p>
          <div className="a11y-size" role="group" aria-label={t("a11yFontSize")}>
            <button type="button" className="a11y-step" onClick={() => update({ zoomIndex: Math.max(0, prefs.zoomIndex - 1) })} disabled={prefs.zoomIndex <= 0} aria-label={t("a11yDecrease")}>
              <span aria-hidden="true">A−</span>
            </button>
            <div className="a11y-lvl" role="img" aria-label={`${t("a11yFontSize")}: ${Math.round((ZOOM_STEPS[prefs.zoomIndex] ?? 1) * 100)}%`}>
              <b>{Math.round((ZOOM_STEPS[prefs.zoomIndex] ?? 1) * 100)}%</b>
              <span>{ZOOM_STEPS.map((_, i) => <i key={i} className={i <= prefs.zoomIndex ? "on" : ""} />)}</span>
            </div>
            <button type="button" className="a11y-step" onClick={() => update({ zoomIndex: Math.min(ZOOM_STEPS.length - 1, prefs.zoomIndex + 1) })} disabled={prefs.zoomIndex >= ZOOM_STEPS.length - 1} aria-label={t("a11yIncrease")}>
              <span aria-hidden="true">A+</span>
            </button>
          </div>
          <div className="a11y-grid">
            <Tile order={0} on={prefs.readableFont} onClick={() => update({ readableFont: !prefs.readableFont })} icon={<TextFieldsIcon fontSize="small" />}>{t("a11yReadableFont")}</Tile>
            <Tile order={1} on={prefs.spacing} onClick={() => update({ spacing: !prefs.spacing })} icon={<FormatLineSpacingIcon fontSize="small" />}>{t("a11ySpacing")}</Tile>
            <Tile order={2} on={prefs.underlineLinks} onClick={() => update({ underlineLinks: !prefs.underlineLinks })} icon={<LinkIcon fontSize="small" />}>{t("a11yUnderlineLinks")}</Tile>
          </div>

          <p className="a11y-sec">{t("a11yDisplaySection")}</p>
          <div className="a11y-grid">
            <Tile order={3} on={prefs.contrast} onClick={() => update({ contrast: !prefs.contrast })} icon={<ContrastIcon fontSize="small" />}>{t("a11yContrast")}</Tile>
            <Tile order={4} on={prefs.grayscale} onClick={() => update({ grayscale: !prefs.grayscale })} icon={<FilterBAndWIcon fontSize="small" />}>{t("a11yGrayscale")}</Tile>
            <Tile order={5} on={prefs.reduceMotion} onClick={() => update({ reduceMotion: !prefs.reduceMotion })} icon={<MotionPhotosOffIcon fontSize="small" />}>{t("a11yReduceMotion")}</Tile>
            <Tile order={6} on={prefs.cursor} onClick={() => update({ cursor: !prefs.cursor })} icon={<MouseIcon fontSize="small" />}>{t("a11yCursor")}</Tile>
          </div>
        </div>

        <div className="a11y-foot">
          <button type="button" className="a11y-reset" onClick={reset}><RestartAltIcon fontSize="small" />{t("a11yReset")}</button>
          <Link className="a11y-link" to={loc("/accessibility")} onClick={closePanel}>{t("a11yStatement")}</Link>
        </div>
      </Popover>
    </>
  );
}
