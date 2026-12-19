/*
 * ScamOwl · Home
 * Top: a navy welcome panel with the owl, "Got something strange?", and today's email status.
 * Then: the check box right on Home (paste or say it), the two "help now" tiles, and the small links.
 * Family and Settings use the same navy panel at the top (heroHead).
 */
"use strict";

/* The owl drawing, in light colors for the navy panel. */
const OWL_LIGHT = `<svg viewBox="0 0 120 130" aria-hidden="true"><polygon points="22,34 28,4 48,22" fill="#F5F5F2"/><polygon points="98,34 92,4 72,22" fill="#F5F5F2"/><rect x="20" y="14" width="80" height="108" rx="40" fill="#F5F5F2"/><path d="M30,70 C30,96 44,112 60,116 C76,112 90,96 90,70 Z" fill="#DADDE5"/><circle cx="45" cy="52" r="16" fill="#14213D"/><circle cx="75" cy="52" r="16" fill="#14213D"/><circle cx="45" cy="52" r="8.5" fill="#E0A93B"/><circle cx="75" cy="52" r="8.5" fill="#E0A93B"/><circle cx="45" cy="52" r="3.8" fill="#14213D"/><circle cx="75" cy="52" r="3.8" fill="#14213D"/><polygon points="54,70 66,70 60,82" fill="#E0A93B"/><polyline points="46,96 56,106 76,86" fill="none" stroke="#14213D" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* Turns the navy top panel on for this screen (the header goes white on top of it). */
function useHero(on) {
  document.body.classList.toggle("tophero", !!on);
  const head = document.querySelector(".app > header");
  if (on && head)
    document.documentElement.style.setProperty(
      "--headh",
      Math.round(head.getBoundingClientRect().bottom - head.parentElement.getBoundingClientRect().top) + "px"
    );
}
addEventListener("resize", () => {
  if (document.body.classList.contains("tophero")) useHero(true);
});

/* The navy panel used at the top of Family and Settings. */
function heroHead(title, sub) {
  useHero(true);
  return `<section class="nw-hero"><h1>${title}</h1>${sub ? `<p class="nw-sub">${sub}</p>` : ""}</section>`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12
    ? tr("Good morning", "Buenos días")
    : h < 18
      ? tr("Good afternoon", "Buenas tardes")
      : tr("Good evening", "Buenas noches");
}

/* Which inboxes were checked, in words: "Gmail", "Gmail and Outlook", "the demo inbox". */
function inboxWords(rep) {
  const other = typeof imapBoxes === "function" ? imapBoxes() : [];
  // With iCloud/Yahoo too, name the accounts (or count them) instead of "Gmail".
  if (rep.source !== "demo" && other.length) {
    const names = [];
    if (S.get("connected", false)) names.push("Gmail");
    if (typeof outlookConnected === "function" && outlookConnected()) names.push("Outlook");
    other.forEach(b => names.push(typeof otherMailName === "function" ? otherMailName(b.email) : b.email));
    const uniq = [...new Set(names)];
    return uniq.length <= 2
      ? uniq.join(tr(" and ", " y "))
      : tr(`Your ${uniq.length} email accounts`, `Sus ${uniq.length} cuentas de correo`);
  }
  return rep.source === "demo"
    ? tr("The demo inbox", "La bandeja de prueba")
    : rep.source === "outlook"
      ? "Outlook"
      : rep.source === "mixed"
        ? tr("Gmail and Outlook", "Gmail y Outlook")
        : "Gmail";
}
function isNight() {
  const h = new Date().getHours();
  return h >= 18 || h < 5;
}
/* The big line in the navy panel: how protected you are right now. */
function homeHeadline(rep) {
  if (!rep) return tr("Let's keep you safe.", "Vamos a protegerle.");
  const n = { scam: 0, warn: 0, safe: 0 };
  // Scams already in Spam or Trash (put there by Gmail/Outlook, or moved by ScamOwl) need nothing from them.
  rep.items
    .filter(i => !(typeof awayAlready === "function" && awayAlready(i)) && !i.autoMoved)
    .forEach(i => n[i.level]++);
  if (n.scam)
    return n.scam === 1
      ? tr("1 scam caught today.", "1 estafa detectada hoy.")
      : tr(`${n.scam} scams caught today.`, `${n.scam} estafas detectadas hoy.`);
  if (n.warn) return tr("A few emails need a look.", "Algunos correos necesitan revisión.");
  return isNight()
    ? tr("You're protected tonight.", "Está protegido esta noche.")
    : tr("You're protected today.", "Está protegido hoy.");
}
/* Sentinel: the precise shield emblem at the top of the Home panel. */
const SEN_SHIELD = `<svg viewBox="0 0 110 110" fill="none" aria-hidden="true">
  <circle cx="55" cy="55" r="50" stroke="var(--hero-line)" stroke-width="1"/>
  <circle cx="55" cy="55" r="50" stroke="var(--safe)" stroke-width="2" stroke-linecap="round" stroke-dasharray="235 80" transform="rotate(-90 55 55)" opacity=".9"/>
  <g stroke="var(--hero-line)" stroke-width="1"><path d="M55 5v6M105 55h-6M55 105v-6M5 55h6"/></g>
  <path d="M55 26l19 7.4v13.6c0 12.3-8 21.3-19 24.8-11-3.5-19-12.5-19-24.8V33.4L55 26z" fill="rgba(48,213,155,.1)" stroke="var(--safe)" stroke-width="2"/>
  <path d="M46 54l6.5 6.5L68 44" stroke="var(--safe)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
