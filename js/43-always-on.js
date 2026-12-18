/*
 * ScamOwl · Automatic protection (always on)
 * Each email account is linked once to the ScamOwl server, which then checks it every hour,
 * even when the app is closed (see "18. Always-on protection" in the server code). The server also
 * gives the app fresh keys, so opening the app checks email right away with no tap.
 *
 * Gmail: Google's popup gives a one-time code; the server swaps it for a lasting sign-in.
 * Outlook: Microsoft sends people to ms-link.html, which hands the code to the server.
 * The lasting sign-ins stay on the server; the app only ever gets short-lived keys.
 */
"use strict";

const ALWAYS_SCOPE = "https://www.googleapis.com/auth/gmail.modify";
const MS_LINK_PAGE = () => location.origin + location.pathname.replace(/[^/]*$/, "") + "ms-link.html";
const MS_LINK_SCOPE =
  "offline_access https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/User.Read";

/* What the server says is linked: [{ k, e, on, broken, last, spam }] */
const serverLinks = () => S.get("links", []) || [];
const linkOf = (k, e) => serverLinks().find(l => l.k === k && l.e === String(e || "").toLowerCase());
const linkedOn = (k, e) => {
  const l = linkOf(k, e);
  return !!(l && l.on);
};
async function refreshLinks() {
  if (!serverOn() || !S.get("acct", null)) return serverLinks();
  try {
    const j = await serverPost({ mode: "link", action: "status" });
    if (j && j.ok) S.set("links", j.links || []);
  } catch (e) {}
  return serverLinks();
}
function rememberLink(info) {
  if (!info) return;
  S.set(
    "links",
    serverLinks()
      .filter(l => !(l.k === info.k && l.e === info.e))
      .concat(info)
  );
}
/* Disconnect a mailbox for real: drop it from the local list right away so the auto-restore on the
   next app open won't bring it back, and tell the server to unlink it so the hourly check stops. */
async function forgetLink(kind, email) {
  const e = String(email || "").toLowerCase();
  if (!e) return;
  S.set(
    "links",
    serverLinks().filter(l => !(l.k === kind && l.e === e))
  );
  if (!serverOn() || !S.get("acct", null)) return;
  try {
    await serverPost({ mode: "link", action: "unlink", kind, email: e });
  } catch (err) {}
}

/* Every mailbox this device checks, with whether the server checks it too. */
function myMailboxes() {
  const out = [];
  const g = S.get("gmail_box", "");
  if (S.get("connected", false) && g) out.push({ k: "gmail", e: g.toLowerCase(), main: true });
  const ms = S.get("ms", null);
  if (ms && ms.email) out.push({ k: "outlook", e: String(ms.email).toLowerCase(), main: true });
  (typeof extraBoxes === "function" ? extraBoxes() : []).forEach(b => out.push({ k: b.kind, e: b.email }));
  return out.map(b =>
    Object.assign(b, { linked: linkedOn(b.k, b.e), broken: !!(linkOf(b.k, b.e) || {}).broken })
  );
}
const notAlwaysOn = () => myMailboxes().filter(b => !b.linked);

/* ----- the server gives the app fresh keys (no tap) ----- */
const SKEYS = {}; // "gmail:email" -> { t, exp }, memory only
async function serverKey(k, e) {
  const id = k + ":" + e;
  const c = SKEYS[id];
  if (c && c.exp > Date.now() + 60000) return c.t;
  const j = await serverPost({ mode: "link", action: "token", kind: k, email: e });
  if (!j || !j.access_token) {
    if (j && j.broken) refreshLinks();
    throw new Error((j && j.error) || "no key");
  }
  SKEYS[id] = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}

