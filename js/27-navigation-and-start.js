/*
 * ScamOwl · Navigation and start
 * Moves between screens, the floating Ask Mahi button, and starts the app.
 */
"use strict";

/* ----- navigation ----- */
const TAB_OF = {
  today: "today",
  emails: "today",
  preview: "today",
  pause: "today",
  scammed: "today",
  helper: "today",
  support: "today",
  check: "check",
  learn: "learn",
  lesson: "learn",
  monthly: "learn",
  cleanup: "settings",
  family: "settings",
  whatsnew: "settings",
  settings: "settings",
  plans: "settings",
  share: "settings"
};
/* Old screen names (from saved links or Mahi) open the screen that replaced them. */
const OLD_SCREENS = {
  checkEmail: "check",
  checkText: "check",
  checkCall: "check",
  checkCrypto: "check",
  help: "today"
};
function fillLangTop() {
  const el = document.getElementById("langtop");
  if (!el) return;
  el.innerHTML = Object.keys(LANGS)
    .map(k => `<option value="${k}" ${langCode() === k ? "selected" : ""}>${LANGS[k].name}</option>`)
    .join("");
  el.onchange = async () => {
    saveCfg(Object.assign(cfg(), { lang: el.value }));
    await loadDict();
    applyLang();
    const h = location.hash.slice(1);
    go(TAB_OF[h] ? h : "today");
  };
}
/* The sun/moon button in the header: tap to cycle Automatic -> Light -> Dark. */
const THEME_ICON = {
  auto: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/></svg>`,
  light: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>`,
  dark: `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`
};
const THEME_LABEL = { auto: "Automatic", light: "Light", dark: "Dark" };
function themeMode() {
  const t = cfg().theme;
  return t === "light" || t === "dark" ? t : "auto";
}
function paintThemeBtn() {
  const el = document.getElementById("themetop");
  if (!el) return;
  const m = themeMode();
  el.innerHTML = THEME_ICON[m];
  el.setAttribute("aria-label", tr("Look: ", "Vista: ") + tr(THEME_LABEL[m], { Automatic: "Automático", Light: "Claro", Dark: "Oscuro" }[THEME_LABEL[m]]));
}
function wireThemeBtn() {
  const el = document.getElementById("themetop");
  if (!el || el.dataset.wired) return;
  el.dataset.wired = "1";
  el.onclick = () => {
    const next = { auto: "light", light: "dark", dark: "auto" };
    saveCfg(Object.assign(cfg(), { theme: next[themeMode()] }));
    if (typeof applyTheme === "function") applyTheme();
    paintThemeBtn();
  };
}
function applyLang() {
  fillLangTop();
  wireThemeBtn();
  paintThemeBtn();
  document.documentElement.lang = langCode();
  document.documentElement.dir = LANGS[langCode()].rtl ? "rtl" : "ltr";
  document
    .querySelectorAll("nav.tabs [data-tab]")
    .forEach(b => (b.querySelector("span").textContent = t("tab_" + b.dataset.tab)));
  setStatus();
  if (Reader.active) updatePlayer();
}