/* Sentinel: the three-number strip under the status. */
function metricsStripHTML(rep, m) {
  if (!rep) return "";
  const isAway = i => typeof awayAlready === "function" && awayAlready(i);
  const inboxScam = rep.items.filter(i => !isAway(i) && !i.autoMoved && i.level === "scam").length;
  let acct = 0;
  if (rep.source === "demo") acct = 1;
  else {
    if (S.get("connected", false)) acct++;
    if (typeof outlookConnected === "function" && outlookConnected()) acct++;
    if (typeof imapBoxes === "function") acct += imapBoxes().length;
  }
  const cell = (n, lab, ok) =>
    `<div class="sen-m"><div class="sen-n${ok ? " ok" : ""}">${n}</div><span>${lab}</span></div>`;
  return `<div class="sen-metrics">
    ${cell(m.caught, tr("caught this month", "detectadas este mes"), true)}
    ${cell(acct, tr("accounts watched", "cuentas vigiladas"))}
    ${cell(inboxScam, tr("in your inbox", "en su bandeja"))}
  </div>`;
}

/* Today's email status, shown as one tappable line in the navy panel. */
function homeStatus(rep) {
  // A new device: their email accounts from their other device are one tap away (42-new-device.js).
  const nd = typeof newDeviceStatusHTML === "function" ? newDeviceStatusHTML() : "";
  if (nd) return nd;
  // Email accounts the server doesn't check by itself yet (43-always-on.js).
  const ao = typeof alwaysOnStatusHTML === "function" ? alwaysOnStatusHTML() : "";
  if (ao) return ao;
  if (!rep)
    return `<button class="nw-status off" data-home="connect"><i>${ic("mail")}</i><span><b>${tr("Let ScamOwl watch your email", "Deje que ScamOwl vigile su correo")}</b><small>${tr("Gmail, Outlook, iCloud, Yahoo or AOL, or try the demo", "Gmail, Outlook, iCloud, Yahoo o AOL, o pruebe la demostración")}</small></span>${ic("chev", "chev")}</button>`;
  // Only what's still in the inbox (or other normal folders) needs them. Scams Gmail/Outlook already put in
  // Spam or Trash, and scams ScamOwl moved for them, are counted apart.
  const isAway = i => typeof awayAlready === "function" && awayAlready(i);
  const n = { scam: 0, warn: 0, safe: 0 };
  rep.items.filter(i => !isAway(i) && !i.autoMoved).forEach(i => n[i.level]++);
  const awayN = rep.items.filter(i => isAway(i) && i.level === "scam").length;
  const movedN = rep.items.filter(i => i.autoMoved && i.level === "scam").length;
  const lv = n.scam ? "scam" : n.warn ? "warn" : "safe";
  // Last check is old and nothing is waiting for them: offer the new check right here (41-auto-scan.js).
  const due =
    lv === "safe" && rep.source !== "demo" && typeof scanRowText === "function" ? scanRowText() : null;
  if (due)
    return `<button class="nw-status off" data-home="scan"><i>${ic("refresh")}</i><span><b>${esc(due.title)}</b><small>${esc(due.sub)}</small></span>${ic("chev", "chev")}</button>`;
  const title =
    lv === "safe"
      ? rep.source === "demo"
        ? tr("No scams in the demo inbox", "No hay estafas en la bandeja de prueba")
        : movedN
          ? tr(
              "Scams moved to Spam for you. Nothing to do.",
              "Estafas movidas a Spam. No tiene que hacer nada."
            )
          : awayN
            ? tr(
                `No scams in your inbox. ${awayN} already in Spam or Trash.`,
                `No hay estafas en su bandeja. ${awayN} ya en Spam o Papelera.`
              )
            : tr("No scams in your email today", "No hay estafas en su correo hoy")
      : lv === "scam"
        ? n.scam === 1
          ? tr("Don't open it. Tap to see which one.", "No lo abra. Toque para ver cuál.")
          : tr("Don't open them. Tap to see which ones.", "No los abra. Toque para ver cuáles.")
        : tr("Tap to see which ones.", "Toque para ver cuáles.");
  const sub = tr(
    `${inboxWords(rep)} checked ${fmtTime(rep.at)}`,
    `${inboxWords(rep)} revisado ${fmtTime(rep.at)}`
  );
  return `<button class="nw-status ${lv}" data-home="emails"><i>${ic(lv === "safe" ? "check" : "alert")}</i><span><b>${esc(title)}</b><small>${esc(sub)}</small></span>${ic("chev", "chev")}</button>`;
}