/* Gmail (main): use the server's key when this Gmail is linked; otherwise the old tap-to-sign-in. */
const getTokenByTap = getToken;
getToken = async function (interactive) {
  if (token && Date.now() < tokenExp - 60000) return token;
  const box = String(S.get("gmail_box", "")).toLowerCase();
  if (box && linkedOn("gmail", box)) {
    try {
      token = await serverKey("gmail", box);
      tokenExp = SKEYS["gmail:" + box].exp;
      if (typeof wtoken !== "undefined") {
        wtoken = token; // the linked key can also move scams to Spam
        wtokenExp = tokenExp;
      }
      return token;
    } catch (e) {}
  }
  return getTokenByTap(interactive);
};
/* Extra Gmail boxes, the same way. */
if (typeof extraGmailToken === "function") {
  const extraByTap = extraGmailToken;
  extraGmailToken = async function (email, interactive) {
    if (linkedOn("gmail", email)) {
      try {
        const t = await serverKey("gmail", email);
        XTOK[email] = { t, exp: SKEYS["gmail:" + email].exp };
        return t;
      } catch (e) {}
    }
    return extraByTap(email, interactive);
  };
}
/* Outlook (main and extra; extra boxes swap themselves into "ms" while they're read). */
if (typeof msTokenNow === "function") {
  const msByApp = msTokenNow;
  msTokenNow = async function () {
    const st = S.get("ms", null) || {};
    if (st.email && linkedOn("outlook", st.email)) {
      try {
        const t = await serverKey("outlook", String(st.email).toLowerCase());
        msAccess = { value: t, exp: SKEYS["outlook:" + String(st.email).toLowerCase()].exp };
        return t;
      } catch (e) {}
    }
    return msByApp();
  };
}

/* ----- linking ----- */
/* Gmail: Google's window → a one-time code → the server. `want` is the address we expect (or ""). */
/* In the iPhone app: Google only signs in through Apple's secure sign-in window (not the app's web view).
   It ends on auth-done.html, which hands the one-time code back. Same result as Google's popup. */
const AUTH_DONE = "https://scamowl.app/auth-done.html";
const inIosApp = () =>
  !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins);