/* ----- floating "Ask Mahi" button: tap to open, drag to move ----- */
const Fab = (() => {
  const el = () => document.getElementById("agentfab");
  const M = 12;
  function bounds() {
    const b = el();
    const nav = document.querySelector("nav.tabs");
    const nr = nav ? nav.getBoundingClientRect() : null;
    const navH = nr ? innerHeight - nr.top : 70; // the bar floats above the bottom edge
    // On a wide screen the app is a centered column: keep the button beside it, not at the far window edge.
    const colL = nr && nr.width ? Math.max(0, nr.left) : 0;
    const colR = nr && nr.width ? Math.min(innerWidth, nr.right) : innerWidth;
    return {
      minX: colL + M,
      maxX: colR - b.offsetWidth - M,
      minY: 70,
      maxY: innerHeight - navH - b.offsetHeight - M
    };
  }
  function place(x, y) {
    const b = el(),
      B = bounds();
    x = Math.min(Math.max(x, B.minX), B.maxX);
    y = Math.min(Math.max(y, B.minY), B.maxY);
    b.style.left = x + "px";
    b.style.top = y + "px";
    return { x, y };
  }
  function snap(save) {
    const b = el();
    const r = b.getBoundingClientRect();
    const B = bounds();
    const toLeft = r.left + r.width / 2 < innerWidth / 2;
    const p = place(toLeft ? B.minX : B.maxX, r.top);
    if (save) S.set("fab", { side: toLeft ? "left" : "right", y: p.y / innerHeight });
  }
  function restore() {
    const b = el();
    const st = S.get("fab", null);
    const B = bounds();
    const y = st && typeof st.y === "number" ? st.y * innerHeight : B.maxY;
    const right =
      !st || st.side !== "left" ? (document.documentElement.dir === "rtl" && !st ? false : true) : false;
    place(right ? B.maxX : B.minX, y);
  }
  function init() {
    const b = el();
    if (!b || b.dataset.ready) return;
    b.dataset.ready = "1";
    let start = null,
      moved = false,
      off = null;
    b.addEventListener("pointerdown", e => {
      start = { x: e.clientX, y: e.clientY };
      moved = false;
      const r = b.getBoundingClientRect();
      off = { x: e.clientX - r.left, y: e.clientY - r.top };
      try {
        b.setPointerCapture(e.pointerId);
      } catch (_) {}
    });
    b.addEventListener("pointermove", e => {
      if (!start) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 8) return;
      moved = true;
      b.classList.add("dragging");
      place(e.clientX - off.x, e.clientY - off.y);
    });
    const end = e => {
      if (!start) return;
      start = null;
      b.classList.remove("dragging");
      if (moved) snap(true);
    };
    b.addEventListener("pointerup", end);
    b.addEventListener("pointercancel", end);
    b.addEventListener("click", e => {
      if (moved) {
        e.preventDefault();
        moved = false;
        return;
      }
      go("helper");
    });
    b.addEventListener("keydown", e => {
      const B = bounds();
      const r = b.getBoundingClientRect();
      if (e.key === "ArrowLeft") {
        place(B.minX, r.top);
        S.set("fab", { side: "left", y: r.top / innerHeight });
        e.preventDefault();
      } else if (e.key === "ArrowRight") {
        place(B.maxX, r.top);
        S.set("fab", { side: "right", y: r.top / innerHeight });
        e.preventDefault();
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const p = place(r.left, r.top + (e.key === "ArrowUp" ? -40 : 40));
        snap(true);
        e.preventDefault();
      }
    });
    addEventListener("resize", () => {
      if (!b.hidden) restore();
    });
  }
  function update(tab) {
    const b = el();
    if (!b) return;
    init();
    const label = tr("Ask Mahi", "Pregúntele a Mahi");
    document.getElementById("agentfab-l").textContent = label;
    b.setAttribute("aria-label", label + " — " + tr("drag to move", "arrastre para mover"));
    b.hidden = tab === "helper" || tab === "support";
    if (!b.hidden) requestAnimationFrame(restore);
  }
  return { update };
})();
/* The screen showing now. A scan running in the background only draws on Home (renderToday), so it never
   pulls someone off Settings or Family in the middle of what they're doing. */
var curTab = "today";
function go(tab) {
  curTab = OLD_SCREENS[tab] || tab;
  if (Reader.active) stopSpeaking();
  clearInterval(stillTimer);
  if (typeof simClear === "function") simClear();
  tab = OLD_SCREENS[tab] || tab;
  const sb = document.getElementById("supbanner");
  if (sb && tab === "support") sb.remove();
  useHero(false); // Home, Family and Settings turn the navy top panel back on
  document.body.classList.remove("navhide"); // a new screen always shows the tab bar
  const top = TAB_OF[tab] || "today";
  document.querySelectorAll("nav.tabs button").forEach(b => {
    if (b.dataset.tab === top) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  (
    ({
      today: renderToday,
      emails: renderEmails,
      check: renderCheck,
      learn: renderLearn,
      lesson: renderLesson,
      monthly: renderMonthly,
      helper: renderHelper,
      plans: renderPlans,
      preview: renderPreview,
      pause: renderPause,
      scammed: renderScammed,
      family: renderFamily,
      settings: renderSettings,
      share: renderShare,
      cleanup: renderCleanup,
      whatsnew: renderWhatsNew,
      support: renderSupport
    })[tab] || renderToday
  )();
  window.scrollTo(0, 0);
  try {
    history.replaceState(null, "", "#" + tab);
  } catch (e) {}
  Fab.update(tab);
}
document.querySelectorAll("nav.tabs button").forEach(b => (b.onclick = () => go(b.dataset.tab)));
/* Start the app once every script file has loaded. */
function startApp() {
  loadDict().then(() => {
    applyLang();
    const start = OLD_SCREENS[location.hash.slice(1)] || location.hash.slice(1);
    // A text shared from another app (or a ?check= link) opens straight into Check something.
    if (!openSharedText()) go(TAB_OF[start] ? start : "today");
    showOnboarding();
    showLock();
    finishOutlookSignIn(); // back from Microsoft sign-in?
  });
}
if (document.readyState === "loading") addEventListener("DOMContentLoaded", startApp);
else startApp();

/* The tab bar and Ask Mahi slide away while you scroll down to read, and come back when you scroll up
   (like Safari and most phone apps), or when you reach the bottom. */
(function () {
  let lastY = scrollY,
    ticking = false;
  addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = scrollY,
          atEnd = innerHeight + y >= document.documentElement.scrollHeight - 40;
        if (y > lastY + 6 && y > 120 && !atEnd) document.body.classList.add("navhide");
        else if (y < lastY - 6 || y < 120 || atEnd) document.body.classList.remove("navhide");
        lastY = y;
        ticking = false;
      });
    },
    { passive: true }
  );
})();