function homeHTML(rep) {
  const m = monthData();
  const canListen = canListenHere();
  const row = (attr, icn, title, sub) =>
    `<button class="grow" ${attr}><span class="tile-ic sm t-dev">${ic(icn)}</span><span class="gl"><b>${title}</b><span>${sub}</span></span>${ic("chev", "chev")}</button>`;
  const email = rep
    ? row(
        'data-home="emails"',
        "mail",
        tr("Your email", "Su correo"),
        esc(
          `${tr(`${rep.items.length} emails`, `${rep.items.length} correos`)}${(() => {
            const n = rep.items.filter(i => i.ad).length;
            return n ? " · " + tr(`${n} ads`, `${n} anuncios`) : "";
          })()}${accountSummary(rep.items) ? " · " + accountSummary(rep.items) : ""}`
        )
      ) +
      (() => {
        const due = rep.source !== "demo" && typeof scanRowText === "function" ? scanRowText() : null;
        return row(
          'data-home="scan"' + (due ? " data-due" : ""),
          "refresh",
          due
            ? due.title
            : rep.source === "demo"
              ? t("scan_my")
              : tr("Scan email again", "Revisar el correo otra vez"),
          due ? due.sub : tr("Checks every folder for new scams", "Revisa todas las carpetas")
        );
      })()
    : row(
        'data-home="scan"',
        "mail",
        t("scan_my"),
        tr("Checks every folder, read-only", "Revisa todas las carpetas, solo lectura")
      ) +
      row(
        'data-home="demo"',
        "spark",
        t("try_demo"),
        tr("See how it works with made-up emails", "Vea cómo funciona con correos inventados")
      );
  return `<div class="home">
  <section class="nw-hero home-hero sen-hero">
    <p class="nw-greet">${esc(greeting() + (cfg().name ? ", " + cfg().name : ""))}</p>
    ${rep ? `<div class="sen-emblem">${SEN_SHIELD}</div>` : `<div class="nw-owl">${OWL_LIGHT}</div>`}
    <h1>${esc(homeHeadline(rep))}</h1>
    ${homeStatus(rep)}
    ${metricsStripHTML(rep, m)}
    ${typeof scamWeatherHTML === "function" ? scamWeatherHTML() : ""}
    ${typeof phoneProtectHTML === "function" ? phoneProtectHTML() : ""}
    ${typeof newsStripHTML === "function" ? newsStripHTML() : ""}
  </section>

  <h2 class="home-q">${tr("What's happening?", "¿Qué está pasando?")}</h2>
  <section class="askcard" aria-label="${esc(tr("Check something", "Revisar algo"))}">
    <p class="ask-h">${ic("scan")}<b>${tr("Check something", "Revisar algo")}</b></p>
    <label class="sr" for="hbox">${tr("Paste or type what you got", "Pegue o escriba lo que recibió")}</label>
    <textarea id="hbox" rows="3" placeholder="${esc(tr("Paste a text, email, link, or phone number…", "Pegue un texto, correo, enlace o número…"))}"></textarea>
    <div class="btnrow"><button class="btn primary" id="hgo">${tr("Check it", "Revisar")}</button>${canListen ? `<button class="btn ghost" id="hmic" aria-pressed="false">${ic("mic")}<span>${tr("Say it", "Dígalo")}</span></button>` : ""}</div>
    <div class="ask-ex" role="group" aria-label="${esc(t("try_example"))}">${CHECK_EXAMPLES.slice(0, 4)
      .map(([v, label]) => `<button class="chip" data-hx="${esc(v)}">${esc(label())}</button>`)
      .join("")}</div>
  </section>

  <div class="help2">
    <button class="htile h-pay" data-go="pause">${ic("hand")}<b>${tr("Someone wants my money", "Alguien quiere mi dinero")}</b><span>${tr("Check before you pay", "Revise antes de pagar")}</span></button>
    <button class="htile h-sos" data-go="scammed">${ic("sos")}<b>${t("scammed_card")}</b><span>${tr("Get help right now", "Reciba ayuda ahora")}</span></button>
  </div>

  <section class="sect"><h2 class="sect-h">${tr("Email", "Correo")}</h2>${typeof waitingBoxesHTML === "function" ? waitingBoxesHTML() : ""}<div class="group">${typeof autoMovedHTML === "function" ? autoMovedHTML(rep) : ""}${email}</div></section>
  <section class="sect"><h2 class="sect-h">${tr("More", "Más")}</h2><div class="group">
    ${row('data-go="learn"', "spark", tr("Learn about scams", "Aprenda sobre estafas"), tr("Short lessons, one minute each.", "Lecciones cortas, de un minuto."))}
    ${row('data-go="monthly"', "bell", tr("This month", "Este mes"), tr(`${m.caught} scams caught · ${m.checked} emails scanned`, `${m.caught} estafas detectadas · ${m.checked} correos revisados`))}
  </div></section>
  <p class="footnote">${ic("lock")}<span><b>${t("private_title")}</b> ${t("private_body")}</span></p>
</div>`;
}