/* Opens scamowl.app → Settings in Safari (outside the app). */
function openInSafari() {
  // The app keeps scamowl.app pages inside itself, so go through the GitHub address instead: the app hands
  // it to Safari, and GitHub forwards Safari to scamowl.app.
  try {
    location.href = "https://karimhaidari2.github.io/ScamSense_App/#settings";
  } catch (e) {}
}
async function appGoogleCode(hint, again) {
  const p = Capacitor.Plugins.ScamOwlProtect;
  if (!p || typeof p.webAuth !== "function") {
    // This app version can't open Google's sign-in. Bring back any Gmail the server already protects;
    // otherwise send them to Safari, where connecting works, and the app picks it up after.
    if (typeof restoreLinkedBoxes === "function" && (await restoreLinkedBoxes())) {
      const e = new Error(tr("Your Gmail is connected again.", "Su Gmail está conectado de nuevo."));
      e.restored = true;
      throw e;
    }
    // No jumping out of the app (that showed an "offline" page): just say where to do it.
    const e = new Error(
      tr(
        "For now, add a new Gmail on scamowl.app in your web browser (Safari or Chrome), signed in to ScamOwl. It then shows up here by itself. The next app update adds it right here.",
        "Por ahora, agregue un Gmail nuevo en scamowl.app en su navegador (Safari o Chrome), con su sesión de ScamOwl. Luego aparece aquí solo. La próxima actualización lo agrega aquí mismo."
      )
    );
    throw e;
  }
  const state = randomText(16);
  const q = new URLSearchParams({
    client_id: cfg().clientId,
    redirect_uri: AUTH_DONE,
    response_type: "code",
    scope: ALWAYS_SCOPE,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: again ? "consent" : "consent select_account",
    state
  });
  if (hint) q.set("login_hint", hint);
  let back;
  try {
    back = await p.webAuth({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + q });
  } catch (e) {
    throw new Error(tr("Google sign-in was cancelled.", "Se canceló el inicio de Google."));
  }
  const r = new URLSearchParams(String((back && back.url) || "").split("?")[1] || "");
  if (r.get("state") !== state || !r.get("code"))
    throw new Error(
      r.get("error") === "access_denied"
        ? tr("Google sign-in was cancelled.", "Se canceló el inicio de Google.")
        : tr(
            "That Google sign-in didn't match. Please try again.",
            "Ese inicio de Google no coincide. Intente de nuevo."
          )
    );
  return r.get("code");
}
function linkGmail(want, main) {
  return new Promise((resolve, reject) => {
    if (!inIosApp() && !(window.google && google.accounts && google.accounts.oauth2))
      return reject(
        new Error(
          tr(
            "Google sign-in is still loading. Try again in a moment.",
            "El inicio de Google aún está cargando. Intente en un momento."
          )
        )
      );
    let retried = false;
    const hint = want || S.get("gmail_box", "") || (typeof myAcctEmail === "function" ? myAcctEmail() : "");
    // The iPhone app: Apple's sign-in window instead of Google's popup.
    const app = inIosApp();
    const requestCode = () =>
      app
        ? appGoogleCode(hint, retried).then(
            code => onCode({ code }),
            e => reject(e)
          )
        : cc.requestCode();
    const onCode = async r => {
      if (r.error || !r.code)
        return reject(new Error(tr("Google sign-in was cancelled.", "Se canceló el inicio de Google.")));
      try {
        const j = await serverPost({
          mode: "link",
          action: "google_code",
          code: r.code,
          redirect: app ? AUTH_DONE : undefined,
          spam: !!S.get("autoSpam", false)
        });
        if (j && j.retryConsent && !retried) {
          // Google needed the older permission cleared first (the server just did). One more approval.
          retried = true;
          return googleHeadsUp(
            () => requestCode(),
            () => reject(new Error(tr("Not connected.", "No se conectó."))),
            tr(
              "Almost done. Google needs you to approve one more time, so ScamOwl can keep checking this Gmail by itself.",
              "Casi listo. Google necesita que apruebe una vez más, para que ScamOwl pueda seguir revisando este Gmail por sí solo."
            )
          );
        }
        if (!j || !j.ok) {
          const err = new Error(
            (j && j.error) ||
              tr("Couldn't connect. Please try again.", "No se pudo conectar. Intente de nuevo.")
          );
          err.notSetUp = /isn't set up/.test((j && j.error) || "");
          return reject(err);
        }
        const email = j.email;
        // The same safety question as before: is this really their own mailbox?
        const isMain = main && (!want || want === email);
        if (typeof mailboxAllowed === "function" && !(await mailboxAllowed(email, "Gmail"))) {
          serverPost({ mode: "link", action: "unlink", kind: "gmail", email });
          return reject(new Error(tr("That Gmail wasn't connected.", "Ese Gmail no se conectó.")));
        }
        rememberLink(j.link);
        SKEYS["gmail:" + email] = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
        const mainBox = String(S.get("gmail_box", "")).toLowerCase();
        if (isMain || (!S.get("connected", false) && !mainBox) || email === mainBox) {
          const first = !S.get("connected", false);
          S.set("gmail_box", email);
          S.set("connected", true);
          token = j.access_token;
          tokenExp = SKEYS["gmail:" + email].exp;
          if (typeof wtoken !== "undefined") {
            wtoken = token;
            wtokenExp = tokenExp;
          }
          if (first && typeof serverEvent === "function") serverEvent({ t: "account", o: "gmail_on" });
        } else if (!extraBoxes().some(b => b.email === email)) {
          saveExtraBoxes(extraBoxes().concat({ kind: "gmail", email, at: Date.now() }));
        }
        XTOK[email] = SKEYS["gmail:" + email] && { t: j.access_token, exp: SKEYS["gmail:" + email].exp };
        setStatus();
        if (typeof registerSoon === "function") registerSoon();
        resolve(email);
      } catch (e) {
        reject(e);
      }
    };
    const cc = app
      ? null
      : google.accounts.oauth2.initCodeClient({
          client_id: cfg().clientId,
          scope: ALWAYS_SCOPE,
          ux_mode: "popup",
          select_account: true,
          hint,
          callback: onCode,
          error_callback: e =>
            reject(
              new Error(
                e && e.type === "popup_closed"
                  ? tr(
                      "The Google window was closed before finishing.",
                      "La ventana de Google se cerró antes de terminar."
                    )
                  : tr(
                      "Google sign-in didn't open. Allow pop-ups for this site and try again.",
                      "El inicio de Google no se abrió. Permita ventanas emergentes e intente de nuevo."
                    )
              )
            )
        });
    // An app version without Apple's sign-in window: skip the note (appGoogleCode explains what to do).
    if (app && typeof (Capacitor.Plugins.ScamOwlProtect || {}).webAuth !== "function")
      return appGoogleCode(hint).catch(reject);
    // Tell them about Google's "hasn't verified this app" screen first; Google opens from their tap.
    googleHeadsUp(
      () => requestCode(),
      () => reject(new Error(tr("Not connected.", "No se conectó.")))
    );
  });
}
/* Until Google approves ScamOwl, Google shows "Google hasn't verified this app". A short note first,
   so nobody gets scared off. Google's window must open from a tap, so it opens from this note's button. */