function bindHome() {
  useHero(true);
  if (typeof bindScamWeather === "function") bindScamWeather();
  if (typeof bindPhoneProtect === "function") bindPhoneProtect();
  bindGo();
  if (typeof bindWaitingBoxes === "function") bindWaitingBoxes(view);
  const box = document.getElementById("hbox");
  const check = (text, sample) => {
    checkDraft = text;
    go("check");
    setTimeout(() => runCheck(sample || null), 30);
  };
  document.getElementById("hgo").onclick = () => {
    const v = box.value.trim();
    if (!v) {
      box.focus();
      toast(tr("Paste or type what you got first.", "Primero pegue o escriba lo que recibió."));
      return;
    }
    check(v);
  };
  const mic = document.getElementById("hmic");
  if (mic)
    mic.onclick = () =>
      toggleListening(
        "hbox",
        "hmic",
        () => {},
        v => v && v.trim() && check(v.trim())
      );
  view.querySelectorAll("[data-hx]").forEach(
    b =>
      (b.onclick = () => {
        const v = b.dataset.hx,
          sample = SAMPLES[v];
        check(sample ? (sample.num ? sample.num + "\n" : "") + sample.text : v, sample ? v : null);
      })
  );
  view.querySelectorAll("[data-home]").forEach(
    b =>
      (b.onclick = () => {
        const a = b.dataset.home;
        if (a === "emails") {
          filter = "all";
          go("emails");
        } else if (a === "scan") scanEmail();
        else if (a === "demo") loadDemo();
        else if (a === "connect") go("settings");
        else if (a === "setupdev") showSetupDevice();
        else if (a === "alwayson") showAlwaysOn();
      })
  );
}

/* Kept for other screens that link back to the Home actions. */
function homeActionsHTML() {
  return "";
}
function bindGo(root) {
  (root || view).querySelectorAll("[data-go]").forEach(b => (b.onclick = () => go(b.dataset.go)));
}