function googleHeadsUp(go, cancel, note) {
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.id = "gheadsup";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="gh-h"><section class="gate-body">
    <h1 id="gh-h">${tr("Before Google opens", "Antes de que se abra Google")}</h1>
    ${note ? `<p class="about-lead"><b>${esc(note)}</b></p>` : ""}
    <p class="about-lead">${tr(
      "Google will show a screen that says <b>“Google hasn’t verified this app”</b>. That’s normal for new apps like ScamOwl while Google reviews them. Nothing is wrong.",
      "Google mostrará una pantalla que dice <b>“Google no verificó esta app”</b>. Es normal en apps nuevas como ScamOwl mientras Google las revisa. No pasa nada malo."
    )}</p>
    <ol class="gh-steps">
      <li>${tr("Pick your Gmail.", "Elija su Gmail.")}</li>
      <li>${tr("Tap <b>Continue</b>. If you only see “Back to safety”, tap <b>Advanced</b> first, then <b>Go to ScamOwl</b>.", "Toque <b>Continuar</b>. Si solo ve “Volver a seguridad”, toque primero <b>Configuración avanzada</b> y luego <b>Ir a ScamOwl</b>.")}</li>
      <li>${tr("Tick the box that lets ScamOwl check your email, then tap <b>Continue</b>.", "Marque la casilla que permite a ScamOwl revisar su correo y toque <b>Continuar</b>.")}</li>
    </ol>
    <p class="about-lead">${tr("ScamOwl only uses this to find scams. It never keeps your emails.", "ScamOwl solo usa esto para encontrar estafas. Nunca guarda sus correos.")}</p>
    <button class="gate-btn primary-btn" type="button" id="gh-go">${tr("OK, open Google", "Bien, abrir Google")}</button>
    <button class="gate-btn" type="button" id="gh-no">${tr("Not now", "Ahora no")}</button>
  </section></div>`;
  document.body.appendChild(m);
  m.querySelector("#gh-go").onclick = () => {
    go(); // first, while this is still their tap
    m.remove();
  };
  m.querySelector("#gh-no").onclick = () => {
    m.remove();
    cancel();
  };
}
/* Outlook: off to Microsoft; ms-link.html finishes and brings them back. */
async function linkOutlook(hint, extra) {
  const verifier = randomText(48),
    state = randomText(16);
  try {
    localStorage.setItem(
      "ss_mslink",
      JSON.stringify({ verifier, state, extra: !!extra, back: location.href.split("#")[0] })
    );
  } catch (e) {}
  const q = new URLSearchParams({
    client_id: msClientId(),
    response_type: "code",
    redirect_uri: MS_LINK_PAGE(),
    response_mode: "query",
    scope: MS_LINK_SCOPE,
    state,
    code_challenge: b64url(await sha256(verifier)),
    code_challenge_method: "S256",
    prompt: "select_account"
  });
  if (hint) q.set("login_hint", hint);
  location.href = `${MS_LOGIN}/authorize?${q}`;
}
/* Back from ms-link.html: the server linked an Outlook. Make it this device's Outlook too. */
async function pickUpOutlookLink() {
  let got = null;
  try {
    got = JSON.parse(localStorage.getItem("ss_mslinked") || "null");
    localStorage.removeItem("ss_mslinked");
  } catch (e) {}
  if (!got) return;
  if (got.error) return toast(got.error);
  const email = String(got.email || "").toLowerCase();
  if (typeof mailboxAllowed === "function" && !(await mailboxAllowed(email, "Outlook"))) {
    serverPost({ mode: "link", action: "unlink", kind: "outlook", email });
    return;
  }
  rememberLink(got.link);
  SKEYS["outlook:" + email] = { t: got.access_token, exp: got.exp || Date.now() + 3000e3 };
  const main = S.get("ms", null);
  if (!got.extra && (!main || String(main.email || "").toLowerCase() === email)) {
    S.set("ms", { email, linked: true, write: true });
    msAccess = { value: got.access_token, exp: SKEYS["outlook:" + email].exp };
    if (!main && typeof serverEvent === "function") serverEvent({ t: "account", o: "outlook_on" });
  } else if (!extraBoxes().some(b => b.email === email)) {
    saveExtraBoxes(
      extraBoxes().concat({ kind: "outlook", email, ms: { email, linked: true }, at: Date.now() })
    );
  }
  setStatus();
  if (typeof registerSoon === "function") registerSoon();
  toast(
    tr(`Automatic protection is on for ${email}.`, `La protección automática está activa para ${email}.`)
  );
  go("today");
  scanEmail();
}

/* Connect Gmail from Settings: linked to the server when it's ready, the old way otherwise. */
async function connectGmailMain() {
  // A brand-new person: make their ScamOwl record first, so the server knows who's linking.
  if (!S.get("acct", null) && typeof registerUser === "function")
    try {
      await registerUser();
    } catch (e) {}
  try {
    await linkGmail("", true);
  } catch (e) {
    if (!e.notSetUp) throw e;
    await getTokenByTap(true); // the server isn't set up for automatic checking yet
  }
}

/* ----- Home and Settings ----- */
function alwaysOnStatusHTML() {
  if (!serverOn() || !S.get("acct", null)) return "";
  const off = notAlwaysOn();
  if (!off.length) return "";
  const broken = off.some(b => b.broken);
  return `<button class="nw-status warn" data-home="alwayson"><i>${ic("shield")}</i><span><b>${
    broken
      ? tr("Tap once to keep checking your email", "Toque una vez para seguir revisando su correo")
      : tr("Turn on automatic protection", "Active la protección automática")
  }</b><small>${tr(
    "ScamOwl checks your email every hour, even when the app is closed.",
    "ScamOwl revisa su correo cada hora, aunque la app esté cerrada."
  )}</small></span>${ic("chev", "chev")}</button>`;
}
/* Settings: one line saying it's on (or what's missing). */
let linksFetchedAt = 0;
function alwaysOnRowHTML() {
  if (!serverOn() || !S.get("acct", null)) return "";
  if (Date.now() - linksFetchedAt > 5 * 60000) {
    linksFetchedAt = Date.now();
    refreshLinks(); // the times shown next time are fresh
  }
  const all = myMailboxes();
  if (!all.length) return "";
  const off = all.filter(b => !b.linked);
  const lasts = serverLinks().map(l => l.last || 0);
  const last = lasts.length ? Math.max.apply(null, lasts) : 0;
  const ago = last ? Math.max(1, Math.round((Date.now() - last) / 60000)) : 0;
  return off.length
    ? `<button class="grow linkrow" id="aorow"><span class="lead-ic l-amber">${ic("shield")}</span><span class="gl"><b>${tr(
        "Turn on automatic protection",
        "Active la protección automática"
      )}</b><span>${esc(off.map(b => b.e).join(", "))}</span></span>${ic("chev", "chev")}</button>`
    : `<div class="grow"><span class="lead-ic l-green">${ic("shield")}</span><span class="gl"><b>${tr(
        "Automatic protection is on",
        "La protección automática está activa"
      )}</b><span>${tr(
        "Every hour, even with the app closed, for:",
        "Cada hora, aunque la app esté cerrada, para:"
      )}</span>${protectedListHTML()}</span></div>`;
}
/* Every email account the server checks for this person (from any of their devices), with its last check. */
function protectedListHTML() {
  const name = l => (typeof boxNameRaw === "function" ? boxNameRaw(l.e) : l.e);
  const when = t => {
    if (!t) return tr("first check within the hour", "primera revisión en menos de una hora");
    const m = Math.max(1, Math.round((Date.now() - t) / 60000));
    return m < 90
      ? tr(`checked ${m} min ago`, `revisado hace ${m} min`)
      : tr(`checked ${Math.round(m / 60)} h ago`, `revisado hace ${Math.round(m / 60)} h`);
  };
  return `<ul class="ao-list">${serverLinks()
    .map(
      l =>
        `<li class="${l.broken ? "ao-broken" : ""}"><b>${esc(name(l))}</b> <small>${esc(typeof mailKind === "function" ? mailKind(l.k, l.e) : l.k)} · ${
          l.broken
            ? l.k === "imap"
              ? tr("needs a new app-specific password", "necesita una nueva contraseña de app")
              : tr("needs to be connected again", "hay que conectarlo de nuevo")
            : when(l.last) + (l.err ? tr(" · the last check didn't work", " · la última revisión falló") : "")
        }</small></li>`
    )
    .join("")}</ul>`;
}
/* The one-tap list: each mailbox that isn't checked automatically yet. */
function showAlwaysOn() {
  if (document.getElementById("alwayson")) return;
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.id = "alwayson";
  let turnedOn = 0;
  const draw = msg => {
    const list = notAlwaysOn();
    m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="ao-h"><section class="gate-body">
      <h1 id="ao-h">${tr("Automatic protection", "Protección automática")}</h1>
      <p class="about-lead">${tr(
        "ScamOwl checks your email every hour, even when the app is closed. Clear scams go to Spam if you turned that on, and you get an email right away about anything dangerous. ScamOwl never keeps your emails.",
        "ScamOwl revisa su correo cada hora, aunque la app esté cerrada. Las estafas claras van a Spam si lo activó, y recibe un correo enseguida si hay algo peligroso. ScamOwl nunca guarda sus correos."
      )}</p>
      ${msg ? `<p class="err">${esc(msg)}</p>` : ""}
      <div class="group sd-list">${
        list.length
          ? list
              .map(
                (b, i) =>
                  `<div class="grow"><span class="lead-ic ${b.k === "gmail" ? "l-red" : "l-blue"}">${ic("mail")}</span><span class="gl"><b>${esc(b.e)}</b><span>${b.broken ? (b.k === "imap" ? tr("Needs a new app-specific password", "Necesita una nueva contraseña de app") : tr("Needs one tap", "Necesita un toque")) : esc(typeof mailKind === "function" ? mailKind(b.k, b.e) : b.k)}</span></span><button class="btn sm primary" data-ao="${i}">${tr("Turn on", "Activar")}</button></div>`
              )
              .join("")
          : `<p class="about-lead"><b>${tr("All set. Every email account is protected.", "Listo. Todas sus cuentas están protegidas.")}</b></p>`
      }</div>
      <button class="gate-btn primary-btn" type="button" id="ao-done">${turnedOn || !list.length ? tr("Done", "Listo") : tr("Not now", "Ahora no")}</button>
    </section></div>`;
    m.querySelectorAll("[data-ao]").forEach(btn => {
      btn.onclick = async () => {
        const b = list[+btn.dataset.ao];
        btn.disabled = true;
        try {
          if (b.k === "imap") {
            m.remove();
            return showOtherMail(b.e); // 47-other-mail.js
          }
          if (b.k === "outlook") return linkOutlook(b.e, !b.main);
          await linkGmail(b.e, !!b.main);
          turnedOn++;
          draw();
        } catch (e) {
          draw(e.message);
        }
      };
    });
    m.querySelector("#ao-done").onclick = () => {
      m.remove();
      if (turnedOn) {
        go("today");
        scanEmail();
      } else renderToday();
    };
  };
  document.body.appendChild(m);
  draw();
}

/* Tell the server about the person's choices. */
function syncAlwaysOnSpam() {
  myMailboxes()
    .filter(b => b.linked)
    .forEach(b =>
      serverPost({
        mode: "link",
        action: "settings",
        kind: b.k,
        email: b.e,
        spam: !!S.get("autoSpam", false)
      }).catch(() => {})
    );
}
function tellNotScam(it) {
  const b =
    (typeof boxOf === "function" && boxOf(it)) ||
    (typeof mainBoxEmail === "function" && mainBoxEmail(it.source)) ||
    "";
  if (b && linkedOn(it.source, b))
    serverPost({
      mode: "link",
      action: "not_scam",
      kind: it.source,
      email: String(b).toLowerCase(),
      sender: it.fromEmail
    }).catch(() => {});
}

setTimeout(() => {
  pickUpOutlookLink();
  refreshLinks().then(async () => {
    // Mailboxes the server protects come back on this device by themselves (42-new-device.js).
    if (typeof restoreLinkedBoxes === "function" && (await restoreLinkedBoxes())) return;
    if ((location.hash.slice(1) || "today") === "today" && !document.querySelector(".onb")) renderToday();
  });
}, 1200);
