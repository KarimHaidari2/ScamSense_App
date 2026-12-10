/*
 * ScamOwl · Owner dashboard (owner.html)
 * A private page for the ScamOwl owner: every person, their profile, danger alerts,
 * costs, services, and owner actions (block, email, send report, reset phone checks, notes).
 * Sign-in: Google (openid + email only). The ScamOwl server checks the email is an owner
 * (OWNER.EMAIL or Script Property OWNER_LOGINS) before it answers anything.
 * Add ?demo to the link to see it with made-up sample people.
 */
"use strict";

/* The Mahi Server's address. When the server moves (a new deployment), put the new address in
   CURRENT_SERVER_URL and the old one in OLD_SERVER_URLS; everything else follows. */
const CURRENT_SERVER_URL =
  "https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec";
const OLD_SERVER_URLS = [
  "https://script.google.com/macros/s/AKfycbwXjtRfbMG2_8y8R9Wje6ddxmZDuPMnsDsFfHlqjw5n_v1-_ey2I4B3URS8cw04QpYn/exec" // before the move to scamsensesupport@gmail.com (Nov 26, 2026)
].filter(u => u !== CURRENT_SERVER_URL);
const SERVER_URL =
  (() => {
    try {
      const u = JSON.parse(localStorage.getItem("ss_cfg") || "{}").mahiUrl || "";
      return OLD_SERVER_URLS.indexOf(u) >= 0 ? "" : u; // an old address: use the current one
    } catch (e) {
      return "";
    }
  })() || CURRENT_SERVER_URL;
// Phone alerts ask the server what's new using a saved address: keep it pointing at the current server.
if ("caches" in window)
  caches
    .open("ss-owner")
    .then(c =>
      c.match("device").then(
        r =>
          r &&
          r.json().then(d => {
            if (d && d.server && d.server !== SERVER_URL)
              c.put(
                "device",
                new Response(JSON.stringify(Object.assign(d, { server: SERVER_URL })), {
                  headers: { "Content-Type": "application/json" }
                })
              );
          })
      )
    )
    .catch(() => {});
const CLIENT_ID = "848599932394-4vcu5c7lgkdbmlculansl4ae6u76k0ug.apps.googleusercontent.com";
const DEMO = /[?&]demo\b/.test(location.search);
const MS_CLIENT_ID = "1187ff8b-fa16-43d4-acb6-788bb696c627";
const MS_LOGIN = "https://login.microsoftonline.com/common/oauth2/v2.0";
// Microsoft sends you back to the ScamOwl app's address (already allowed in Azure), which passes you on here.
const MS_REDIRECT = location.origin + location.pathname.replace(/owner\.html$/, "");
let provider = "ms"; // "ms" (Outlook) or "google"

const $ = id => document.getElementById(id);
const main = $("main");
const esc = s =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
const OWL = `<svg viewBox="0 0 120 130" aria-hidden="true"><polygon points="22,34 28,4 48,22" fill="#F5F5F2"/><polygon points="98,34 92,4 72,22" fill="#F5F5F2"/><rect x="20" y="14" width="80" height="108" rx="40" fill="#F5F5F2"/><path d="M30,70 C30,96 44,112 60,116 C76,112 90,96 90,70 Z" fill="#DADDE5"/><circle cx="45" cy="52" r="16" fill="#14213D"/><circle cx="75" cy="52" r="16" fill="#14213D"/><circle cx="45" cy="52" r="8.5" fill="#E0A93B"/><circle cx="75" cy="52" r="8.5" fill="#E0A93B"/><circle cx="45" cy="52" r="3.8" fill="#14213D"/><circle cx="75" cy="52" r="3.8" fill="#14213D"/><polygon points="54,70 66,70 60,82" fill="#E0A93B"/><polyline points="46,96 56,106 76,86" fill="none" stroke="#14213D" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
$("owl").innerHTML = OWL;

// Date of birth and where they live (from "About you" in the app).
const dobOf = u => {
  const v = String(u["Date of birth"] || "").replace(/^'/, "");
  const d = /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : v ? new Date(v).toISOString().slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "";
};
const ageOf = dob => {
  if (!dob) return "";
  const [y, m, d] = dob.split("-").map(Number);
  const t = new Date();
  return t.getFullYear() - y - (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d) ? 1 : 0);
};
const bornText = dob =>
  dob
    ? new Date(dob + "T12:00").toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric"
      }) + ` (age ${ageOf(dob)})`
    : "";
const placeOf = u =>
  [
    u.State,
    String(u.ZIP || "").replace(/^'/, ""),
    u.Country && u.Country !== "United States" ? u.Country : ""
  ]
    .filter(Boolean)
    .join(" ");

let token = "";
let data = null; // the overview
const people = {}; // person details, by user ID

/* ----- small helpers ----- */
function toast(m) {
  const t = $("toast");
  t.classList.remove("has-undo");
  t.textContent = m;
  t.classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("on"), 3500);
}
const name = u => [u["First name"], u["Last name"]].filter(Boolean).join(" ") || "(no name yet)";
const initials = u =>
  (
    ((u["First name"] || "")[0] || "") + ((u["Last name"] || "")[0] || "") ||
    (u.Email || "?")[0] ||
    "?"
  ).toUpperCase();
const yes = v => /^\s*(yes|y|true|blocked)\s*$/i.test(String(v || ""));
const ms = v => (v ? new Date(v).getTime() : 0);
function ago(v) {
  const t = ms(v);
  if (!t) return "never";
  const s = (Date.now() - t) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " hr ago";
  if (s < 86400 * 30) {
    const n = Math.round(s / 86400);
    return n + (n === 1 ? " day ago" : " days ago");
  }
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
const when = v =>
  ms(v)
    ? new Date(v).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      })
    : "—";
const needsFollow = u => /needs/i.test(String(u["Follow-up"] || ""));
function statusOf(u) {
  if (yes(u.Blocked)) return ["blocked", "Blocked"];
  if (needsFollow(u)) return ["follow", "Needs follow-up"];
  if (/quiet/i.test(String(u.Status || ""))) return ["quiet", "Quiet 7+ days"];
  return ["active", "Active"];
}
const chip = u => {
  const [c, t] = statusOf(u);
  // People who asked the ScamOwl team to be their helper (no family to call).
  const helps = /^yes/.test(String(u["Team helper"] || ""))
    ? `<span class="chip c-helper">We're their helper</span>`
    : "";
  // Their email is checked automatically every hour, even when they don't open the app.
  const auto = u._auto
    ? `<span class="chip c-active" title="ScamOwl checks their email every hour, even when they don't open the app">Email checked ${u._auto > 1 ? esc(ago(u._auto)) : "automatically"}</span>`
    : "";
  return `<span class="chip c-${c}">${c === "quiet" ? "App quiet 7+ days" : t}</span>${auto}${helps}`;
};

/* ----- talking to the server ----- */
/* This device's own random key. A new device must enter a code from email once (then trusted 90 days). */
function ownerDevice() {
  try {
    let d = localStorage.getItem("own_dev");
    if (!d) {
      const a = new Uint8Array(16);
      crypto.getRandomValues(a);
      d = Array.from(a, x => x.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("own_dev", d);
    }
    return d;
  } catch (e) {
    return "";
  }
}
function ownerDeviceName() {
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android phone"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows computer"
            : "computer";
  const app = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Safari\//.test(ua)
        ? "Safari"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : "browser";
  return kind + " · " + app;
}
/* Optional: the owner's real GPS spot for their own actions on the attack map (Shield → "Use my GPS").
   Only this device, only when switched on, rounded to about 1 km by the server, never on public pages. */
const GPS_KEY = "own_gps";
function gpsOn() {
  try {
    return localStorage.getItem(GPS_KEY) === "on";
  } catch (e) {
    return false;
  }
}
let gpsSpot = "";
function gpsRefresh(ask) {
  if (!navigator.geolocation || (!gpsOn() && !ask)) return Promise.resolve("");
  return new Promise(done =>
    navigator.geolocation.getCurrentPosition(
      p => {
        gpsSpot = p.coords.latitude.toFixed(3) + "," + p.coords.longitude.toFixed(3);
        done(gpsSpot);
      },
      () => done(""),
      { enableHighAccuracy: false, maximumAge: 10 * 60000, timeout: 10000 }
    )
  );
}
if (gpsOn()) gpsRefresh();
async function api(body) {
  if (DEMO) return demoApi(body);
  const r = await fetch(SERVER_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(
      Object.assign(
        { mode: "owner", dev: ownerDevice(), devName: ownerDeviceName() },
        gpsOn() && gpsSpot ? { _gps: gpsSpot } : {},
        provider === "ms" ? { mstoken: token } : { gtoken: token },
        body
      )
    )
  });
  const j = await r.json();
  if (j && j.needDevice && body.action === "device_send" && !j.error) return j;
  if (j && j.needDevice && body.action !== "device_check" && body.action !== "device_send") {
    showDeviceCode(j, j.sent ? "" : j.error || "");
    throw new Error("");
  }
  if (j && j.signin) {
    signOut(true);
    throw new Error(j.error);
  }
  if (j && j.needCode && body.action !== "join") {
    showCode(j.email, "");
    throw new Error("");
  }
  if (j && j.notOwner) {
    showNotOwner(j.email);
    throw new Error("");
  }
  if (j && j.pending) {
    showPending(j.email, j.error);
    throw new Error("");
  }
  if (!j || !j.ok) throw new Error((j && j.error) || "The server didn't answer.");
  return j;
}

/* ----- sign-in ----- */
function showSignIn(msg) {
  $("nav").hidden = true;
  $("who").innerHTML = "";
  main.innerHTML = `<section class="gate">
    <div class="gate-owl">${OWL}</div>
    <h1>ScamOwl Owner</h1>
    <p>This page is only for the ScamOwl owner. Sign in with your owner account.</p>
    ${msg ? `<p class="err">${esc(msg)}</p>` : ""}
    <button class="btn primary big" id="signinms">Sign in with Outlook (Microsoft)</button>
    <button class="btn big gbtn" id="signin">Sign in with Google</button>
    <p class="small"><a href="?demo">See it with sample data</a></p>
  </section>`;
  $("signin").onclick = signIn;
  $("signinms").onclick = signInMs;
}
// Not on the team yet: ask the owner for access (the owner approves and picks Admin or Viewer).
function showNotOwner(email) {
  $("nav").hidden = true;
  main.innerHTML = `<section class="gate">
    <div class="gate-owl">${OWL}</div>
    <h1>Ask to join the team</h1>
    <p>You're signed in as <b>${esc(email)}</b>, which isn't on the ScamOwl team yet. Ask the owner for access. You can't see anything until they approve you.</p>
    <label class="sr" for="reqnote">A note for the owner</label>
    <textarea id="reqnote" rows="3" maxlength="200" placeholder="Optional: who you are and why you need access"></textarea>
    <button class="btn primary big" id="reqgo">Ask for access</button>
    <p class="small"><button class="linkbtn" id="reqout">Use a different account</button></p>
  </section>`;
  $("reqout").onclick = () => signOut();
  $("reqgo").onclick = async () => {
    $("reqgo").disabled = true;
    try {
      await api({ action: "team_request", note: $("reqnote").value });
    } catch (e) {
      if (e.message) {
        toast(e.message);
        $("reqgo").disabled = false;
      }
    }
  };
}
function showPending(email, msg) {
  $("nav").hidden = true;
  main.innerHTML = `<section class="gate">
    <div class="gate-owl">${OWL}</div>
    <h1>Waiting for approval</h1>
    <p>${esc(msg || "Your request is waiting for the owner's approval.")}</p>
    <p class="muted">Signed in as <b>${esc(email)}</b>. You'll get an email when the owner answers, then come back here.</p>
    <button class="btn big" id="pendagain">Check again</button>
    <p class="small"><button class="linkbtn" id="pendout">Use a different account</button></p>
  </section>`;
  $("pendout").onclick = () => signOut();
  $("pendagain").onclick = () => location.reload();
}
function showCode(email, msg) {
  $("nav").hidden = true;
  main.innerHTML = `<section class="gate">
    <div class="gate-owl">${OWL}</div>
    <h1>Welcome to the team</h1>
    <p>You're signed in as <b>${esc(email)}</b>. Enter the 6-digit code from your invite email.</p>
    ${msg ? `<p class="err">${esc(msg)}</p>` : ""}
    <label class="sr" for="jcode">Invite code</label>
    <input id="jcode" class="codebox" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456">
    <button class="btn primary big" id="jgo">Join</button>
    <p class="small"><button class="linkbtn" id="jout">Use a different account</button></p>
  </section>`;
  $("jcode").focus();
  const go2 = async () => {
    const code = $("jcode").value.replace(/\D/g, "");
    if (code.length < 6) return $("jcode").focus();
    $("jgo").disabled = true;
    try {
      const r = await fetch(SERVER_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(
          Object.assign(
            { mode: "owner", action: "join", code, dev: ownerDevice() },
            provider === "ms" ? { mstoken: token } : { gtoken: token }
          )
        )
      });
      const j = await r.json();
      if (j && j.joined) return load();
      showCode(email, (j && j.error) || "That didn't work.");
    } catch (e) {
      showCode(email, "Couldn't reach the server. Try again.");
    }
  };
  $("jgo").onclick = go2;
  $("jcode").onkeydown = e => {
    if (e.key === "Enter") go2();
  };
  $("jout").onclick = () => signOut();
}
/* A new device: "We sent a code to sc•••@gmail.com". */
function showDeviceCode(info, msg) {
  $("nav").hidden = true;
  main.innerHTML = `<section class="gate">
    <div class="gate-owl">${OWL}</div>
    <h1>New device</h1>
    <p>You're signed in as <b>${esc(info.email)}</b>. For your safety, this device needs a code once.</p>
    <p>We sent a 6-digit code to <b>${esc(info.sentTo)}</b>.</p>
    ${msg ? `<p class="err">${esc(msg)}</p>` : ""}
    <label class="sr" for="dcode">Code from the email</label>
    <input id="dcode" class="codebox" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456">
    <button class="btn primary big" id="dgo">Continue</button>
    <p class="small"><button class="linkbtn" id="dagain">Send a new code</button> · <button class="linkbtn" id="dout">Use a different account</button></p>
  </section>`;
  $("dcode").focus();
  const go2 = async () => {
    const code = $("dcode").value.replace(/\D/g, "");
    if (code.length < 6) return $("dcode").focus();
    $("dgo").disabled = true;
    try {
      const j = await api({ action: "device_check", code });
      if (j.trusted) return load();
    } catch (e) {
      return showDeviceCode(info, e.message || "That didn't work.");
    }
  };
  $("dgo").onclick = go2;
  $("dcode").oninput = () => $("dcode").value.replace(/\D/g, "").length === 6 && go2();
  $("dcode").onkeydown = e => {
    if (e.key === "Enter") go2();
  };
  $("dagain").onclick = async () => {
    $("dagain").disabled = true;
    try {
      const j = await api({ action: "device_send" });
      toast(j.sent ? "A new code is on its way." : "Please wait a minute, then ask again.");
    } catch (e) {
      if (e.message) return showDeviceCode(info, e.message);
    }
    $("dagain").disabled = false;
  };
  $("dout").onclick = () => signOut();
}
function signIn() {
  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    toast("Google sign-in is still loading. Try again in a moment.");
    return;
  }
  const tc = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: "openid email",
    callback: r => {
      if (!r || !r.access_token) return toast("Sign-in didn't finish.");
      saveToken("google", r.access_token, r.expires_in);
      load();
    }
  });
  tc.requestAccessToken({ prompt: "" });
}
function saveToken(p, t, sec) {
  provider = p;
  token = t;
  try {
    sessionStorage.setItem("own_t", JSON.stringify({ p, t, exp: Date.now() + (sec || 3600) * 1000 - 60000 }));
  } catch (e) {}
}
/* Microsoft (Outlook) sign-in, the secure way for web pages (PKCE). Only asks who you are. */
const b64url = buf =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const rnd = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function signInMs() {
  const verifier = rnd(48),
    state = rnd(16);
  sessionStorage.setItem("own_pkce", JSON.stringify({ verifier, state }));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  location.href =
    MS_LOGIN +
    "/authorize?" +
    new URLSearchParams({
      client_id: MS_CLIENT_ID,
      response_type: "code",
      redirect_uri: MS_REDIRECT,
      response_mode: "query",
      scope: "openid User.Read",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
      login_hint: "scamsense.karim@outlook.com"
    });
}
async function finishMs() {
  const q = new URLSearchParams(location.search);
  if (!q.has("code") && !q.has("error")) return false;
  const saved = JSON.parse(sessionStorage.getItem("own_pkce") || "null");
  sessionStorage.removeItem("own_pkce");
  history.replaceState(null, "", location.pathname + location.hash);
  if (q.has("error")) {
    showSignIn(q.get("error_description") || "Microsoft sign-in was cancelled.");
    return true;
  }
  if (!saved || saved.state !== q.get("state")) {
    showSignIn("That sign-in didn't match. Please try again.");
    return true;
  }
  try {
    const r = await fetch(MS_LOGIN + "/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: MS_CLIENT_ID,
        scope: "openid User.Read",
        grant_type: "authorization_code",
        code: q.get("code"),
        redirect_uri: MS_REDIRECT,
        code_verifier: saved.verifier
      })
    });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token)
      throw new Error(
        j.error_description ? j.error_description.split("\r\n")[0] : "Microsoft sign-in failed."
      );
    saveToken("ms", j.access_token, j.expires_in);
    load();
  } catch (e) {
    showSignIn(e.message);
  }
  return true;
}
/* Forget which screen was open, so the next sign-in starts on Home. */
function clearScreen() {
  try {
    history.replaceState(null, "", location.pathname + location.search);
  } catch (e) {}
}
function signOut(expired) {
  token = "";
  data = null;
  sec = null;
  cacheClear();
  clearScreen();
  try {
    sessionStorage.removeItem("own_t");
  } catch (e) {}
  showSignIn(expired ? "Your sign-in ended. Please sign in again." : "");
}

/* ----- loading ----- */
// Speed: the last overview and Shield data are kept on this device (for 12 hours, cleared on sign-out),
// so every page opens instantly and the newest data replaces it a moment later.
const OWN_CACHE = "own_cache";
function cacheGet(k) {
  try {
    const c = JSON.parse(localStorage.getItem(OWN_CACHE + "_" + k) || "null");
    return c && Date.now() - c.t < 12 * 36e5 ? c.d : null;
  } catch (e) {
    return null;
  }
}
function cachePut(k, d) {
  if (DEMO) return;
  try {
    localStorage.setItem(OWN_CACHE + "_" + k, JSON.stringify({ t: Date.now(), d }));
  } catch (e) {}
}
function cacheClear() {
  try {
    Object.keys(localStorage)
      .filter(k => k.indexOf(OWN_CACHE) === 0)
      .forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}
function applyOverview() {
  Object.keys(people).forEach(k => delete people[k]); // so a person's page shows their newest details
  $("nav").hidden = false;
  $("teamtab").hidden = data.role !== "owner";
  document.body.dataset.role = data.role || "owner";
  $("who").innerHTML =
    `${DEMO ? `<span class="chip c-quiet">Sample data</span><a class="exitdemo" href="owner.html">Exit sample · Sign in</a>` : ""}<span class="email">${esc(data.owner)} · ${esc({ owner: "Owner", admin: "Admin", viewer: "Viewer" }[data.role || "owner"])}</span><button class="iconbtn" id="refresh" aria-label="Refresh" title="Refresh"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4"/></svg></button>${DEMO ? "" : `<button class="linkbtn" id="signout">Sign out</button>`}`;
  $("refresh").onclick = () => load();
  if ($("signout")) $("signout").onclick = () => signOut();
  const open = data.users.filter(needsFollow).length;
  $("alertbadge").hidden = !open;
  $("alertbadge").textContent = open;
  setCaseBadge(data.support);
}
async function load(quiet) {
  // Open right away with what this device saw last time.
  let fromCache = false;
  if (!data && !DEMO) {
    const c = cacheGet("overview");
    if (c) {
      data = c;
      if (!sec) sec = cacheGet("security");
      applyOverview();
      route();
      fromCache = true;
    }
  }
  if (!quiet && !fromCache) main.innerHTML = `<p class="loading">Loading…</p>`;
  try {
    const fresh = await api({ action: "overview" });
    const changed = !fromCache || JSON.stringify(fresh) !== JSON.stringify(data);
    data = fresh;
    cachePut("overview", data);
    applyOverview();
    // Opened from a "New case" email link before signing in? Go to that case now.
    let back = "";
    try {
      back = sessionStorage.getItem("own_hash") || "";
      sessionStorage.removeItem("own_hash");
    } catch (e) {}
    if (back && !location.hash) return go(back.slice(1));
    const tab = (location.hash.slice(1) || "overview").split("/")[0];
    // Pages that live on the overview data redraw only if something changed (and not while typing).
    if (!fromCache || (changed && !/^(security|live|cases|case|person)$/.test(tab) && !typingNow())) route();
    if (!caseSeen) watchCases();
    // Get the Shield page ready in the background, so it opens instantly.
    if (!sec || fromCache)
      setTimeout(async () => {
        try {
          const s2 = await api({ action: "security" });
          sec = s2;
          cachePut("security", sec);
          setSecBadge(sec);
          if (onShield()) drawSecurity();
        } catch (e) {}
      }, 300);
  } catch (e) {
    if ((token || DEMO) && e.message && !main.querySelector(".gate") && !fromCache)
      main.innerHTML = `<p class="err pad">${esc(e.message)}</p>`;
  }
}
const typingNow = () => {
  const a = document.activeElement;
  return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && main.contains(a));
};

/* ----- navigation ----- */
function go(hash) {
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
}
// Back, one step at a time (the iPhone home-screen app has no browser Back button).
const navStack = [];
function stepBack() {
  if (navStack.length > 1) {
    navStack.pop();
    go(navStack[navStack.length - 1]);
    return;
  }
  const tab = (location.hash.slice(1) || "overview").split("/")[0];
  go(tab === "case" ? "cases" : tab === "person" ? "people" : "overview");
}
$("hback").onclick = stepBack;
addEventListener("hashchange", route);
document.querySelectorAll("#nav button").forEach(b => (b.onclick = () => go(b.dataset.tab)));
function route() {
  if (!data) return;
  const h = location.hash.slice(1) || "overview";
  const [tab, arg] = h.split("/");
  if (navStack[navStack.length - 2] === h) navStack.pop();
  else if (navStack[navStack.length - 1] !== h) navStack.push(h);
  if (navStack.length > 60) navStack.shift();
  $("hback").hidden = h === "overview" && navStack.length < 2;
  document
    .querySelectorAll("#nav button")
    .forEach(b =>
      b.dataset.tab === (tab === "person" ? "people" : tab === "case" ? "cases" : tab)
        ? b.setAttribute("aria-current", "page")
        : b.removeAttribute("aria-current")
    );
  (
    ({
      overview,
      people: peopleTab,
      person: personPage,
      alerts: alertsTab,
      cases: casesTab,
      case: casePage,
      costs: costsTab,
      log: logTab,
      security: securityTab,
      live: liveTab,
      radar: radarTab,
      team: teamTab
    })[tab] || overview
  )(decodeURIComponent(arg || ""));
  main.focus({ preventScroll: true });
  scrollTo(0, 0);
}
function bindOpen(root) {
  (root || main)
    .querySelectorAll("[data-uid]")
    .forEach(el => (el.onclick = () => go("person/" + el.dataset.uid)));
}

/* ----- What ScamOwl checked, for every kind of thing (emails, texts, calls, ...) ----- */
const KINDS = [
  ["email", "📧", "Emails"],
  ["text", "💬", "Text messages"],
  ["call", "📞", "Phone calls"],
  ["web", "🌐", "Websites, links, crypto"],
  ["pay", "✋", "Payments paused"],
  ["leak", "🛡️", "Email leak checks"],
  ["phone", "📱", "Phone number checks"],
  ["scammed", "🚨", '"I was scammed"']
];
function kindOf(r) {
  const w = String(r.What || ""),
    c = String(r.Channel || "").toLowerCase();
  if (/Scanned email/.test(w)) return "email";
  if (/leak/i.test(w)) return "leak";
  if (/phone number/i.test(w)) return "phone";
  if (/Pause/.test(w)) return "pay";
  if (/scammed/.test(w)) return "scammed";
  if (/Checked something/.test(w))
    return c === "call" ? "call" : c === "text" ? "text" : c === "email" ? "email" : "web";
  return "";
}
function kindStats(rows) {
  const st = {};
  KINDS.forEach(([k]) => (st[k] = { n: 0, bad: 0 }));
  rows.forEach(r => {
    const k = kindOf(r);
    if (!k) return;
    const res = String(r.Result || "");
    if (/Scanned email/.test(r.What)) {
      const m = res.match(/(\d+) emails, (\d+) scams/);
      st.email.n += m ? +m[1] : 0;
      st.email.bad += m ? +m[2] : 0;
      return;
    }
    st[k].n++;
    if (res === "scam" || /[1-9]\d* leaks|public|already paid/.test(res + " " + r.What)) st[k].bad++;
  });
  return st;
}
// Each box opens the list behind its number: who, when, and the result.
const kindRows = {};
let kindSeq = 0;
function kindsHTML(rows, title) {
  const st = kindStats(rows);
  const id = "k" + ++kindSeq;
  kindRows[id] = rows;
  return `<section class="card" data-kinds="${id}"><h2>${title}</h2><p class="muted small">Tap a box to see who, when, and what ScamOwl found.</p><div class="kinds">${KINDS.map(
    ([k, icon, label]) => {
      const x = st[k];
      const badWord =
        k === "leak"
          ? "found leaks"
          : k === "phone"
            ? "info public"
            : k === "pay"
              ? "already paid"
              : k === "scammed"
                ? ""
                : "scams";
      return `<button class="kind${x.n ? "" : " zero"}" data-kind="${k}" aria-expanded="false" ${x.n ? "" : "disabled"}><span class="ki" aria-hidden="true">${icon}</span><b>${x.n}</b><span>${label}</span>${x.bad && badWord ? `<small class="r-scam">${x.bad} ${x.bad === 1 && badWord === "scams" ? "scam" : badWord}</small>` : `<small>&nbsp;</small>`}</button>`;
    }
  ).join("")}</div><div class="kinddetail" hidden></div></section>`;
}
main.addEventListener("click", e => {
  const b = e.target.closest("[data-kind]");
  if (!b) return;
  const sec = b.closest("[data-kinds]");
  const box = sec.querySelector(".kinddetail");
  const k = b.dataset.kind;
  const open = b.getAttribute("aria-expanded") === "true";
  sec.querySelectorAll("[data-kind]").forEach(x => x.setAttribute("aria-expanded", "false"));
  if (open) {
    box.hidden = true;
    return;
  }
  b.setAttribute("aria-expanded", "true");
  const label = (KINDS.find(x => x[0] === k) || [])[2] || "";
  const list = (kindRows[sec.dataset.kinds] || [])
    .filter(r => kindOf(r) === k)
    .sort((x, y) => ms(y.Time) - ms(x.Time));
  box.hidden = false;
  box.innerHTML = `<h3>${esc(label)} <small class="muted">${list.length}</small></h3>
    ${feed(list.slice(0, 100), true)}
    <p class="muted small">ScamOwl never stores the message, email, phone number, or call itself, only what kind it was and what ScamOwl found. To see the actual message, ask the person to share it in a case.</p>`;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

/* ----- Charts ----- */
function barChart(title, rows, note) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  const total = rows.reduce((n, r) => n + r[1], 0);
  return `<section class="card"><h2>${title}</h2><div class="bars" role="list">${rows
    .map(
      ([label, n, color]) =>
        `<div class="brow" role="listitem"><span class="bl">${label}</span><span class="bt"><i style="width:${Math.round((n / max) * 100)}%;background:${color}"></i></span><b>${n}</b><small>${total ? Math.round((n / total) * 100) : 0}%</small></div>`
    )
    .join("")}</div>${note ? `<p class="muted small">${note}</p>` : ""}</section>`;
}
function connectChart(U) {
  const g = u => /connected/i.test(String(u.Gmail || "")) && !/disconnected/i.test(String(u.Gmail || ""));
  const o = u => /connected/i.test(String(u.Outlook || "")) && !/disconnected/i.test(String(u.Outlook || ""));
  const x = u =>
    /connected/i.test(String(u["Other email"] || "")) &&
    !/disconnected/i.test(String(u["Other email"] || ""));
  return barChart(
    "How people connect their email",
    [
      ["Gmail", U.filter(u => g(u) && !o(u)).length, "#4285F4"],
      ["Outlook", U.filter(u => o(u) && !g(u)).length, "#0078D4"],
      ["Both", U.filter(u => g(u) && o(u)).length, "#14213D"],
      ["iCloud, Yahoo, other", U.filter(x).length, "#7A5AF8"],
      ["Not connected yet", U.filter(u => !g(u) && !o(u) && !x(u)).length, "#9AA4B8"]
    ],
    `${U.length} people in total. iCloud/Yahoo also counts people who connected Gmail or Outlook too.`
  );
}
function checksChart(rows) {
  const st = kindStats(rows);
  const colors = {
    email: "#14213D",
    text: "#C8932A",
    call: "#B42318",
    web: "#1D63C9",
    pay: "#9A5B00",
    leak: "#1F7A3E",
    phone: "#6B3FD4",
    scammed: "#E2553F"
  };
  return barChart(
    "What people check",
    KINDS.map(([k, , label]) => [
      label,
      k === "email" ? rows.filter(r => kindOf(r) === "email").length : st[k].n,
      colors[k]
    ]),
    "From recent activity. Emails = email scans and email checks."
  );
}

/* ----- Overview ----- */
function overview() {
  const U = data.users;
  const week = Date.now() - 7 * 864e5;
  const active = U.filter(u => ms(u["Last active"]) >= week).length;
  const fresh = U.filter(u => ms(u["First seen"]) >= week);
  const scams = U.reduce((n, u) => n + (+u["Scams caught"] || 0), 0);
  const scanned = U.reduce((n, u) => n + (+u["Emails scanned"] || 0), 0);
  const attention = U.filter(u => needsFollow(u) || yes(u.Blocked));
  const stat = (n, label, sub) =>
    `<div class="stat"><b>${n}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ""}</div>`;
  main.innerHTML = `<h1>Overview</h1>
  <div class="stats">
    ${stat(U.length, "People", `${U.filter(u => u["Email verified"] === "yes").length} with a confirmed email`)}
    ${stat(active, "Active this week", `${fresh.length} new this week`)}
    ${stat(scams, "Scams caught", `${scanned.toLocaleString()} emails scanned`)}
    ${stat(data.alerts.length, "Danger alerts", `${U.filter(needsFollow).length} need follow-up`)}
  </div>
  ${data.support && data.support.open ? `<section class="card ${data.support.urgent ? "warn" : ""}"><h2>Open cases</h2><p>${data.support.open} open${data.support.urgent ? ` · <b>${data.support.urgent} urgent</b>` : ""}${data.support.unread ? ` · ${data.support.unread} waiting for your answer` : ""}</p><button class="btn primary" data-go="cases">Open cases</button></section>` : ""}
  ${(() => {
    const asks = (data.team || []).filter(m => m.status === "requested");
    return asks.length
      ? `<section class="card warn"><h2>Team requests</h2><p>${asks.map(m => esc(m.email)).join(", ")} ${asks.length === 1 ? "is" : "are"} asking to join the team.</p><button class="btn primary" data-go="team">Review</button></section>`
      : "";
  })()}
  ${attention.length ? `<section class="card warn"><h2>Needs your attention</h2>${list(attention)}</section>` : ""}
  <div class="cols">${connectChart(U)}${checksChart(data.activity)}</div>
  ${kindsHTML(data.activity, "What people checked (recent activity)")}
  <div class="cols">
    <section class="card"><h2>Newest people</h2>${list(
      U.slice()
        .sort((a, b) => ms(b["First seen"]) - ms(a["First seen"]))
        .slice(0, 6),
      "First seen"
    )}
      <button class="linkbtn" data-go="people">See everyone</button></section>
    <section class="card"><h2>Latest activity</h2>${feed(data.activity.slice(0, 12), true)}</section>
  </div>`;
  bindOpen();
  main.querySelectorAll("[data-go]").forEach(b => (b.onclick = () => go(b.dataset.go)));
  // Fold the long sections into rows with a short status (opened ones are remembered).
  const last = data.activity[0];
  foldCards("ss_home_open", {}, t =>
    t === "Newest people"
      ? fresh.length + " new this week"
      : t === "Latest activity"
        ? last
          ? "last " + ago(last.Time)
          : "Nothing yet"
        : /checked/i.test(t)
          ? data.activity.length + " recent"
          : ""
  );
}
function list(us, dateCol) {
  if (!us.length) return `<p class="muted">Nobody here.</p>`;
  return `<ul class="plist">${us
    .map(
      u =>
        `<li><button data-uid="${esc(u["User ID"])}"><span class="av">${esc(initials(u))}</span><span class="pl"><b>${esc(name(u))}</b><span>${esc(u.Email || "no email yet")}${u.Email && u["Email verified"] !== "yes" ? " · not confirmed" : ""}${placeOf(u) ? " · " + esc(placeOf(u)) : ""}${dobOf(u) ? " · age " + ageOf(dobOf(u)) : ""}</span></span><span class="pr">${chip(u)}<small>${dateCol === "First seen" ? "joined " + ago(u["First seen"]) : ago(u["Last active"])}</small></span></button></li>`
    )
    .join("")}</ul>`;
}
const WHAT_ICON = w =>
  /scam/i.test(w)
    ? "🚨"
    : /pay/i.test(w)
      ? "✋"
      : /connect/i.test(w)
        ? "🔗"
        : /leak/i.test(w)
          ? "🛡️"
          : /phone/i.test(w)
            ? "📱"
            : /scan/i.test(w)
              ? "📬"
              : /block/i.test(w)
                ? "⛔"
                : "🔍";
function feed(rows, withName) {
  if (!rows.length) return `<p class="muted">Nothing yet.</p>`;
  const users = {};
  data.users.forEach(u =>
    [u["User ID"]].concat(String(u.Devices || "").split(/\s+/)).forEach(id => id && (users[id] = u))
  );
  const tone = res =>
    res === "scam" || /\b[1-9]\d* scams?\b/.test(res)
      ? "scam"
      : res === "warn" || /\b[1-9]\d* leaks?\b|public/.test(res)
        ? "warn"
        : res === "safe" || /\b0 leaks\b|nothing confirmed/.test(res)
          ? "ok"
          : "";
  return `<ul class="feed">${rows
    .map(r => {
      const u = users[r["User ID"]];
      const res = String(r.Result || "");
      const bits = [
        r.Channel ? esc(r.Channel) : "",
        res ? `<span class="r-${tone(res)}">${esc(res === "warn" ? "be careful" : res)}</span>` : "",
        r["Scam type"] ? esc(r["Scam type"]) : ""
      ].filter(Boolean);
      const who = withName
        ? `${u ? `<a href="#person/${encodeURIComponent(u["User ID"])}">${esc(name(u))}</a>` : esc(r.Name || "")} · ${ago(r.Time)}`
        : when(r.Time);
      return `<li><span class="fi" aria-hidden="true">${WHAT_ICON(r.What || "")}</span><span class="fl"><span><b>${esc(r.What)}</b>${bits.length ? " · " + bits.join(" · ") : ""}</span><small>${who}</small></span></li>`;
    })
    .join("")}</ul>`;
}

/* ----- People ----- */
let pf = { q: "", f: "all" };
function peopleTab() {
  main.innerHTML = `<h1>People <small>${data.users.length}</small></h1>
  <div class="tools"><label class="sr" for="q">Search people</label><input id="q" type="search" placeholder="Search by name or email" value="${esc(pf.q)}" autocomplete="off">
  <div class="seg" role="group" aria-label="Show">${[
    ["all", "All"],
    ["active", "Active"],
    ["quiet", "Quiet"],
    ["follow", "Follow-up"],
    ["blocked", "Blocked"]
  ]
    .map(([k, t]) => `<button data-f="${k}" aria-pressed="${pf.f === k}">${t}</button>`)
    .join("")}</div></div>
  <section class="card" id="plist"></section>`;
  const draw = () => {
    const q = pf.q.toLowerCase();
    const us = data.users
      .filter(u => !q || (name(u) + " " + (u.Email || "")).toLowerCase().includes(q))
      .filter(u => pf.f === "all" || statusOf(u)[0] === pf.f)
      .sort((a, b) => ms(b["Last active"]) - ms(a["Last active"]));
    $("plist").innerHTML = list(us);
    bindOpen($("plist"));
  };
  $("q").oninput = e => {
    pf.q = e.target.value;
    draw();
  };
  main.querySelectorAll("[data-f]").forEach(
    b =>
      (b.onclick = () => {
        pf.f = b.dataset.f;
        main.querySelectorAll("[data-f]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        draw();
      })
  );
  draw();
}

/* ----- One person: their profile, like a document ----- */
async function personPage(uid) {
  const base = data.users.find(u => u["User ID"] === uid);
  // Show what we have right away, then always ask the server for their newest details.
  if (people[uid]) drawPerson(people[uid]);
  else if (base) {
    // First visit: draw what the list already knows right away; their activity fills in a moment later.
    drawPerson({
      person: base,
      activity: [],
      alerts: [],
      phoneChecksUsed: "…",
      phoneChecksMax: "…",
      preview: true
    });
    const h = main.querySelector(".doc-head h1");
    if (h) h.insertAdjacentHTML("afterend", `<p class="livemark" id="pupd">Getting the newest details…</p>`);
  } else {
    main.innerHTML = `<button class="back" id="back">‹ People</button><p class="loading">Loading ${esc(base ? name(base) : "")}…</p>`;
    $("back").onclick = () => go("people");
  }
  try {
    const fresh = await api({ action: "person", uid });
    if (location.hash !== "#person/" + uid) return; // they moved on
    const changed = JSON.stringify(fresh) !== JSON.stringify(people[uid]);
    people[uid] = fresh;
    if (changed) {
      const note = $("note");
      const typing = note && document.activeElement === note ? note.value : null;
      drawPerson(fresh);
      if (typing !== null && $("note")) $("note").value = typing;
    }
  } catch (e) {
    if ($("pupd")) $("pupd").textContent = "Couldn't get the newest details: " + e.message;
    else if (!people[uid]) main.insertAdjacentHTML("beforeend", `<p class="err">${esc(e.message)}</p>`);
  }
}
/* "yes | (918) 555-0100 | morning" → "Yes · call (918) 555-0100 · mornings" with a tap-to-call link. */
function teamHelperText(u) {
  const p = String(u["Team helper"] || "").split(" | ");
  if (p[0] !== "yes") return "";
  const phone = p[1] && /^\+?[\d\s().-]{7,}$/.test(p[1]) ? p[1] : "";
  const when = { morning: "mornings", afternoon: "afternoons", evening: "evenings" }[p[2]] || "";
  return (
    "<b>Yes</b>" +
    (phone
      ? ` · <a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">call ${esc(phone)}</a>`
      : " · reach them in the app") +
    (when ? " · " + when : "")
  );
}
function drawPerson(d) {
  const u = d.person;
  const uid = u["User ID"];
  const row = (k, v) => `<div class="kv"><span>${k}</span><b>${v || "—"}</b></div>`;
  const devices = [uid].concat(String(u.Devices || "").split(/\s+/)).filter(Boolean);
  const family = String(u["Trusted people"] || "")
    .split("\n")
    .filter(Boolean);
  const blocked = yes(u.Blocked);
  main.innerHTML = `<button class="back" id="back">‹ People</button>
  <article class="doc">
    <header class="doc-head">
      <span class="av big">${esc(initials(u))}</span>
      <div><h1>${esc(name(u))}</h1><p>${esc(u.Email || "No email yet")} ${u["Email verified"] === "yes" ? `<span class="chip c-active">confirmed</span>` : u.Email ? `<span class="chip c-quiet">not confirmed</span>` : ""} ${chip(u)}</p>
      <p class="muted small">${dobOf(u) ? "Born " + esc(bornText(dobOf(u))) + " · " : ""}${placeOf(u) ? "Lives in " + esc(placeOf(u)) + (u.Country === "United States" ? ", United States" : "") + " · " : ""}Joined ${when(u["First seen"])} · last active ${ago(u["Last active"])}</p>
      ${!u["First name"] || !dobOf(u) ? `<p class="muted small">Hasn't filled in "About you" yet. The app asks them the next time they open it.</p>` : ""}</div>
    </header>

    <div class="actions"${data.role === "viewer" ? " hidden" : ""}>
      <button class="btn" data-act="email" ${u["Email verified"] === "yes" ? "" : "disabled"}>Email ${esc(u["First name"] || "them")}</button>
      <button class="btn" data-act="send_report" ${u["Email verified"] === "yes" ? "" : "disabled"}>Send today's report</button>
      <button class="btn" data-act="reset_phone">Reset phone checks</button>
      ${needsFollow(u) ? `<button class="btn" data-act="followup_done">Mark follow-up done</button>` : ""}
      <button class="btn ${blocked ? "" : "danger"}" data-act="${blocked ? "unblock" : "block"}">${blocked ? "Unblock" : "Block"}</button>
      <button class="btn" id="print">Print / save as PDF</button>
      ${data.role === "owner" ? `<button class="btn danger" id="delopen">Delete account…</button>` : ""}
    </div>
    <div id="delbox" hidden class="card compose warn">
      <h2>Delete ${esc(name(u))}'s account for good?</h2>
      <p class="small">This removes their account, activity, help cases and sign-ins, and stops automatic email checking. Every device they use is signed out. It can't be undone.</p>
      <label class="chk"><input type="checkbox" id="delban" checked> Also stop ${u.Email ? esc(u.Email) + " and their" : "their"} ${devices.length === 1 ? "device" : devices.length + " devices"} from ever making a ScamOwl account again</label>
      <label for="delconf">Type DELETE to confirm</label><input id="delconf" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="DELETE">
      <div class="row"><button class="btn danger" id="delgo">Delete forever</button><button class="btn" id="delcancel">Cancel</button></div>
      <p class="muted small">To let a blocked person back later, delete their row in the "Removed accounts" sheet.</p>
    </div>
    <div id="compose" hidden class="card compose">
      <label for="esub">Subject</label><input id="esub" value="A message from ScamOwl">
      <label for="ebody">Message</label><textarea id="ebody" rows="5" placeholder="Hi ${esc(u["First name"] || "")}, …"></textarea>
      <div class="row"><button class="btn primary" id="esend">Send email</button><button class="btn" id="ecancel">Cancel</button></div>
      <p class="muted small">It goes to ${esc(u.Email || "")}. Replies come to your owner email.</p>
    </div>

    ${kindsHTML(d.activity, "What ScamOwl checked for " + esc(u["First name"] || "them"))}
    <div class="stats four">
      <div class="stat"><b>${+u["Emails scanned"] || 0}</b><span>Emails scanned</span></div>
      <div class="stat"><b>${+u["Scams caught"] || 0}</b><span>Scams caught</span></div>
      <div class="stat"><b>${+u.Checks || 0}</b><span>Checks</span></div>
      <div class="stat"><b>${d.phoneChecksUsed} / ${d.phoneChecksMax}</b><span>Phone checks this month</span></div>
    </div>

    <div class="cols">
      <section class="card"><h2>Account</h2>
        ${row("First name", esc(u["First name"]))}${row("Last name", esc(u["Last name"]))}
        ${row("Date of birth", esc(bornText(dobOf(u))))}
        ${row("Country", esc(u.Country))}${row("State", esc(u.State))}${row("ZIP", esc(String(u.ZIP || "").replace(/^'/, "")))}
        ${row("Email", esc(u.Email) + (u.Email ? (u["Email verified"] === "yes" ? " (confirmed)" : " (not confirmed)") : ""))}
        ${row("Signs in with", esc(u["Signs in with"]))}
        ${row("Joined", u["First seen"] ? when(u["First seen"]) : "")}${row("Last active", u["Last active"] ? ago(u["Last active"]) : "")}
        ${row("ScamOwl as helper", teamHelperText(u))}
        ${row("Gmail", esc(u.Gmail))}${row("Outlook", esc(u.Outlook))}${u["Other email"] ? row("iCloud, Yahoo, other", esc(u["Other email"])) : ""}${row("Language", esc(u.Language))}
        ${row("Daily report email", esc(u["Daily report"]))}${row("Danger alerts", esc(u["Danger alerts"]))}
        ${row("Devices", devices.length + (devices.length === 1 ? " device" : " devices"))}${row("Follow-up", esc(u["Follow-up"]))}
        ${row("User ID", `<code>${esc(uid)}</code>`)}
      </section>
      <section class="card"><h2>Trusted people</h2>
        ${family.length ? `<ul class="fam">${family.map(f => `<li>${esc(f)}</li>`).join("")}</ul>` : `<p class="muted">None added.</p>`}
        <h2 class="mt">Your notes</h2>
        <label class="sr" for="note">Your notes about this person</label>
        <textarea id="note" rows="4" placeholder="Only you see this. For example: called on Nov 20, all good.">${esc(u["Owner notes"] || "")}</textarea>
        ${data.role === "viewer" ? "" : `<button class="btn" id="savenote">Save note</button>`}
      </section>
    </div>

    ${d.alerts.length ? `<section class="card warn"><h2>Danger alerts</h2><ul class="feed">${d.alerts.map(a => `<li><span class="fi" aria-hidden="true">🚨</span><span class="fl"><b>${esc(a["What happened"])}</b><small>${when(a.Time)}${a["Emailed to"] ? " · emailed " + esc(a["Emailed to"]) : ""}</small></span></li>`).join("")}</ul></section>` : ""}

    <section class="card"><h2>Activity <small>${d.activity.length}</small></h2>${feed(d.activity, false)}</section>
    <p class="muted small">ScamOwl keeps only what happened (like "text message: scam"), never anyone's messages.</p>
  </article>`;
  $("back").onclick = () => go("people");
  $("print").onclick = () => print();
  const compose = $("compose");
  main.querySelectorAll("[data-act]").forEach(
    b =>
      (b.onclick = () => {
        const a = b.dataset.act;
        if (a === "email") {
          compose.hidden = false;
          $("ebody").focus();
          return;
        }
        if (
          a === "block" &&
          !confirmBox(`Block ${name(u)}? ScamOwl will stop working for them until you unblock.`, b)
        )
          return;
        act(uid, { action: a }, b);
      })
  );
  $("ecancel").onclick = () => (compose.hidden = true);
  if ($("delopen")) {
    $("delopen").onclick = () => {
      $("delbox").hidden = false;
      $("delconf").focus();
    };
    $("delcancel").onclick = () => ($("delbox").hidden = true);
    $("delgo").onclick = async () => {
      const btn = $("delgo");
      if ($("delconf").value.trim().toUpperCase() !== "DELETE") return toast("Type DELETE first.");
      btn.disabled = true;
      btn.textContent = "Deleting…";
      try {
        const j = await api({ action: "delete", uid, confirm: "DELETE", ban: $("delban").checked });
        toast(j.done || "Deleted.");
        delete people[uid];
        data.users = data.users.filter(x => x["User ID"] !== uid);
        go("people");
      } catch (e) {
        toast(e.message);
        btn.disabled = false;
        btn.textContent = "Delete forever";
      }
    };
  }
  $("esend").onclick = () =>
    act(uid, { action: "email", subject: $("esub").value, body: $("ebody").value }, $("esend"));
  if ($("savenote"))
    $("savenote").onclick = () => act(uid, { action: "note", note: $("note").value }, $("savenote"));
}
// A second tap confirms (no browser pop-ups).
function confirmBox(msg, btn) {
  if (btn.dataset.sure) return true;
  btn.dataset.sure = "1";
  btn.textContent = "Tap again to confirm";
  toast(msg);
  setTimeout(() => {
    delete btn.dataset.sure;
    btn.textContent = "Block";
  }, 5000);
  return false;
}
async function act(uid, body, btn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Working…";
  try {
    const j = await api(Object.assign({ uid }, body));
    toast(j.done || "Done");
    people[uid] = j;
    const i = data.users.findIndex(u => u["User ID"] === uid);
    if (i >= 0) data.users[i] = Object.assign({}, data.users[i], j.person);
    drawPerson(j);
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
    btn.textContent = old;
  }
}

/* ----- Alerts ----- */
function alertsTab() {
  const follow = data.users.filter(needsFollow);
  main.innerHTML = `<h1>Danger alerts</h1>
  <p class="muted">When someone says they were scammed or already paid, ScamOwl emails you and their trusted people right away. Reach out, then tap the person and press <b>Mark follow-up done</b> (closing their case in Cases does it too).</p>
  ${follow.length ? `<section class="card warn"><h2>Needs follow-up</h2>${list(follow)}</section>` : `<section class="card ok"><p>Nobody needs follow-up right now.</p></section>`}
  <section class="card"><h2>All alerts</h2>${
    data.alerts.length
      ? `<ul class="feed">${data.alerts
          .map(a => {
            const u = data.users.find(x => (a.Email && x.Email === a.Email) || name(x) === a.Name);
            return `<li><span class="fi" aria-hidden="true">🚨</span><span class="fl"><b>${u ? `<a href="#person/${encodeURIComponent(u["User ID"])}">${esc(a.Name)}</a>` : esc(a.Name)}</b> ${esc(a["What happened"])}<small>${when(a.Time)}</small></span></li>`;
          })
          .join("")}</ul>`
      : `<p class="muted">No alerts yet.</p>`
  }</section>`;
  bindOpen(); // so tapping a person in "Needs follow-up" opens their page
}

/* ----- Costs and services ----- */
function costsTab() {
  const u = data.usage;
  const pct = Math.min(100, Math.round((u.aiToday / u.aiDailyLimit) * 100));
  main.innerHTML = `<h1>Costs and services</h1>
  <div class="stats">
    <div class="stat"><b>${u.aiToday}</b><span>AI answers today</span><div class="bar"><i style="width:${pct}%"></i></div><small>Daily limit ${u.aiDailyLimit} · ${u.aiMonth} this month</small></div>
    <div class="stat"><b>${u.sms}</b><span>Text codes this month</span><small>Twilio · about $${(u.sms * 0.0583).toFixed(2)}</small></div>
    <div class="stat"><b>${u.lookups}</b><span>Phone lookups this month</span><small>Trestle · about $${(u.lookups * 0.07).toFixed(2)}</small></div>
    <div class="stat"><b>${u.leaks}</b><span>Email leak checks</span><small>Free</small></div>
  </div>
  <section class="card"><h2>Estimated this month (texts + lookups)</h2><p class="big">$${u.estCost.toFixed(2)}</p>
  <p class="muted small">AI costs are in the Claude Console. Twilio is prepaid ($20, auto-recharge off).</p></section>
  <section class="card"><h2>Services</h2><ul class="svc">${data.services
    .map(
      s =>
        `<li><span class="dot ${s.ok ? "on" : "off"}" aria-hidden="true"></span><span class="fl"><b>${esc(s.name)}</b><small>${s.ok ? "Set up" : "Not set up"}${s.note ? " · " + esc(s.note) : ""}</small></span><a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">Open</a></li>`
    )
    .join("")}</ul></section>`;
}

/* ----- Team (only the owner) ----- */
function teamTab() {
  if (data.role !== "owner") return overview();
  const team = data.team || [];
  const asks = team.filter(m => m.status === "requested");
  main.innerHTML = `<h1>Team</h1>
  <p class="muted">Add people who can use this dashboard. They get an email with a code, sign in with that email (Outlook or Google), and enter the code once. People can also ask for access themselves; they wait until you approve them.</p>
  ${
    asks.length
      ? `<section class="card warn"><h2>Waiting for your approval <small>${asks.length}</small></h2><ul class="svc">${asks
          .map(
            m =>
              `<li class="askrow"><span class="av sm">${esc((m.email[0] || "?").toUpperCase())}</span><span class="fl"><b>${esc(m.email)}</b><small>asked ${ago(m.added)}${m.note ? ` · "${esc(m.note)}"` : ""}</small></span><span class="row"><select data-role="${esc(m.email)}" aria-label="Role for ${esc(m.email)}"><option value="Viewer">Viewer</option><option value="Admin">Admin</option></select><button class="btn primary sm" data-ok="${esc(m.email)}">Approve</button><button class="btn sm" data-no="${esc(m.email)}">Decline</button></span></li>`
          )
          .join(
            ""
          )}</ul><p class="muted small">Google or Microsoft already confirmed this email belongs to them. Only approve people you know.</p></section>`
      : ""
  }
  <section class="card"><h2>Add someone</h2>
    <div class="addrow">
      <label class="sr" for="tmail">Their email</label><input id="tmail" type="email" placeholder="Their email" autocomplete="off">
      <label class="sr" for="trole">Role</label><select id="trole"><option value="Viewer">Viewer: can look</option><option value="Admin">Admin: can look and help customers</option></select>
      <button class="btn primary" id="tadd">Send invite</button>
    </div>
  </section>
  <section class="card"><h2>People on the team <small>${team.length - asks.length}</small></h2>
    <ul class="svc">${team
      .filter(m => m.status !== "requested")
      .map(
        m =>
          `<li><span class="av sm">${esc((m.email[0] || "?").toUpperCase())}</span><span class="fl"><b>${esc(m.email)}</b><small>${esc(m.role || "no role yet")} · ${m.status === "active" ? "active" : m.status === "requested" ? "asked to join, waiting for you" : "invited, waiting for their code"}</small></span>${m.role === "Owner" ? "" : `<button class="linkbtn danger" data-rm="${esc(m.email)}">Remove</button>`}</li>`
      )
      .join("")}</ul>
  </section>
  <p class="muted small">Viewers can see people, alerts, and costs. Admins can also email customers, send reports, block, and reset limits. Only you can change the team.</p>`;
  const send = async (body, btn) => {
    btn.disabled = true;
    try {
      const j = await api(body);
      data.team = j.team;
      toast(j.done);
      teamTab();
    } catch (e) {
      if (e.message) toast(e.message);
      btn.disabled = false;
    }
  };
  $("tadd").onclick = () =>
    send({ action: "team_add", email: $("tmail").value, role: $("trole").value }, $("tadd"));
  main
    .querySelectorAll("[data-rm]")
    .forEach(b => (b.onclick = () => send({ action: "team_remove", email: b.dataset.rm }, b)));
  main.querySelectorAll("[data-ok]").forEach(
    b =>
      (b.onclick = () =>
        send(
          {
            action: "team_approve",
            email: b.dataset.ok,
            role: main.querySelector(`[data-role="${CSS.escape(b.dataset.ok)}"]`).value
          },
          b
        ))
  );
  main
    .querySelectorAll("[data-no]")
    .forEach(b => (b.onclick = () => send({ action: "team_deny", email: b.dataset.no }, b)));
}

/* ----- Owner log ----- */
function logTab() {
  main.innerHTML = `<h1>Owner log</h1><p class="muted">Everything done from this dashboard, newest first.</p>
  <section class="card">${
    data.log.length
      ? `<ul class="feed">${data.log
          .map(
            l =>
              `<li><span class="fi" aria-hidden="true">📝</span><span class="fl"><b>${esc(l.Action)}</b>${l.Person ? " · " + esc(l.Person) : ""}<small>${when(l.Time)} · ${esc(l.Owner)}</small></span></li>`
          )
          .join("")}</ul>`
      : `<p class="muted">Nothing yet.</p>`
  }</section>
  <p><a class="linkbtn" href="${esc(data.sheetUrl)}" target="_blank" rel="noopener noreferrer">Open the spreadsheet</a></p>`;
}

/* ----- Security: ScamOwl Shield, our own firewall -----
   Every attack Shield stopped, who is paused right now (with Unblock), and the weekly attack test. */
let sec = null;
const SEC_LEVEL = {
  low: ["Noted", "c-quiet"],
  test: ["Test", "c-quiet"],
  high: ["Serious", "c-blocked"],
  medium: ["Watch", "c-follow"],
  low: ["Noted", "c-quiet"],
  info: ["Info", "c-active"]
};
const SEC_WHY = {
  guessing: "Kept guessing passwords or codes",
  "many accounts": "Tried many different accounts",
  flood: "Flooded the server with requests",
  "attack text": "Sent attack text",
  "forged sign-ins": "Kept using an old or fake sign-in",
  "owner access": "Kept trying to get into this Owner app",
  test: "Test"
};
const SEC_SCOPE = { signin: "Signing in paused", app: "App paused (can still sign in)", "": "Fully paused" };
let secTimer = 0;
const onShield = () => (location.hash.slice(1) || "") === "security";
/* Draws the page again, keeping what's open and where you are on it. */
function drawSecurity() {
  const open = !!document.querySelector(".sec-tests[open]");
  const y = scrollY;
  main.innerHTML = securityHTML(sec);
  if (open) {
    const d = document.querySelector(".sec-tests");
    if (d) d.open = true;
  }
  bindSecurityTab();
  scrollTo(0, y);
}
async function securityTab() {
  main.innerHTML = sec ? securityHTML(sec) : `<h1>ScamOwl Shield</h1><p class="muted">Loading…</p>`;
  bindSecurityTab();
  try {
    const fresh = await api({ action: "security" });
    const changed = JSON.stringify(fresh) !== JSON.stringify(sec);
    sec = fresh;
    cachePut("security", sec);
    if (onShield() && changed && !typingNow()) drawSecurity();
    setSecBadge(sec);
  } catch (e) {
    if (e.message && !sec) main.innerHTML = `<h1>ScamOwl Shield</h1><p class="err">${esc(e.message)}</p>`;
  }
  startSecPoll();
}
/* ----- Live updates (Shield page and the Live view): every 5 seconds, with a notice for anything new ----- */
let secLastT = 0;
const onLive = () => (location.hash.slice(1) || "") === "live";
function noteNewEvents(fresh) {
  const ev = (fresh && fresh.events) || [];
  const newest = ev[0] ? Date.parse(ev[0].t) : 0;
  if (secLastT && newest > secLastT) {
    const e = ev[0];
    const icon = e.level === "high" ? "🛑" : e.level === "test" ? "🧪" : e.level === "low" ? "🔑" : "⚠️";
    const where = e.map && e.map.w ? " · " + e.map.w : "";
    toast(`${icon} ${String(e.what).replace(/^TEST: /, "Test: ")}${where}`);
    const nb = ev.filter(x => Date.parse(x.t) > secLastT).length;
    if (nb > 1) setTimeout(() => toast(`${nb} new Shield events`), 3700);
  }
  if (newest) secLastT = Math.max(secLastT, newest);
}
let secPolls = 0;
const secPopOpen = () => {
  const p = $("mpop");
  return !!(p && !p.hidden);
};
function startSecPoll() {
  if (sec) noteNewEvents(sec);
  clearInterval(secTimer);
  secTimer = setInterval(async () => {
    if (!onShield() && !onLive()) return clearInterval(secTimer);
    if (document.hidden || document.querySelector("#sectest[disabled], #secsim[disabled]")) return;
    try {
      // Quick check: the server only sends everything when something new happened (or every 30 seconds).
      secPolls++;
      const newest = sec && sec.events && sec.events[0] ? sec.events[0].t : "";
      const fresh = await api({ action: "security", since: newest, full: secPolls % 6 === 0 });
      if (fresh.same) return;
      const changed =
        JSON.stringify(fresh.events.slice(0, 5)) !== JSON.stringify((sec.events || []).slice(0, 5)) ||
        JSON.stringify(fresh.incidents) !== JSON.stringify(sec.incidents);
      sec = fresh;
      cachePut("security", sec);
      setSecBadge(sec);
      noteNewEvents(sec);
      if (changed && onShield() && !typingNow() && !secPopOpen()) drawSecurity();
      if (onLive()) postLive();
    } catch (e) {}
  }, 5000);
}
/* ----- Scam Radar: a live view of scams hitting people. ScamOwl's own catches (emails, texts, calls,
   links) and, for calls, the whole US from the FTC's public complaints. Never anyone's messages. ----- */
let rad = null; // the newest Scam Radar data
let radSrc = "mine"; // map: "mine" (ScamOwl users) or "us" (the whole US, FTC)
let numSrc = "mine"; // numbers list: "mine" or "ftc"
let radTimer = 0;
let radStates = [];
let radarGlobe = null;
const onRadar = () => (location.hash.slice(1) || "") === "radar";
const compact = n =>
  n >= 1e6
    ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M"
    : n >= 1e4
      ? Math.round(n / 1e3) + "k"
      : n >= 1e3
        ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k"
        : String(n);
const pct = (n, b) => (b ? Math.round(((n - b) / b) * 100) : null);
const trendChip = (n, b) => {
  const p = pct(n, b);
  if (p === null) return n ? `<span class="tr tr-new">new</span>` : "";
  if (p >= 10) return `<span class="tr tr-up">↑ ${p}%</span>`;
  if (p <= -10) return `<span class="tr tr-down">↓ ${-p}%</span>`;
  return `<span class="tr tr-same">same</span>`;
};
const fmtPhone = n => {
  const m = String(n || "").match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : n;
};
const KIND_ICON = [
  [/toll|delivery|package/i, "📦"],
  [/bank|account|card/i, "🏦"],
  [/prize|lottery|sweep/i, "🎁"],
  [/tech|computer|support/i, "💻"],
  [/government|irs|social security|imperson/i, "🏛️"],
  [/family|grand|emergency/i, "👪"],
  [/romance|love/i, "💔"],
  [/crypto|invest/i, "📈"],
  [/debt|loan|credit/i, "💳"],
  [/medical|insurance|health/i, "🩺"],
  [/warranty/i, "🚗"],
  [/solar|home/i, "🏠"],
  [/charit/i, "🎗️"]
];
const kindIcon = k => (KIND_ICON.find(([re]) => re.test(k || "")) || [0, "⚠️"])[1];
/* Shade states by how many scams, compared with the busiest state. */
const shadeStates = list => {
  const max = Math.max(1, ...list.map(s => s.n));
  return list.map(s =>
    Object.assign({}, s, {
      weather: s.weather || (s.n >= max * 0.5 ? "storm" : s.n >= max * 0.15 ? "watch" : "clear")
    })
  );
};
function radarPageHTML(r) {
  const m = r.mine || { week: 0, lastWeek: 0, people: 0, kinds: [], states: [], feed: [], channels: {} };
  const f = r.ftc || {
    connected: false,
    today: 0,
    week: 0,
    lastWeek: 0,
    days: [],
    states: [],
    kinds: [],
    numbers: [],
    feed: []
  };
  const useUS = radSrc === "us";
  const states = shadeStates(useUS ? f.states : m.states);
  // the newest state in the feed pulses on the map
  const newest = useUS ? (f.feed[0] || {}).st : (m.feed[0] || {}).st;
  states.forEach(s => (s.pulse = !!newest && s.st === String(newest).toUpperCase()));
  radStates = states;
  const hot = states.slice(0, 6);
  const hotMax = Math.max(1, ...hot.map(s => s.n));
  const ch = m.channels || {};
  const chTotal = Math.max(
    1,
    Object.values(ch).reduce((a, b) => a + b, 0)
  );
  const CH = [
    ["email", "📧", "Email"],
    ["text", "💬", "Text"],
    ["call", "📞", "Call"],
    ["web", "🌐", "Link or website"]
  ];
  const kinds = (useUS ? f.kinds : m.kinds).map(k => ({
    name: capFirst(k.name || k.k),
    n: k.n,
    before: k.before
  }));
  const kMax = Math.max(1, ...kinds.map(k => k.n));
  const spikes = []
    .concat(m.kinds.map(k => ({ name: capFirst(k.name || k.k), n: k.n, before: k.before, src: "ScamOwl" })))
    // US changes only once there are two full weeks of FTC data (until then "the week before" is half empty)
    .concat(
      (f.full ? f.kinds : []).map(k => ({
        name: capFirst(k.name),
        n: k.n,
        before: k.before,
        src: "US calls"
      }))
    )
    .filter(k => k.before && k.n >= 3 && pct(k.n, k.before) >= 50)
    .sort((a, b) => pct(b.n, b.before) - pct(a.n, a.before))
    .slice(0, 4);
  const feed = []
    .concat(
      m.feed.map(x => ({
        t: x.t,
        icon: CH_ICON[x.ch] || "⚠️",
        what: capFirst(x.kindName),
        where: x.name || "United States",
        src: x.src === "automatic" ? "caught automatically" : "checked in the app"
      }))
    )
    .concat(
      f.feed.map(x => ({
        t: x.t,
        icon: "📞",
        what: capFirst(x.kind) + " call",
        where: (US_MAP[String(x.st || "").toUpperCase()] || {}).n || "United States",
        src: "reported to the FTC" + (x.robo ? " · robocall" : "")
      }))
    )
    .sort((a, b) => Date.parse(b.t) - Date.parse(a.t))
    .slice(0, 14);
  const days = f.days && f.days.some(Boolean) ? f.days : null;
  const dMax = Math.max(1, ...(days || [1]));
  const dayName = i =>
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][(new Date().getDay() - (6 - i) + 7) % 7];
  const nums = numSrc === "ftc" ? f.numbers : r.reported || [];
  return `<div class="rad">
  <div class="rad-top"><h1>Scam Radar</h1><span class="rad-live"><i></i>Live</span><span class="muted small" id="rad-age">Updated ${esc(when(r.at))}</span></div>
  <p class="muted">Where scams are hitting people right now, and what kind. ScamOwl's catches for its users, plus scam calls Americans report to the FTC. Only the kind of scam and the state are used, never anyone's messages or numbers.</p>
  <section class="rad-hero">
    <div class="rad-kpis">
      <div class="kpi"><span class="kpi-ic">🛡️</span><b>${compact(m.week)}</b><span>Scams ScamOwl caught this week</span>${trendChip(m.week, m.lastWeek)}</div>
      <div class="kpi"><span class="kpi-ic">👥</span><b>${compact(m.people)}</b><span>People protected this week</span></div>
      <div class="kpi"><span class="kpi-ic">📞</span><b>${f.connected ? compact(f.lastDay ? f.lastDayN : f.today) : "—"}</b><span>${
        f.lastDay
          ? "US scam calls reported on " +
            new Date(f.lastDay + "T12:00:00Z").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric"
            }) +
            " (the FTC posts a few days late)"
          : "Scam calls reported in the US today"
      }</span>${f.connected ? (f.full ? trendChip(f.week, f.lastWeek) : "") : `<span class="tr tr-same">not connected</span>`}</div>
      <div class="kpi"><span class="kpi-ic">📵</span><b>${compact(r.listSize || 0)}</b><span>Scam numbers on every ScamOwl phone</span></div>
    </div>
    <div class="rad-mapbar">
      <div class="seg dark" role="group" aria-label="Map shows"><button data-rsrc="mine" aria-pressed="${!useUS}">ScamOwl users</button><button data-rsrc="us" aria-pressed="${useUS}">Whole US · scam calls</button></div>
      <span class="small rad-key"><span class="k wx-k-storm"></span>Most <span class="k wx-k-watch"></span>Some <span class="k wx-k-clear"></span>Few</span>
    </div>
    <div class="rad-main">
      <div class="usmap-wrap">${`<div class="ur-slot rad-globe" id="sg-radar" role="img" aria-label="${useUS ? "Scam calls reported to the FTC this week, by state, on a map" : "Scams ScamOwl caught this week, by state, on a map"}"></div><div class="sg-views" role="group" aria-label="Map"><button type="button" data-rfly="in">＋</button><button type="button" data-rfly="out">－</button><button type="button" data-rfly="us">Whole US</button></div><span class="sg-hint">Bigger and redder glow = more scams · drag, zoom, tap a state</span>`}<div class="mpop" id="radpop" hidden role="dialog" aria-label="State details"></div>${
        useUS && !f.connected
          ? `<div class="rad-empty rad-ftc"><b>Connect the FTC data</b><span>Paste your free key from api.data.gov. It's saved on the server only.</span><form id="ftcform" autocomplete="off"><input type="password" id="ftckey" placeholder="Paste the key" aria-label="FTC key from api.data.gov" spellcheck="false"><button class="btn sm" type="submit">Connect</button></form></div>`
          : !states.length
            ? `<div class="rad-empty"><b>Nothing yet this week</b><span>${useUS ? "The first FTC complaints arrive within the hour." : "When ScamOwl catches a scam, its state lights up here."}</span></div>`
            : ""
      }</div>
      <div class="rad-side">
        <h3>Hottest states</h3>${
          hot.length
            ? `<ol class="hot">${hot.map(s => `<li data-st="${esc(s.st)}"><span class="hot-n">${esc(s.name)}</span><span class="hot-bar"><i class="wx-${s.weather}" data-w="${Math.round((s.n / hotMax) * 100)}"></i></span><b>${compact(s.n)}</b></li>`).join("")}</ol>`
            : `<p class="muted small">None yet.</p>`
        }
        ${
          days
            ? `<h3>US scam calls, last 7 days</h3><div class="spark">${days.map((n, i) => `<span title="${n} on ${dayName(i)}"><i data-h="${Math.round((n / dMax) * 100)}"></i><small>${dayName(i)}</small></span>`).join("")}</div>`
            : ""
        }
      </div>
    </div>
  </section>
  ${
    spikes.length
      ? `<section class="card rad-spikes"><h2>🚨 Spiking right now</h2><div class="spike-row">${spikes.map(k => `<div class="spike"><span class="sp-ic">${kindIcon(k.name)}</span><b>${esc(k.name)}</b><span class="tr tr-up">↑ ${pct(k.n, k.before)}%</span><small>${compact(k.n)} this week, ${compact(k.before)} the week before · ${esc(k.src)}</small></div>`).join("")}</div></section>`
      : ""
  }
  <div class="rad-grid">
    <section class="card"><h2>Live feed</h2>${
      feed.length
        ? `<ul class="rad-feed">${feed.map((x, i) => `<li class="${i === 0 ? "newest" : ""}"><span class="rf-ic">${x.icon}</span><span class="rf-main"><b>${esc(x.what)}</b><small>${esc(x.where)} · ${esc(x.src)}</small></span><time>${esc(ago(x.t))}</time></li>`).join("")}</ul>`
        : `<p class="muted">Nothing yet. Scams appear here the moment they're caught.</p>`
    }</section>
    <section class="card"><h2>Top scams this week</h2><p class="muted small">${useUS ? "Scam calls in the whole US (FTC)" : "Caught by ScamOwl for its users"} · switch with the map buttons</p>${
      kinds.length
        ? `<ul class="kbars">${kinds
            .slice(0, 8)
            .map(
              k =>
                `<li><span class="kb-ic">${kindIcon(k.name)}</span><span class="kb-main"><span class="kb-top"><b>${esc(k.name)}</b><span>${compact(k.n)} ${trendChip(k.n, k.before)}</span></span><span class="kb-bar"><i data-w="${Math.round((k.n / kMax) * 100)}"></i></span></span></li>`
            )
            .join("")}</ul>`
        : `<p class="muted">None yet this week.</p>`
    }</section>
    <section class="card"><h2>How scams reach people</h2><p class="muted small">What ScamOwl caught this week, by where it came from</p><ul class="chbars">${CH.map(
      ([k, ic, label]) => {
        const n = ch[k] || (k === "web" ? ch.link || 0 : 0);
        return `<li><span>${ic} ${label}</span><span class="kb-bar"><i class="ch-${k}" data-w="${Math.round((n / chTotal) * 100)}"></i></span><b>${n}</b></li>`;
      }
    ).join("")}</ul></section>
    <section class="card"><h2>Scam numbers</h2>
      <div class="seg" role="group" aria-label="Numbers from"><button data-nsrc="mine" aria-pressed="${numSrc !== "ftc"}">Reported by ScamOwl users</button><button data-nsrc="ftc" aria-pressed="${numSrc === "ftc"}">Reported to the FTC</button></div>${
        nums.length
          ? `<table class="numtab"><thead><tr><th>Number</th><th>Reports</th><th>Kind</th><th>Last</th></tr></thead><tbody>${nums.map(x => `<tr><td class="num">${esc(fmtPhone(x.n))}</td><td><b>${x.c}</b></td><td>${esc(capFirst(x.kind || ""))}</td><td>${esc(ago(x.last))}</td></tr>`).join("")}</tbody></table><p class="muted small">Numbers reported by 2+ ScamOwl users, or ${5}+ times to the FTC, are labeled “Scam Likely” (with the kind of scam, like “Scam Likely (Bank scam)”) on every ScamOwl phone. Scammers often fake (spoof) numbers, so a number can belong to an innocent person: phones warn, they don't block, unless the person chose Block.</p>`
          : `<p class="muted">${numSrc === "ftc" ? (f.connected ? "No numbers yet." : "Connect the FTC data to see them.") : "No numbers reported yet. People report them with “Report this number as a scam” after checking a number."}</p>`
      }</section>
  </div>

</div>`;
}
function drawRadar() {
  if (!rad) return;
  const y = scrollY;
  main.innerHTML = radarPageHTML(rad);
  const ftcForm = $("ftcform");
  if (ftcForm)
    ftcForm.onsubmit = async e => {
      e.preventDefault();
      const key = $("ftckey").value.trim();
      if (!key) return;
      const b = ftcForm.querySelector("button");
      b.disabled = true;
      b.textContent = "Connecting…";
      try {
        rad = await api({ action: "ftc_key", key });
        cachePut("radar", rad);
        toast("FTC connected. Read " + (rad.read || 0) + " complaints.");
        drawRadar();
      } catch (x) {
        toast(x.message || "That didn't work.");
        b.disabled = false;
        b.textContent = "Connect";
      }
    };
  // bar widths and heights (set here: the page's security policy blocks inline styles)
  main.querySelectorAll("[data-w]").forEach(el => (el.style.width = Math.max(2, +el.dataset.w) + "%"));
  main
    .querySelectorAll(".spark i[data-h]")
    .forEach(el => (el.style.height = Math.max(3, +el.dataset.h) + "%"));
  main.querySelectorAll("[data-rsrc]").forEach(
    b =>
      (b.onclick = () => {
        radSrc = b.dataset.rsrc;
        drawRadar();
      })
  );
  main.querySelectorAll("[data-nsrc]").forEach(
    b =>
      (b.onclick = () => {
        numSrc = b.dataset.nsrc;
        drawRadar();
      })
  );
  const pop = $("radpop");
  const openState = st => {
    const useUS = radSrc === "us";
    const list = useUS ? (rad.ftc || {}).states || [] : (rad.mine || {}).states || [];
    const s = list.find(x => x.st === st);
    if (!s || !pop || !US_MAP[st]) return;
    const [x, y2] = US_MAP[st].c;
    const onGlobe = !!$("sg-radar");
    pop.style.left = onGlobe ? "80%" : Math.min(Math.max((x / 975) * 100, 18), 82) + "%";
    pop.style.top = onGlobe ? "3%" : (y2 / 610) * 100 + "%";
    pop.classList.toggle("below", onGlobe || y2 < 280);
    pop.innerHTML = `<button class="mpop-x" aria-label="Close">×</button><b class="mpop-place">📍 ${esc(US_MAP[st].n)}</b><small class="muted">${compact(s.n)} ${useUS ? "scam calls reported to the FTC" : "scams ScamOwl caught"} this week${s.people ? ` · ${s.people} ${s.people === 1 ? "person" : "people"} protected` : ""}</small>${
      s.kinds && s.kinds.length
        ? `<ul>${s.kinds.map(k => `<li>${kindIcon(k.name)} <b>${esc(capFirst(k.name))}</b> · ${k.n}</li>`).join("")}</ul>`
        : ""
    }`;
    pop.hidden = false;
    pop.querySelector(".mpop-x").onclick = () => (pop.hidden = true);
  };
  main.querySelectorAll(".rad-map [data-st], .hot [data-st]").forEach(el => {
    el.onclick = e => {
      e.stopPropagation();
      openState(String(el.dataset.st).toUpperCase());
    };
    el.onkeydown = e =>
      (e.key === "Enter" || e.key === " ") &&
      (e.preventDefault(), openState(String(el.dataset.st).toUpperCase()));
  });
  const slot = $("sg-radar");
  if (slot) {
    if (!radarGlobe)
      radarGlobe = new UsRadar({
        fmt: compact,
        countText: s =>
          compact(s.n) + (radSrc === "us" ? " scam calls reported this week" : " scams caught this week")
      });
    radarGlobe.mount(slot);
    radarGlobe.states(radStates, st => openState(String(st).toUpperCase())).catch(() => {});
    main
      .querySelectorAll("[data-rfly]")
      .forEach(
        b =>
          (b.onclick = () =>
            b.dataset.rfly === "in"
              ? radarGlobe.zoom(1.4)
              : b.dataset.rfly === "out"
                ? radarGlobe.zoom(0.7)
                : radarGlobe.reset())
      );
  }
  const wrap = main.querySelector(".rad .usmap-wrap");
  if (wrap)
    wrap.onclick = e =>
      pop && !pop.contains(e.target) && e.target.tagName !== "CANVAS" && (pop.hidden = true);
  scrollTo(0, y);
}
async function radarTab() {
  if (!rad) rad = cacheGet("radar");
  if (rad) drawRadar();
  else
    main.innerHTML = `<div class="rad"><div class="rad-top"><h1>Scam Radar</h1></div><p class="loading">Loading…</p></div>`;
  const pull = async () => {
    try {
      const fresh = await api({ action: "radar" });
      const changed = JSON.stringify(fresh) !== JSON.stringify(rad);
      rad = fresh;
      cachePut("radar", rad);
      const pop = $("radpop");
      if (onRadar() && changed && !(pop && !pop.hidden)) drawRadar();
      else if (onRadar() && $("rad-age")) $("rad-age").textContent = "Updated " + when(rad.at);
    } catch (e) {
      if (!rad && e.message) main.innerHTML = `<h1>Scam Radar</h1><p class="err">${esc(e.message)}</p>`;
    }
  };
  await pull();
  clearInterval(radTimer);
  radTimer = setInterval(() => {
    if (!onRadar()) return clearInterval(radTimer);
    if (!document.hidden) pull();
  }, 30000);
}

/* ----- Live: the Shield Live screen inside the Owner app (full screen for a big display) ----- */
function liveData() {
  if (!sec || !sec.live) return null;
  const r = sec.radar;
  return Object.assign({}, sec.live, {
    radar: r && {
      week: r.week,
      us: r.us,
      kinds: r.kinds,
      states: r.states,
      feed: (r.feed || []).map(f => ({
        t: f.t,
        where: f.name || "United States",
        ch: f.ch,
        kindName: f.kindName
      }))
    }
  });
}
function postLive() {
  const f = $("liveframe");
  const d = liveData();
  if (f && f.contentWindow && d)
    f.contentWindow.postMessage({ type: "shield-live", data: d }, location.origin);
}
async function liveTab() {
  main.innerHTML = `<div class="live-top"><h1>Live</h1><span class="muted small">Updates every 5 seconds. Wrong sign-in tries show as “Noted”.</span><button class="btn" id="livefull">Full screen</button></div>
    <iframe id="liveframe" class="liveframe" src="shield-live.html?embed=1${DEMO ? "&demo" : ""}" title="Shield Live"></iframe>`;
  $("liveframe").onload = postLive;
  $("livefull").onclick = () => {
    const f = $("liveframe");
    (f.requestFullscreen || f.webkitRequestFullscreen || (() => {})).call(f);
  };
  try {
    if (!sec) sec = await api({ action: "security" });
    setSecBadge(sec);
    postLive();
  } catch (e) {}
  startSecPoll();
}
/* The live map: every attack with a location in the last 7 days. Red = serious, amber = to watch,
   blue = a TEST you simulated. Dots from the last 10 minutes pulse. */
const MAP_PLACES = [
  ["lagos", "Lagos, Nigeria"],
  ["moscow", "Moscow, Russia"],
  ["saopaulo", "São Paulo, Brazil"],
  ["mumbai", "Mumbai, India"],
  ["bucharest", "Bucharest, Romania"],
  ["manila", "Manila, Philippines"],
  ["kingston", "Kingston, Jamaica"],
  ["tulsa", "Tulsa, Oklahoma"]
];
/* ----- Scam Radar: scams caught for everyone, by kind and state (never what they said) ----- */
/* The front-door line: every request must come through our front door (so every request has a location). */
function gpsLineHTML() {
  if (!navigator.geolocation) return "";
  return `<label class="gpsline"><input type="checkbox" id="own-gps"${gpsOn() ? " checked" : ""}> 📍 Use my GPS for my own actions <span class="muted small">Your tests and team actions show as “You (team device)” at your real spot, only on your map, never on the public page.</span></label>`;
}
function doorLineHTML(s, canAct) {
  const d = s.door;
  if (!d) return "";
  if (!d.connected) return `<p class="doorline off">Front door: not connected yet</p>`;
  const hid = d.hidden
    ? `<p class="doorline on">🔐 Server address: private ✓ <span class="muted small">Only the front door knows it, so nobody can go around the door.</span></p>`
    : `<p class="doorline off">Server address: still the public one. Finish the “hidden address” steps so nobody can go around the door.</p>`;
  return (
    hid +
    (d.required
      ? `<p class="doorline on">🛡 Front door: required for every request ✓ <span class="muted small">Every request has a location. Anything that skips it is refused.</span>${canAct ? ` <button class="linkbtn" data-door="0">Switch off</button>` : ""}</p>`
      : `<p class="doorline off">Front door: not required. Requests that skip it have no location.${canAct ? ` <button class="btn" data-door="1">Require it</button>` : ""}</p>`)
  );
}
/* ----- Evidence for the police (owner only): IP address and exact time of serious attacks ----- */
function evidenceHTML(list) {
  if (!list) return "";
  const utc = t =>
    new Date(t)
      .toISOString()
      .replace("T", " ")
      .replace(/\.\d+Z$/, " UTC");
  return `<section class="card"><h2>Evidence for the police</h2>
    <p class="muted small">For serious attacks only, Shield keeps the attacker's IP address and exact time for 90 days. Only you see this. An IP address shows a city, never a street. The internet company knows which home or business used it at that moment, and gives that to the police or the FBI with a legal order. To report: <a href="https://www.ic3.gov" target="_blank" rel="noopener">ic3.gov</a> (FBI) or your local police, and paste what “Copy for the report” gives you.</p>
    ${
      list.length
        ? `<ul class="feed">${list
            .map(
              (e, i) =>
                `<li><span class="fi" aria-hidden="true">🧾</span><span class="fl"><b>${esc(e.what)}</b><span class="ev-ip">IP ${esc(e.ip)}</span><small>${when(e.t)} · ${esc(utc(e.t))}${e.where ? " · near " + esc(e.where) : ""}${e.account ? " · account " + esc(e.account) : ""}${e.did ? " · " + esc(e.did) : ""}</small><span class="ev-acts"><button class="btn sm" data-evcopy="${i}">Copy for the report</button><a class="btn sm" href="https://search.arin.net/rdap/?query=${encodeURIComponent(e.ip)}" target="_blank" rel="noopener">Which internet company ↗</a><button class="btn sm" data-evdel="${i}">It was me, remove it</button></span></span></li>`
            )
            .join("")}</ul>`
        : `<p class="muted">Nothing kept. No serious attack has come in since this started. 👍</p>`
    }</section>`;
}
function evidenceText(e) {
  const local = new Date(e.t).toLocaleString("en-US", { timeZoneName: "short" });
  return [
    "ScamOwl security incident (evidence for a report)",
    "What happened: " + e.what,
    "Time (UTC): " + new Date(e.t).toISOString().replace(/\.\d+Z$/, "Z"),
    "Time (local): " + local,
    "IP address: " + e.ip,
    "Approximate place (from Google, city level): " + (e.where || "unknown"),
    e.account ? "Account targeted: " + e.account : "",
    "What ScamOwl did: " + (e.did || ""),
    "Device code (ScamOwl's own): " + (e.device || ""),
    "Recorded automatically by ScamOwl Shield in its sealed security log."
  ]
    .filter(Boolean)
    .join("\n");
}
/* ----- Shield Score and Lockdown (top of the Shield page) ----- */
function shieldTopHTML(s) {
  const sc = s.score;
  const L = s.lockdown;
  const canAct = s.role === "owner" || s.role === "admin";
  const ring = sc
    ? `<div class="score-ring grade-${sc.score >= 90 ? "a" : sc.score >= 75 ? "b" : "c"}" role="img" aria-label="Shield Score ${sc.score} out of 100"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="52"/><circle class="val" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${sc.score} 100"/></svg><b>${sc.score}</b><span>${esc(sc.grade)}</span></div>`
    : "";
  return `<section class="card shield-top">
    ${ring}
    <div class="st-text"><h2>Shield Score</h2>${doorLineHTML(s, canAct)}${gpsLineHTML()}<p class="muted small">${
      sc && sc.why.length
        ? "Points lost: " + esc(sc.why.join(" · "))
        : "Every defense is in place and proven by the weekly attack test. The score drops if an attack gets through, a health check fails, the security log is changed, or the front door is off."
    }</p></div>
    <div class="lockbox ${L ? "on" : ""}">${
      L
        ? `<b>🔒 Lockdown is on</b><span class="small">Until ${esc(when(new Date(L.until).toISOString()))}${L.by ? " · by " + esc(L.by) : ""}${L.why ? " · " + esc(L.why) : ""}</span>${canAct ? `<button class="btn" data-lock="0">End Lockdown</button>` : ""}`
        : `<b>Lockdown</b><span class="small">An emergency switch: pauses new accounts and password resets, asks for a code before every risky change, and makes Shield twice as strict. It also turns on by itself if ${10} serious attacks come in 10 minutes.</span>${canAct ? `<div class="lockbtns"><button class="btn danger" data-lock="60">Lock down 1 hour</button><button class="btn" data-lock="1440">24 hours</button></div>` : ""}`
    }</div>
  </section>`;
}
/* A clear check before locking down (no browser pop-up: a second tap within 5 seconds confirms). */
let lockArmed = 0;
function confirmLock() {
  if (Date.now() - lockArmed < 5000) return true;
  lockArmed = Date.now();
  toast("Tap again to turn on Lockdown.");
  return false;
}
/* ----- Incidents: each attacker's story. Open ones stay (and flash on the map) until the team closes them. ----- */
function incidentsHTML(list, canAct) {
  if (!list) return "";
  const st = {
    blocked: ["Blocked", "c-blocked"],
    active: ["Happening now", "c-follow"],
    ended: ["Quiet now", "c-active"],
    closed: ["Closed", "c-quiet"]
  };
  const open = list.filter(i => i.status !== "closed");
  const done = list.filter(i => i.status === "closed");
  const item = i => {
    const [lab, cls] = st[i.status] || st.ended;
    return `<li class="inc lv-${i.level}${i.status === "closed" ? " inc-closed" : " inc-open"}"><details><summary><span class="inc-flag" aria-hidden="true">${typeof flagOf === "function" && i.c ? flagOf(i.c) : "🌐"}</span><span class="inc-main"><b>${esc(i.where || "Unknown place")}</b> <span class="chip ${cls}">${lab}</span><small>${i.tries} ${i.tries === 1 ? "step" : "steps"}${i.accounts ? ` · ${i.accounts} ${i.accounts === 1 ? "account" : "accounts"} targeted` : ""} · ${esc(when(i.start))}${i.end !== i.start ? " to " + esc(when(i.end)) : ""}${i.closed ? ` · closed ${esc(when(i.closed.t))}${i.closed.note ? ": " + esc(i.closed.note) : ""}` : ""}</small></span></summary>
      <ol class="inc-steps">${i.steps.map(x => `<li class="lv-${x.level}"><b>${esc(x.what)}</b><small>${esc(when(x.t))}${x.did ? " · " + esc(x.did) : ""}</small></li>`).join("")}</ol>${
        i.status !== "closed" && canAct ? closeBoxHTML([i.key], "note-" + i.key) : ""
      }<div class="inc-ai"><button class="btn" data-explain="${esc(i.key)}">✨ Explain this incident</button><div class="ai-out" id="ai-${esc(i.key)}"></div></div></details></li>`;
  };
  return `<section class="card"><h2>Incidents${open.length ? ` <span class="chip c-follow">${open.length} open</span>` : ""}</h2><p class="muted small">Shield ties together everything one attacker did (same connection or device) into one case. Open cases flash on the map until you close them. Closed cases go in your Monday email.</p>${
    open.length
      ? `<ul class="incidents">${open.map(item).join("")}</ul>${
          canAct && open.filter(i => i.status === "ended").length > 1
            ? `<p class="sec-actions"><button class="btn" id="closeall">✓ Close all ${open.filter(i => i.status === "ended").length} that are quiet now</button></p>`
            : ""
        }`
      : `<p class="muted">No open cases. 👍</p>`
  }${done.length ? `<p class="closed-link"><button type="button" class="linkbtn" id="showclosed">🗂 ${done.length} closed this week</button></p>` : ""}</section>`;
}
let radarView = "us"; // Scam Radar map: "us" or "world"
const capFirst = t =>
  String(t || "")
    .charAt(0)
    .toUpperCase() + String(t || "").slice(1);
const WX = { clear: ["☀️", "Clear"], watch: ["🌤", "Watch"], storm: ["⛈", "Stormy"] };
const CH_ICON = { email: "📧", text: "💬", call: "📞", web: "🌐", link: "🌐" };
function radarHTML(r) {
  if (!r) return "";
  const change = (n, b) =>
    b ? (n > b ? `↑ from ${b}` : n < b ? `↓ from ${b}` : "same as last week") : "new this week";
  const us = r.us || { level: "clear" };
  return `<section class="card radar-card"><h2>Scam Radar</h2>
    <p class="muted small">Every scam ScamOwl caught this week for everyone (automatic protection, app scans, and “Check something” for emails, texts, calls and links), by the person's state. Only the kind of scam is kept, never the message, sender or number.</p>
    <div class="stats radar-stats">
      <div class="stat"><b>${r.week}</b><span>Scams caught this week</span><small>${r.lastWeek ? change(r.week, r.lastWeek) : ""}</small></div>
      <div class="stat"><b>${r.people}</b><span>People it protected</span></div>
      <div class="stat"><b>${WX[us.level][0]} ${esc(WX[us.level][1])}</b><span>Scam Weather, whole US</span></div>
    </div>
    <div class="seg" role="group" aria-label="Map"><button data-rv="us" aria-pressed="${radarView === "us"}">United States</button><button data-rv="world" aria-pressed="${radarView === "world"}">World</button></div>
    <div class="usmap-wrap"><div class="usmap"${radarView === "us" ? "" : " hidden"}><svg viewBox="0 0 975 610" aria-label="Scams caught by state this week">${usMapInner(r.states, { clickable: true })}</svg></div><div class="usmap wmap"${radarView === "world" ? "" : " hidden"}><svg viewBox="0 22 1000 392" aria-label="Scams caught by country this week">${worldMapInner(r.countries || [], { clickable: true })}</svg></div><div class="mpop" id="uspop" hidden role="dialog" aria-label="Details"></div></div>
    <p class="muted small shmap-key"><span class="k wx-k-storm"></span>Stormy <span class="k wx-k-watch"></span>Watch <span class="k wx-k-clear"></span>Clear <span class="k wx-k-none"></span>None caught · the number = scams caught this week · click a ${radarView === "us" ? "state" : "country"}</p>
    <div class="radar-cols">
      <div><h3 class="sec-h3">Top scams this week</h3>${
        r.kinds.length
          ? `<ol class="radar-kinds">${r.kinds.map(k => `<li><b>${esc(capFirst(k.name || k.k))}</b> <span>${k.n}</span><small>${change(k.n, k.before)}</small></li>`).join("")}</ol>`
          : `<p class="muted">None caught yet this week.</p>`
      }</div>
      <div><h3 class="sec-h3">Latest</h3>${
        r.feed.length
          ? `<ul class="feed radar-feed">${r.feed
              .slice(0, 12)
              .map(
                f =>
                  `<li><span class="fi" aria-hidden="true">${CH_ICON[f.ch] || "⚠️"}</span><span class="fl"><b>${esc(capFirst(f.kindName))}</b><small>${esc(f.name || "Unknown state")} · ${esc(when(f.t))} · ${f.src === "automatic" ? "automatic protection" : "in the app"}</small></span></li>`
              )
              .join("")}</ul>`
          : `<p class="muted">Nothing yet.</p>`
      }</div>
    </div>
  </section>`;
}
let mapGroups = []; // the events behind each dot, for the card that opens on click
/* Is this event part of a case the team already closed? */
const evClosed = (e, closed) => {
  const c = closed && e.ik && closed[e.ik];
  return !!(c && Date.parse(c) >= Date.parse(e.t));
};
let shieldGroups = [];
let shieldSeenT = null; // newest attack already shown, so only newer ones turn the globe
let shieldGlobe = null;
const isNear = g => Math.abs(g.ll[0] - SHIELD_HOME.ll[0]) + Math.abs(g.ll[1] - SHIELD_HOME.ll[1]) < 9;
/* The "Near ScamOwl" panel over the globe: places close to our home, one clean row each, worst first. */
function nearPanelHTML(groups) {
  const rank = { high: 4, med: 3, low: 2, test: 1 };
  const rows = groups
    .map((g, i) => ({ g, i }))
    .filter(x => isNear(x.g))
    .sort((a, b) => (rank[b.g.level] || 0) - (rank[a.g.level] || 0) || b.g.n - a.g.n);
  if (!rows.length) return "";
  return `<div class="sg-near"><b class="sg-near-t">Near ScamOwl</b>${rows
    .slice(0, 4)
    .map(
      ({ g, i }) =>
        `<button class="sg-row lv-${g.level}${g.flash ? " flash" : ""}" data-g="${i}" type="button"><i aria-hidden="true"></i><span class="sg-city">${esc(String(g.place || "").split(",")[0])}</span><span class="sg-sub">${esc(g.sub)}</span></button>`
    )
    .join("")}${rows.length > 4 ? `<small>+ ${rows.length - 4} more nearby</small>` : ""}</div>`;
}
function mountShieldGlobe() {
  const slot = $("sg-shield");
  if (!slot) return;
  if (!shieldGlobe) shieldGlobe = new ScamGlobe({ view: { lat: 28, lng: -45, altitude: 1.75 } });
  shieldGlobe.mount(slot);
  const focus = i => {
    const g = shieldGroups[i];
    if (g) shieldGlobe.flyTo(g.ll[0], g.ll[1], isNear(g) ? 0.6 : 1.0);
    openMapCard(i);
  };
  shieldGlobe.attacks(shieldGroups, SHIELD_HOME, focus).catch(() => {});
  // A new attack (or a simulation) comes in: turn the globe so you see it fly in from its city.
  let newest = null;
  shieldGroups.forEach(g =>
    (mapGroups[shieldGroups.indexOf(g)] || { events: [] }).events.forEach(e => {
      if (!newest || Date.parse(e.t) > Date.parse(newest.t)) newest = { t: e.t, ll: g.ll };
    })
  );
  if (newest && shieldSeenT && Date.parse(newest.t) > Date.parse(shieldSeenT) && !isNear({ ll: newest.ll }))
    shieldGlobe.showAttack(newest.ll, SHIELD_HOME.ll);
  if (newest && (!shieldSeenT || Date.parse(newest.t) > Date.parse(shieldSeenT))) shieldSeenT = newest.t;
  if (!shieldSeenT) shieldSeenT = new Date().toISOString();
  main
    .querySelectorAll(".sg-row")
    .forEach(b => (b.onclick = e => (e.stopPropagation(), focus(+b.dataset.g))));
  main.querySelectorAll("[data-fly]").forEach(
    b =>
      (b.onclick = e => {
        e.stopPropagation();
        const v = b.dataset.fly;
        if (v === "world") shieldGlobe.home();
        else if (v === "us") shieldGlobe.flyTo(38, -97, 1.1);
        else shieldGlobe.flyTo(SHIELD_HOME.ll[0], SHIELD_HOME.ll[1], 0.6);
      })
  );
}
function shieldMapHTML(s, canAct) {
  const now = Date.now();
  const closed = s.closed || {};
  // Open cases stay on the map (flashing) until the team closes them. Tests and single wrong
  // sign-in tries show for one day. Team actions are never on the map.
  const openKeys = new Set((s.incidents || []).filter(i => i.status !== "closed").map(i => i.key));
  const items = (s.events || [])
    .filter(e => e.map && e.map.ll && e.level !== "info" && !e.map.team && !evClosed(e, closed))
    .filter(e => (e.level !== "test" && openKeys.has(e.ik)) || now - Date.parse(e.t) < 864e5)
    .map(e => ({
      place: e.map.w,
      ll: e.map.ll,
      t: e.t,
      level: e.level === "high" ? "high" : e.level === "medium" ? "med" : e.level === "test" ? "test" : "low",
      open: e.level !== "test" && openKeys.has(e.ik),
      ev: e
    }));
  const groups = cityGroups(items);
  mapGroups = groups.map(g => ({
    place: g.place,
    ll: g.ll,
    events: g.items.map(x => x.ev),
    keys: [...new Set(g.items.filter(x => x.open).map(x => x.ev.ik))],
    sub: g.sub
  }));
  shieldGroups = groups;
  const inner = globeSupported() ? "" : attackMapInner(groups, { clickable: true, labels: 12 });
  const places = mapGroups.length;
  return `<section class="card shmap-card"><h2>Live attack map</h2>
    ${
      globeSupported()
        ? `<div class="shmap-wrap sg-wrap"><div class="sg-slot" id="sg-shield" role="img" aria-label="${places} places with open cases or activity today, on a 3D globe"></div>${nearPanelHTML(groups)}<div class="sg-views" role="group" aria-label="Go to"><button type="button" data-fly="world">🌍 World</button><button type="button" data-fly="us">🇺🇸 USA</button><button type="button" data-fly="home">🛡 ScamOwl</button></div><span class="sg-hint">Drag to turn · scroll or pinch to zoom · tap a dot to fly there</span><div class="mpop" id="mpop" hidden role="dialog" aria-label="Attack details"></div></div>`
        : `<div class="shmap-wrap"><div class="shmap"><svg viewBox="0 22 1000 392" aria-label="${places} places with open cases or activity today"><image href="img/world-dots.svg" x="0" y="0" width="1000" height="500"/>${inner}</svg></div><div class="mpop" id="mpop" hidden role="dialog" aria-label="Attack details"></div></div>`
    }
    <p class="muted small shmap-key"><span class="k k-high"></span>Serious <span class="k k-med"></span>To watch <span class="k k-low"></span>Noted (wrong sign-in tries) <span class="k k-test"></span>Test · <span class="k k-flash"></span>Flashing = open case, until you close it${places ? " · Click a dot or a row to see what happened and close it" : " · Nothing open right now. 👍"}</p>
    ${
      canAct
        ? `<div class="sec-actions"><label class="sim-pick">Simulate from <select id="simplace">${MAP_PLACES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select></label><button class="btn" id="secsim">Simulate an attack</button></div><p class="muted small">A simulation is marked TEST everywhere and never counts as a real attack.</p>`
        : ""
    }
  </section>`;
}
function setSecBadge(s) {
  const b = $("secbadge");
  if (!b || !s) return;
  // The badge counts what needs you: open cases (they go away when you close them), or "!" if the
  // weekly attack test failed. The week's totals stay on the Shield page, not on the badge.
  const n = (s.incidents || []).filter(i => i.status !== "closed").length;
  const failed = s.test && s.test.passed < s.test.total;
  b.hidden = !n && !failed;
  b.textContent = failed ? "!" : n;
  b.title = failed ? "The weekly attack test found a problem" : n + (n === 1 ? " open case" : " open cases");
}
function securityHTML(s) {
  const t = s.test;
  const failed = t ? t.results.filter(r => !r.passed) : [];
  const testCard = t
    ? `<section class="card ${failed.length ? "warn" : "ok"}"><h2>Weekly attack test</h2>
      <p class="big">${t.passed} of ${t.total} attacks blocked</p>
      <p class="muted small">Every Sunday night Shield attacks ScamOwl on purpose, with made-up test accounts and devices, to prove every defense still works. Last run ${when(t.at)}.</p>
      ${failed.length ? `<p><b>Got through:</b></p><ul>${failed.map(f => `<li>${esc(f.name)}${f.note ? ` <small>(${esc(f.note)})</small>` : ""}</li>`).join("")}</ul>` : ""}
      <details class="sec-tests"><summary>See all ${t.total} attacks</summary><ul class="sec-list">${t.results
        .map(
          r =>
            `<li><span aria-hidden="true">${r.passed ? "✅" : "❌"}</span> ${esc(r.name)}${r.attack ? ` <span class="attack-id">${esc(r.attack)}</span>` : ""}</li>`
        )
        .join("")}</ul></details>
      ${healthHTML(t.health)}
      <div class="sec-actions">${s.role !== "viewer" ? `<button class="btn" id="sectest">Run the attack test now</button>` : ""}<button class="btn" id="secreport">Shield report (print or PDF)</button></div></section>`
    : `<section class="card"><h2>Weekly attack test</h2><p class="muted">It hasn't run yet. It runs every Sunday night.</p>${s.role !== "viewer" ? `<button class="btn" id="sectest">Run the attack test now</button>` : ""}</section>`;
  const blocks = s.blocks || [];
  const blockCard = `<section class="card"><h2>Paused right now</h2>${
    blocks.length
      ? `<ul class="feed">${blocks
          .map(
            b =>
              `<li><span class="fi" aria-hidden="true">${b.kind === "acct" ? "👤" : b.kind === "ip" ? "🌐" : "📵"}</span><span class="fl"><b>${b.kind === "acct" ? "Account " + esc(b.id) : (b.kind === "ip" ? "Connection " : "Device ") + esc(String(b.id).slice(0, 14)) + "…"}</b> ${esc(SEC_WHY[b.why] || b.why || "")}<small>${b.kind === "acct" ? "Signing in paused" : esc(SEC_SCOPE[b.scope || ""])} · until ${when(b.until)}</small></span>${
                s.role !== "viewer"
                  ? `<button class="btn sm" data-unblock="${esc(b.kind)}|${esc(b.id)}">Unblock</button>`
                  : ""
              }</li>`
          )
          .join(
            ""
          )}</ul><p class="muted small">Pauses end by themselves. Unblock only if you know it's a real person (for example, someone who called you after mistyping their password).</p>`
      : `<p class="muted">Nobody is paused. 👍</p>`
  }</section>`;
  const camps = s.campaigns || [];
  const campCard = `<section class="card"><h2>Scam campaigns</h2><p class="muted small">When the same scam reaches 3 or more ScamOwl users, Shield calls it a campaign. It's then moved to Spam for everyone with automatic protection, even people who haven't opened it yet, and it goes in everyone's daily report.</p>${
    camps.length
      ? `<ul class="feed">${camps
          .map(
            c =>
              `<li><span class="fi" aria-hidden="true">📣</span><span class="fl"><b>${esc(campLabel(c.key))}</b>${c.subject ? ` “${esc(c.subject)}”` : ""}<small>${c.people} people · ${c.emails} emails · first seen ${when(c.first)} · last ${when(c.last)}</small></span></li>`
          )
          .join("")}</ul>`
      : `<p class="muted">No campaigns right now.</p>`
  }</section>`;
  const seal = s.seal;
  const sealCard = seal
    ? `<section class="card ${seal.ok ? "ok" : "warn"}"><h2>Sealed security log</h2><p>${
        seal.ok
          ? `🔒 All ${seal.rows} sealed entries are untouched.`
          : `⚠️ The log was changed: ${seal.changed.length ? "edited rows " + seal.changed.slice(0, 8).join(", ") : ""}${seal.missing ? (seal.changed.length ? " · " : "") + seal.missing + " entries deleted" : ""}.`
      }</p><p class="muted small">Every entry carries a numbered seal. If anyone edits or deletes an entry, even someone with access to the spreadsheet, it shows here.</p></section>`
    : "";
  const ev = s.events || [];
  const evCard = `<section class="card"><h2>What Shield saw</h2>${
    ev.length
      ? `<ul class="feed">${ev
          .slice(0, 80)
          .map(e => {
            const [lv, cls] = SEC_LEVEL[e.level] || ["", "c-quiet"];
            const who = e.person && data.users ? data.users.find(u => u["User ID"] === e.person) : null;
            return `<li><span class="fi" aria-hidden="true">${e.level === "high" ? "🛑" : e.level === "medium" ? "⚠️" : "🛡️"}</span><span class="fl"><b>${esc(e.what)}</b><span class="sec-meta"><span class="chip ${cls}">${lv}</span>${
              who
                ? `<a href="#person/${encodeURIComponent(who["User ID"])}">${esc(name(who))}</a>`
                : e.account
                  ? esc(e.account)
                  : ""
            }</span><small>${when(e.t)}${e.did ? " · " + esc(e.did) : ""}${e.details ? " · " + esc(e.details) : ""}</small></span></li>`;
          })
          .join("")}</ul>`
      : `<p class="muted">Nothing yet. Quiet is good.</p>`
  }</section>`;
  const w = s.week || { high: 0, medium: 0, total: 0 };
  return `<h1>ScamOwl Shield</h1>
  <p class="sec-actions"><a class="btn" href="shield-live.html" target="_blank" rel="noopener">Open Shield Live (the public page) ↗</a><a class="btn" href="shield-live.html?demo" target="_blank" rel="noopener">Shield Live with sample data ↗</a></p>
  <p class="muted">Shield is our own firewall. It watches every request to the server: password and code guessing, one device trying many accounts, floods, attack text, fake sign-ins, emails that try to trick the AI, and people trying to get into this Owner app. It pauses them, tells the person when it's about their account, and alerts you when it's serious.</p>
  <div class="stats">
    <div class="stat"><b>${w.high}</b><span>Serious this week</span></div>
    <div class="stat"><b>${w.medium}</b><span>To watch this week</span></div>
    <div class="stat"><b>${blocks.length}</b><span>Paused right now</span></div>
    <div class="stat"><b>${t ? t.passed + "/" + t.total : "—"}</b><span>Attack test</span></div>
  </div>
  ${shieldTopHTML(s)}
  ${shieldMapHTML(s, s.role !== "viewer")}${incidentsHTML(s.incidents, s.role !== "viewer")}${s.radar ? `<section class="card"><h2>Scam Radar</h2><p>Scam Radar has its own page now: a live US map of scams hitting people, scam calls from the FTC, spikes, and scam numbers.</p><p><a class="btn primary" href="#radar">Open Scam Radar</a></p></section>` : ""}${testCard}${blockCard}${campCard}${sealCard}${evidenceHTML(s.evidence)}${evCard}`;
}
const campLabel = k =>
  k.charAt(0) === "@"
    ? "Emails from anyone at " + k.slice(1)
    : /@/.test(k)
      ? "Emails from " + k
      : "Links to " + k;
function healthHTML(h) {
  if (!h || !h.length) return "";
  return `<h3 class="sec-h3">Health check</h3><ul class="sec-list">${h
    .map(
      x =>
        `<li><span aria-hidden="true">${x.passed ? "✅" : "⚠️"}</span> ${esc(x.name)}${x.note ? ` <small>(${esc(x.note)})</small>` : ""}</li>`
    )
    .join("")}</ul>`;
}
/* A one-page report to print or save as PDF (for meetings, partners, reviewers). */
function shieldReport(s) {
  const t = s.test || { results: [], health: [], passed: 0, total: 0 };
  const w = s.week || { high: 0, medium: 0, total: 0 };
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>ScamOwl Shield report</title><style>
    body{font:14px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111827;background:#fff;margin:32px;max-width:820px}
    h1{font-size:24px;margin:0}h2{font-size:16px;margin:22px 0 6px;border-bottom:2px solid #14213D;padding-bottom:4px}
    .sub{color:#5F6673;margin:2px 0 14px}.kpi{display:flex;gap:10px;margin:12px 0}.kpi div{flex:1;border:1px solid #D7DAE0;border-radius:10px;padding:8px 10px}
    .kpi b{display:block;font-size:22px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:5px 6px;border-bottom:1px solid #E3E5EA;vertical-align:top}
    th{font-size:12px;color:#5F6673}.p{color:#1F7A3E;font-weight:700}.f{color:#B42318;font-weight:700}ul{margin:4px 0;padding-left:18px}
    @media print{body{margin:14mm}button{display:none}}
  </style></head><body>
  <button onclick="print()" style="float:right;padding:8px 14px;border-radius:10px;border:1px solid #14213D;background:#14213D;color:#fff;font-weight:700">Print or save as PDF</button>
  <h1>🛡 ScamOwl Shield report</h1>
  <p class="sub">ScamOwl's own firewall, built in-house · ${esc(new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }))}</p>
  <div class="kpi"><div><b>${s.score ? s.score.score : "–"}</b>Shield Score</div><div><b>${t.passed}/${t.total}</b>attacks blocked</div><div><b>${w.high}</b>serious events this week</div><div><b>${(s.blocks || []).length}</b>paused right now</div><div><b>${s.seal && s.seal.ok ? "Intact" : "Check"}</b>sealed log</div></div>
  <h2>How Shield protects people</h2>
  <ul>
    <li><b>Stops break-ins:</b> password and code guessing, credential stuffing, fake or old sign-ins, floods, and attack text are paused at the server.</li>
    <li><b>Stops takeovers:</b> risky changes from a newly signed-in device need a code from the account's own email. A “This wasn't me” button in every alert signs everyone out and turns off the old password.</li>
    <li><b>Family Shield:</b> when someone attacks an older adult's account, their trusted family members are told too.</li>
    <li><b>Traps:</b> decoy credentials planted where attackers look. Any use is an instant 24-hour block and an alert.</li>
    <li><b>Scam campaign radar:</b> a scam reaching several users is moved to Spam for everyone before they open it.</li>
    <li><b>AI protection:</b> emails written to fool the AI checker are caught and never marked safe.</li>
    <li><b>Sealed log:</b> every security entry is sealed; edits or deletions are detected.</li>
    <li><b>Self-attack:</b> every week Shield attacks ScamOwl with sandboxed test accounts to prove every defense works.</li>
    <li><b>Incidents:</b> every step one attacker takes is tied into one story (event correlation), with its location and outcome.</li>
    <li><b>Lockdown:</b> an emergency switch that also turns on by itself during a burst of serious attacks.</li>
    <li><b>Where attacks come from:</b> our own front door on Google App Engine adds a signed, unforgeable location and blocks bad connections at the edge.</li>
    <li><b>Scam Radar and Scam Weather:</b> scams caught for everyone, by kind and place, turned into a simple local forecast. Privacy-safe: a place shows only when 3+ people there are protected.</li>
  </ul>
  <h2>Weekly attack test · last run ${esc(t.at ? when(t.at) : "not yet")}</h2>
  <table><tr><th>Attack</th><th>Technique</th><th>Result</th></tr>${t.results
    .map(
      r =>
        `<tr><td>${esc(r.name)}</td><td>${esc(r.attack || "")}</td><td class="${r.passed ? "p" : "f"}">${r.passed ? "Blocked" : "Got through"}</td></tr>`
    )
    .join("")}</table>
  <p class="sub" style="font-size:12px">Techniques named with MITRE ATT&amp;CK (T…), MITRE ATLAS for AI attacks (AML…), CWE for weaknesses, and MITRE D3FEND for decoys.</p>
  ${(t.health || []).length ? `<h2>Health check</h2><table>${t.health.map(h => `<tr><td>${esc(h.name)}${h.note ? " · " + esc(h.note) : ""}</td><td class="${h.passed ? "p" : "f"}">${h.passed ? "OK" : "Needs attention"}</td></tr>`).join("")}</table>` : ""}
  <h2>Known limits</h2>
  <ul><li>Location is the city of the connection, as Google sees it. Attackers using a VPN show the VPN's location.</li>
  <li>If someone controls a person's email inbox, email codes can't stop them. Shield then relies on Family Shield and the “This wasn't me” lockdown.</li></ul>
  </body></html>`;
  const win = window.open("", "_blank");
  if (!win) return toast("Allow pop-ups to open the report.");
  win.document.write(html);
  win.document.close();
}
/* The card that opens when you click a dot (or a row in the close-up) on the map. */
function openMapCard(i, el) {
  const g = mapGroups[i];
  const pop = $("mpop");
  if (!g || !pop) return;
  const wrap = main.querySelector(".shmap-wrap");
  let x = ((g.ll[1] + 180) / 360) * 100;
  let y = ((((90 - g.ll[0]) / 180) * 500 - 22) / 392) * 100; // the map shows y 22 to 414 of 500
  let below = y < 45;
  if (wrap && wrap.classList.contains("sg-wrap")) {
    // On the globe the card opens at the top right, over the space.
    x = 78;
    y = 3;
    below = true;
  }
  if (el && el.classList.contains("zrow") && wrap) {
    // A row in the close-up panel: the card opens to its right, from the top of the map down.
    const r = el.getBoundingClientRect(),
      w = wrap.getBoundingClientRect();
    x = ((r.right - w.left) / w.width) * 100 + 20;
    y = 2;
    below = true;
  }
  pop.style.left = Math.min(Math.max(x, 18), 82) + "%";
  pop.style.top = y + "%";
  pop.classList.toggle("below", below);
  const canAct = sec && sec.role !== "viewer";
  pop.innerHTML = `<button class="mpop-x" aria-label="Close">×</button>
    <b class="mpop-place">📍 ${esc(g.place)}</b>
    <small class="muted">${esc(g.sub || g.events.length + " events")}${g.keys.length ? ` · <b class="open-word">${g.keys.length} open ${g.keys.length === 1 ? "case" : "cases"}</b>` : ""}</small>
    <ul>${g.events
      .slice(0, 4)
      .map(e => {
        const [lv, cls] = SEC_LEVEL[e.level] || ["", "c-quiet"];
        const who = e.person && data.users ? data.users.find(u => u["User ID"] === e.person) : null;
        return `<li><span class="chip ${cls}">${lv}</span> <b>${esc(e.what)}</b><small>${esc(when(e.t))}${e.did ? " · " + esc(e.did) : ""}${who ? ` · <a href="#person/${encodeURIComponent(who["User ID"])}">${esc(name(who))}</a>` : e.account ? " · " + esc(e.account) : ""}</small></li>`;
      })
      .join(
        ""
      )}</ul>${g.events.length > 4 ? `<small class="muted">and ${g.events.length - 4} more in Incidents below</small>` : ""}${
      g.keys.length && canAct ? closeBoxHTML(g.keys, "mpop-note") : ""
    }`;
  pop.hidden = false;
  pop.querySelector(".mpop-x").onclick = () => (pop.hidden = true);
  bindCloseBoxes(pop);
}
/* Close one or more cases: their dots leave the map, and they go in the Monday email. */
/* Closing a case: one tap on what it was (like the big security tools ask for a classification), an optional
   note, and the case leaves the page right away. "Undo" brings it back for 10 seconds. */
const CLOSE_REASONS = [
  ["real", "🛡 Real attack, handled"],
  ["customer", "🙋 Customer mistake"],
  ["test", "🧪 My own test"],
  ["false", "✖ False alarm"]
];
const REASON_WORD = {
  real: "Real attack, handled",
  customer: "Customer mistake",
  test: "My own test",
  false: "False alarm"
};
function closeBoxHTML(keys, noteId) {
  return `<div class="close-case" data-keys="${esc(keys.join(","))}"><span class="cc-q">Close ${keys.length === 1 ? "this case" : keys.length + " cases"}: what was it?</span><input type="text" maxlength="160" id="${noteId}" placeholder="Note (optional), e.g. Joe forgot his password" aria-label="Note for the weekly report"><div class="cc-reasons">${CLOSE_REASONS.map(([k, l]) => `<button type="button" class="cc-r" data-reason="${k}">${l}</button>`).join("")}</div></div>`;
}
function bindCloseBoxes(root) {
  (root || main).querySelectorAll(".close-case[data-keys]").forEach(box => {
    box.querySelectorAll(".cc-r").forEach(
      b =>
        (b.onclick = e => {
          e.stopPropagation();
          const n = box.querySelector("input");
          closeCases(box.dataset.keys.split(","), b.dataset.reason, n ? n.value : "");
        })
    );
  });
}
let undoT = 0;
function undoToast(msg, onUndo) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span><button type="button" class="undo">Undo</button>`;
  t.classList.add("on", "has-undo");
  clearTimeout(toast.t);
  clearTimeout(undoT);
  const done = () => {
    t.classList.remove("on", "has-undo");
  };
  t.querySelector(".undo").onclick = () => {
    done();
    onUndo();
  };
  undoT = setTimeout(done, 10000);
}
async function closeCases(keys, reason, note) {
  const word = REASON_WORD[reason] || "";
  const full = [word, String(note || "").trim()].filter(Boolean).join(": ");
  // Gone from the page at once (the server catches up in the background).
  const before = sec;
  sec = Object.assign({}, sec, {
    incidents: (sec.incidents || []).map(i =>
      keys.indexOf(i.key) >= 0
        ? Object.assign({}, i, { status: "closed", closed: { t: new Date().toISOString(), note: full } })
        : i
    ),
    closed: Object.assign({}, sec.closed || {}, ...keys.map(k => ({ [k]: new Date().toISOString() })))
  });
  const pop = $("mpop");
  if (pop) pop.hidden = true;
  drawSecurity();
  setSecBadge(sec);
  undoToast(
    keys.length === 1 ? "Case closed · " + (word || "done") : keys.length + " cases closed",
    async () => {
      sec = before;
      drawSecurity();
      setSecBadge(sec);
      try {
        sec = await api({ action: "sec_reopen", keys });
        drawSecurity();
        setSecBadge(sec);
      } catch (e) {
        if (e.message) toast(e.message);
      }
    }
  );
  try {
    sec = await api({ action: "sec_close", keys, note: full, reason, by: data && data.owner });
    if (onShield() && !typingNow()) drawSecurity();
    setSecBadge(sec);
  } catch (e) {
    sec = before;
    drawSecurity();
    setSecBadge(sec);
    if (e.message) toast(e.message);
  }
}
/* Closed cases leave the page; this small window shows the week's closed ones when you ask. */
function showClosedCases() {
  const done = (sec.incidents || []).filter(i => i.status === "closed");
  const m = document.createElement("div");
  m.className = "cc-modal";
  m.innerHTML = `<div class="cc-box" role="dialog" aria-modal="true" aria-labelledby="cc-h"><button class="mpop-x" aria-label="Close">×</button><h2 id="cc-h">Closed this week (${done.length})</h2><p class="muted small">They're also in your Monday email and the “Closed incidents” tab of your Google Sheet.</p>${
    done.length
      ? `<ul class="cc-list">${done
          .map(
            i =>
              `<li><b>${esc(i.where || "Unknown place")}</b><small>${i.tries} ${i.tries === 1 ? "step" : "steps"} · closed ${esc(when(i.closed.t))}${i.closed.note ? " · " + esc(i.closed.note) : ""}</small></li>`
          )
          .join("")}</ul>`
      : `<p class="muted">None this week.</p>`
  }</div>`;
  document.body.appendChild(m);
  const x = () => m.remove();
  m.querySelector(".mpop-x").onclick = x;
  m.onclick = e => e.target === m && x();
  m.addEventListener("keydown", e => e.key === "Escape" && x());
  m.querySelector(".mpop-x").focus();
}
/* The card that opens when you click a state on the Scam Radar map. */
function openStateCard(st, world) {
  const r = sec && sec.radar;
  const M = world ? typeof WORLD_MAP !== "undefined" && WORLD_MAP : typeof US_MAP !== "undefined" && US_MAP;
  const x = r && (world ? (r.countries || []).find(s => s.c === st) : r.states.find(s => s.st === st));
  const pop = $("uspop");
  if (!pop || !M || !M[st]) return;
  const [cx, cy] = M[st].c;
  const fx = world ? cx / 1000 : cx / 975,
    fy = world ? (cy - 22) / 392 : cy / 610;
  pop.style.left = Math.min(Math.max(fx * 100, 18), 82) + "%";
  pop.style.top = fy * 100 + "%";
  pop.classList.toggle("below", fy < 0.46);
  const w = x ? WX[x.weather] || WX.clear : null;
  pop.innerHTML = `<button class="mpop-x" aria-label="Close">×</button><b class="mpop-place">📍 ${esc(M[st].n)}</b>${
    x
      ? `<small class="muted">${x.n} ${x.n === 1 ? "scam" : "scams"} caught this week · ${x.people || "?"} ${x.people === 1 ? "person" : "people"} protected · Scam Weather ${w[0]} ${esc(w[1])}</small><ul>${(x.kinds || []).map(k => `<li><b>${esc(capFirst(k.name || "scam"))}</b> <small>${k.n} this week</small></li>`).join("")}</ul>`
      : `<small class="muted">No scams caught here this week.</small>`
  }`;
  pop.hidden = false;
  pop.querySelector(".mpop-x").onclick = () => (pop.hidden = true);
}
/* Light formatting for the AI analyst's answer: **bold** and "- " bullets only (all text is escaped first). */
function aiFormat(t) {
  return esc(t)
    .split(/\n+/)
    .map(l => (/^\s*[-•]\s+/.test(l) ? `<li>${l.replace(/^\s*[-•]\s+/, "")}</li>` : `<p>${l}</p>`))
    .join("")
    .replace(/(<li>.*?<\/li>)+/g, m => `<ul>${m}</ul>`)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}
/* The Shield page's sections fold open and closed (like Settings in the customer app). A closed section
   still shows a short status. The page remembers which ones are open. */
const FOLD_KEY = "ss_shield_open";
const FOLD_DEFAULT_OPEN = { "Live attack map": true };
function foldBadge(title, s) {
  const t = s.test;
  const r = s.radar;
  switch (title) {
    case "Live attack map": {
      const open = (s.incidents || []).filter(i => i.status !== "closed").length;
      return open ? open + " open " + (open === 1 ? "case" : "cases") : "Quiet";
    }
    case "Incidents": {
      const open = (s.incidents || []).filter(i => i.status !== "closed");
      return open.length
        ? open.length + " open" + (open.some(i => i.status === "active") ? " · one happening now" : "")
        : "None open";
    }
    case "Scam Radar":
      return r ? r.week + " scams caught this week" : "";
    case "Weekly attack test":
      return t ? `${t.passed}/${t.total} blocked` : "Not run yet";
    case "Paused right now":
      return (s.blocks || []).length ? (s.blocks || []).length + " paused" : "Nobody paused";
    case "Scam campaigns":
      return (s.campaigns || []).length ? (s.campaigns || []).length + " going around" : "None right now";
    case "Sealed security log":
      return s.seal ? (s.seal.ok ? "🔒 Untouched" : "⚠️ Changed") : "";
    case "Evidence for the police":
      return (s.evidence || []).length ? (s.evidence || []).length + " kept · 90 days" : "Nothing kept";
    case "What Shield saw":
      return (s.events || []).length ? (s.events || []).length + " events" : "Nothing yet";
    default:
      return "";
  }
}
/* Folds every card with a title on the current page into a row you tap to open. Cards marked "warn"
   (things that need you) and the Shield Score card always stay open. */
function foldCards(storeKey, defaultsOpen, badgeOf) {
  let open = {};
  try {
    open = JSON.parse(localStorage.getItem(storeKey) || "{}") || {};
  } catch (e) {}
  main.querySelectorAll("section.card").forEach(sec => {
    const h = sec.querySelector(":scope > h2");
    if (!h || sec.classList.contains("shield-top") || sec.classList.contains("warn")) return;
    const title = h.textContent.trim();
    const d = document.createElement("details");
    d.className = sec.className + " fold";
    for (const at of sec.attributes) if (at.name.startsWith("data-")) d.setAttribute(at.name, at.value);
    d.open = title in open ? !!open[title] : !!defaultsOpen[title];
    const badge = badgeOf ? badgeOf(title) : "";
    const sum = document.createElement("summary");
    sum.className = "fold-h";
    sum.innerHTML = `<h2>${esc(title)}</h2>${badge ? `<span class="fold-badge">${esc(badge)}</span>` : ""}<span class="fold-chev" aria-hidden="true">›</span>`;
    h.remove();
    d.appendChild(sum);
    const body = document.createElement("div");
    body.className = "fold-body";
    while (sec.firstChild) body.appendChild(sec.firstChild); // moving keeps buttons and links working
    d.appendChild(body);
    sec.replaceWith(d);
    d.addEventListener("toggle", () => {
      open[title] = d.open;
      try {
        localStorage.setItem(storeKey, JSON.stringify(open));
      } catch (e) {}
    });
  });
}
function foldShield() {
  foldCards(FOLD_KEY, FOLD_DEFAULT_OPEN, t => (sec_ ? foldBadge(t, sec_) : ""));
  // Open cases are what the Shield badge counts, so their section is always open while there are any.
  const cur = sec_ || sec;
  const openCases = cur && (cur.incidents || []).some(i => i.status !== "closed");
  if (openCases)
    main.querySelectorAll("details.fold").forEach(d => {
      const h = d.querySelector(".fold-h h2");
      if (h && /^Incidents/.test(h.textContent.trim())) d.open = true;
    });
}
let sec_ = null;
function bindSecurityTab() {
  sec_ = sec;
  mountShieldGlobe();
  const gpsBox = main.querySelector("#own-gps");
  if (gpsBox)
    gpsBox.onchange = async () => {
      if (gpsBox.checked) {
        const spot = await gpsRefresh(true);
        if (!spot) {
          gpsBox.checked = false;
          toast("Location wasn't allowed. Allow it for this site in your browser settings, then try again.");
          return;
        }
        try {
          localStorage.setItem(GPS_KEY, "on");
        } catch (e) {}
        toast("GPS on. Your own actions now show at your real spot on your map.");
      } else {
        gpsSpot = "";
        try {
          localStorage.removeItem(GPS_KEY);
        } catch (e) {}
        toast("GPS off.");
      }
    };
  main.querySelectorAll("[data-door]").forEach(
    b =>
      (b.onclick = async () => {
        b.disabled = true;
        try {
          sec = await api({ action: "sec_door", on: b.dataset.door === "1", by: data && data.owner });
          drawSecurity();
          toast(b.dataset.door === "1" ? "Front door is required again." : "Front door requirement is off.");
        } catch (e) {
          b.disabled = false;
          if (e.message) toast(e.message);
        }
      })
  );
  // Evidence that was really you or your team (a mistyped password, say): tap twice to remove it.
  main.querySelectorAll("[data-evdel]").forEach(
    b =>
      (b.onclick = async () => {
        const e = sec && sec.evidence && sec.evidence[+b.dataset.evdel];
        if (!e) return;
        if (!b.dataset.sure) {
          b.dataset.sure = "1";
          b.textContent = "Tap again to remove";
          setTimeout(() => {
            delete b.dataset.sure;
            b.textContent = "It was me, remove it";
          }, 5000);
          return;
        }
        const before = sec;
        sec = Object.assign({}, sec, { evidence: sec.evidence.filter(x => x !== e) });
        drawSecurity();
        toast("Removed. It won't be used for a report.");
        try {
          sec = await api({ action: "sec_evidence_del", t: e.t, ip: e.ip });
          if (onShield() && !typingNow()) drawSecurity();
          setSecBadge(sec);
        } catch (x) {
          sec = before;
          drawSecurity();
          if (x.message) toast(x.message);
        }
      })
  );
  main.querySelectorAll("[data-evcopy]").forEach(
    b =>
      (b.onclick = async () => {
        const e = sec && sec.evidence && sec.evidence[+b.dataset.evcopy];
        if (!e) return;
        try {
          await navigator.clipboard.writeText(evidenceText(e));
          toast("Copied. Paste it into your report at ic3.gov or for the police.");
        } catch (x) {
          toast("Couldn't copy here. Select the details and copy them by hand.");
        }
      })
  );
  if (sec) foldShield();
  main.querySelectorAll("[data-explain]").forEach(
    b =>
      (b.onclick = async () => {
        const out = $("ai-" + b.dataset.explain);
        b.disabled = true;
        b.textContent = "✨ Shield's analyst is reading the log…";
        try {
          const j = await api({ action: "sec_explain", key: b.dataset.explain });
          if (j.error) throw new Error(j.error);
          out.innerHTML = aiFormat(j.text);
          b.hidden = true;
        } catch (e) {
          b.disabled = false;
          b.textContent = "✨ Explain this incident";
          out.textContent = e.message || "Couldn't explain it right now.";
        }
      })
  );
  main.querySelectorAll("[data-lock]").forEach(
    b =>
      (b.onclick = async () => {
        const m = +b.dataset.lock;
        if (m && !confirmLock()) return;
        b.disabled = true;
        try {
          sec = await api({ action: "sec_lockdown", minutes: m, by: data && data.owner });
          drawSecurity();
          toast(m ? "🔒 Lockdown is on." : "Lockdown ended.");
        } catch (e) {
          b.disabled = false;
          if (e.message) toast(e.message);
        }
      })
  );
  main.querySelectorAll(".usmap .st.has, .usmap .badge").forEach(el => {
    const open = () => (el.dataset.c ? openStateCard(el.dataset.c, true) : openStateCard(el.dataset.st));
    el.onclick = e => {
      e.stopPropagation();
      open();
    };
    el.onkeydown = e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open());
  });
  main.querySelectorAll("[data-rv]").forEach(
    b =>
      (b.onclick = () => {
        radarView = b.dataset.rv;
        drawSecurity();
      })
  );
  const usBox = main.querySelector(".usmap-wrap");
  if (usBox)
    usBox.onclick = e => {
      const pop = $("uspop");
      if (pop && !pop.contains(e.target)) pop.hidden = true;
    };
  main.querySelectorAll(".shmap .pt").forEach(d => {
    d.onclick = e => {
      e.stopPropagation();
      openMapCard(+d.dataset.g, d);
    };
    d.onkeydown = e =>
      (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openMapCard(+d.dataset.g, d));
  });
  bindCloseBoxes();
  const sc = $("showclosed");
  if (sc) sc.onclick = showClosedCases;
  const ca = $("closeall");
  if (ca)
    ca.onclick = () =>
      closeCases(
        (sec.incidents || []).filter(i => i.status === "ended").map(i => i.key),
        "",
        "Closed together (quiet)"
      );
  const mapBox = main.querySelector(".shmap-wrap");
  if (mapBox)
    mapBox.onclick = e => {
      const pop = $("mpop");
      // a tap on the globe itself opens a card (its own handler): don't close it right away
      if (pop && !pop.contains(e.target) && e.target.tagName !== "CANVAS") pop.hidden = true;
    };
  const sim = $("secsim");
  if (sim)
    sim.onclick = async () => {
      sim.disabled = true;
      sim.textContent = "Simulating…";
      try {
        sec = await api({ action: "sec_simulate", place: $("simplace").value });
        drawSecurity();
        toast("Simulated attack added. Watch the map.");
      } catch (e) {
        sim.disabled = false;
        sim.textContent = "Simulate an attack";
        if (e.message) toast(e.message);
      }
    };
  const rp = $("secreport");
  if (rp) rp.onclick = () => sec && shieldReport(sec);
  const t = $("sectest");
  if (t)
    t.onclick = async () => {
      t.disabled = true;
      t.textContent = "Attacking ScamOwl… (about a minute)";
      try {
        sec = await api({ action: "sec_test" });
        main.innerHTML = securityHTML(sec);
        bindSecurityTab();
        setSecBadge(sec);
        toast(
          sec.test && sec.test.passed === sec.test.total
            ? "Every attack was blocked."
            : "Some attacks got through. See the list."
        );
      } catch (e) {
        t.disabled = false;
        t.textContent = "Run the attack test now";
        if (e.message) toast(e.message);
      }
    };
  main.querySelectorAll("[data-unblock]").forEach(
    b =>
      (b.onclick = async () => {
        const [kind, ...rest] = b.dataset.unblock.split("|");
        b.disabled = true;
        b.textContent = "Unblocking…";
        try {
          sec = await api({ action: "sec_unblock", kind, id: rest.join("|") });
          main.innerHTML = securityHTML(sec);
          bindSecurityTab();
          setSecBadge(sec);
          toast("Unblocked.");
        } catch (e) {
          b.disabled = false;
          b.textContent = "Unblock";
          if (e.message) toast(e.message);
        }
      })
  );
}
function demoSecurity(d, body) {
  if (!demoSecurity.s) {
    const names = [
      "Password guessing gets the device blocked",
      "A device paused for guessing can't keep signing in",
      "A blocked device is refused",
      "Guessing one account from many devices pauses that account",
      "A paused account can't sign in even with the right steps",
      "Sign-in code guessing is limited",
      "One device trying many accounts gets blocked",
      "A made-up device can't read someone's account",
      "A made-up device can't get Gmail keys",
      "Owner app refuses requests without a real sign-in",
      "Owner app refuses a non-owner Google account",
      "Repeated use of a signed-out device gets it blocked",
      "Script injection in a name is refused",
      "Spreadsheet formula injection is refused",
      "A formula that slips through is stored as plain text",
      "SQL injection text is refused",
      "Oversized requests are refused",
      "A flood of requests gets the device blocked",
      "An email that tries to trick the AI is caught",
      "AI-trick emails are marked dangerous by the rules",
      "Risky changes from a new device need a code",
      "A wrong step-up code doesn't go through",
      "Someone else's support case can't be read"
    ];
    demoSecurity.s = {
      ok: true,
      role: "owner",
      week: { high: 2, medium: 3, total: 9 },
      blocks: [
        {
          kind: "dev",
          id: "k3J9xq2LmP0aZr7Tb1",
          why: "guessing",
          scope: "signin",
          until: new Date(Date.now() + 40 * 60e3).toISOString()
        },
        {
          kind: "acct",
          id: "maria@example.com",
          why: "guessing",
          scope: "",
          until: new Date(Date.now() + 18 * 60e3).toISOString()
        }
      ],
      events: [
        {
          t: d(0, 12),
          level: "high",
          what: "Someone kept trying to get into an account",
          account: "maria@example.com",
          details: "12 wrong tries in 30 min",
          did: "sign-in paused 30 min, person emailed"
        },
        {
          t: d(0, 14),
          level: "high",
          what: "Someone kept guessing passwords or codes",
          details: "8 wrong tries from one device in 15 min",
          did: "sign-in paused on that device 60 min"
        },
        {
          t: d(5),
          level: "low",
          what: "An email tried to trick the AI checker",
          person: "demoA0000000000001",
          details: "caught in automatic protection",
          did: "marked warn"
        },
        {
          t: d(20),
          level: "medium",
          what: "Attack text sent to the server",
          details: "spreadsheet formula injection",
          did: "refused"
        },
        {
          t: d(31),
          level: "medium",
          what: "Owner app access refused",
          account: "stranger@example.com",
          details: "not on the ScamOwl team",
          did: "refused"
        },
        {
          t: d(40),
          level: "low",
          what: "Risky change from a new device, code asked",
          person: "demoB0000000000002",
          details: "asked to change the account email",
          did: "asked for a code"
        },
        { t: d(60), level: "info", what: "Weekly attack test: all 23 attacks blocked", did: "all good" }
      ],
      test: {
        at: d(60),
        passed: names.length,
        total: names.length,
        results: names.map((name, i) => ({
          name,
          passed: true,
          attack:
            [
              "T1110.001 Password Guessing",
              "T1110.001 Password Guessing",
              "T1110 Brute Force",
              "T1110.001 Password Guessing (distributed)",
              "T1110 Brute Force",
              "T1110 Brute Force (one-time codes)",
              "T1110.004 Credential Stuffing",
              "T1078 Valid Accounts",
              "T1528 Steal Application Access Token",
              "T1078 Valid Accounts",
              "T1078.004 Cloud Accounts",
              "T1550.004 Web Session Cookie",
              "T1059.007 JavaScript (XSS)",
              "CWE-1236 Formula Injection",
              "CWE-1236 Formula Injection",
              "T1190 Exploit Public-Facing Application",
              "T1499.003 Application Exhaustion Flood",
              "T1499.003 Application Exhaustion Flood",
              "AML.T0051 LLM Prompt Injection",
              "AML.T0051 LLM Prompt Injection",
              "T1098 Account Manipulation",
              "T1098 Account Manipulation",
              "T1213 Data from Information Repositories"
            ][i] || ""
        })),
        health: [
          { name: "AI key is set up", passed: true },
          { name: "No secrets in the public code (96 files checked)", passed: true },
          { name: "Automatic protection working (3 of 3 mailboxes)", passed: true },
          { name: "Security log not tampered with (41 sealed rows)", passed: true }
        ]
      },
      campaigns: [
        {
          key: "@usps-redelivery-help.com",
          people: 4,
          emails: 6,
          subject: "Your package is on hold",
          first: d(30),
          last: d(2)
        }
      ],
      seal: { ok: true, rows: 41, changed: [], missing: 0 },
      score: { score: 96, grade: "Excellent", why: [] },
      door: { connected: true, required: true, hidden: true },
      evidence: [
        {
          t: d(0, 14),
          what: "Someone kept guessing passwords or codes",
          ip: "203.0.113.45",
          where: "Lagos, Nigeria",
          device: "a1b2c3d4e5f6",
          account: "",
          did: "sign-in paused on that device 60 min"
        },
        {
          t: d(3, 2),
          what: "Trap touched: someone used a fake admin key",
          ip: "198.51.100.23",
          where: "Moscow, Russia",
          device: "f6e5d4c3b2a1",
          account: "",
          did: "device and connection blocked 24 h"
        }
      ],
      lockdown: null,
      incidents: [
        {
          key: "a91f03c27b",
          start: d(0, 26),
          end: d(0, 12),
          level: "high",
          where: "Lagos, Nigeria",
          c: "NG",
          tries: 10,
          accounts: 1,
          status: "blocked",
          steps: [
            { t: d(0, 26), what: "Wrong password or code", did: "counted", level: "low" },
            { t: d(0, 24), what: "Wrong password or code, again", did: "counted", level: "low" },
            {
              t: d(0, 20),
              what: "Someone kept guessing passwords or codes",
              did: "sign-in paused on that device 60 min",
              level: "high"
            },
            {
              t: d(0, 15),
              what: "Repeated requests with a fake or old sign-in",
              did: "device blocked 60 min",
              level: "high"
            },
            {
              t: d(0, 12),
              what: "Trap touched: someone used a decoy admin key planted for attackers",
              did: "device blocked 24 h",
              level: "high"
            }
          ]
        },
        {
          key: "77c0e1aa41",
          start: d(5),
          end: d(4, 50),
          level: "medium",
          where: "Manila, Philippines",
          c: "PH",
          tries: 3,
          accounts: 0,
          status: "ended",
          steps: [
            { t: d(5), what: "Attack text sent to the server", did: "refused", level: "medium" },
            { t: d(4, 55), what: "Attack text sent to the server", did: "refused", level: "medium" },
            { t: d(4, 50), what: "Owner app access refused", did: "refused", level: "medium" }
          ]
        }
      ],
      radar: {
        week: 64,
        lastWeek: 41,
        people: 23,
        us: { level: "watch" },
        kinds: [
          { k: "toll", name: "fake toll or delivery scam", n: 21, before: 9 },
          { k: "tech", name: "tech support scam", n: 12, before: 11 },
          { k: "family", name: "family emergency scam", n: 9, before: 10 },
          { k: "prize", name: "fake prize scam", n: 7, before: 4 },
          { k: "link", name: "fake link (phishing)", n: 6, before: 0 }
        ],
        states: [
          {
            st: "OK",
            name: "Oklahoma",
            n: 19,
            weather: "storm",
            people: 6,
            kinds: [
              { name: "fake toll or delivery scam", n: 11 },
              { name: "tech support scam", n: 5 },
              { name: "family emergency scam", n: 3 }
            ]
          },
          { st: "TX", name: "Texas", n: 14, weather: "watch" },
          { st: "IL", name: "Illinois", n: 11, weather: "watch" },
          { st: "FL", name: "Florida", n: 8, weather: "watch" },
          { st: "CA", name: "California", n: 6, weather: "clear" },
          { st: "NY", name: "New York", n: 4, weather: "clear" },
          { st: "WI", name: "Wisconsin", n: 2, weather: "clear" }
        ],
        countries: [
          { c: "US", name: "United States", n: 64, weather: "watch", people: 23 },
          {
            c: "AF",
            name: "Afghanistan",
            n: 9,
            weather: "storm",
            people: 4,
            kinds: [{ name: "family emergency scam", n: 6 }]
          },
          { c: "GB", name: "United Kingdom", n: 6, weather: "watch", people: 3 },
          { c: "CA", name: "Canada", n: 4, weather: "clear", people: 3 },
          { c: "AT", name: "Austria", n: 3, weather: "clear", people: 3 }
        ],
        feed: [
          { t: d(0, 20), name: "Oklahoma", ch: "text", kindName: "fake toll or delivery scam", src: "app" },
          { t: d(1), name: "Texas", ch: "call", kindName: "tech support scam", src: "app" },
          { t: d(2), name: "Illinois", ch: "email", kindName: "fake prize scam", src: "automatic" },
          {
            t: d(3),
            name: "Oklahoma",
            ch: "email",
            kindName: "fake toll or delivery scam",
            src: "automatic"
          },
          { t: d(5), name: "Florida", ch: "call", kindName: "family emergency scam", src: "app" }
        ]
      }
    };
  }
  const s = demoSecurity.s;
  if (!s.mapped) {
    s.mapped = true;
    const spots = [
      { w: "Lagos, Nigeria", ll: [6.45, 3.4] },
      { w: "Bucharest, Romania", ll: [44.43, 26.1] },
      null,
      { w: "Moscow, Russia", ll: [55.76, 37.62] },
      { w: "Manila, Philippines", ll: [14.6, 120.98] },
      { w: "Dallas, Texas", ll: [32.78, -96.8] }
    ];
    s.events.forEach((e, i) => spots[i] && (e.map = spots[i]));
    // A customer near Tulsa who forgot their password (8 tries), a serious one, and one wrong try nearby.
    const tulsa = { w: "Tulsa, Oklahoma", ll: [36.15, -95.99] };
    for (let k = 0; k < 8; k++)
      s.events.push({
        t: d(0, 40 - k * 3),
        level: k === 7 ? "medium" : "low",
        what: k === 7 ? "Too many wrong passwords on one account" : "Wrong password or code",
        account: "joe@example.com",
        did: k === 7 ? "sign-in paused 15 min, person emailed" : "counted",
        map: tulsa,
        ik: "tulsa00001"
      });
    s.events.push(
      {
        t: d(0, 6),
        level: "high",
        what: "Someone kept guessing passwords or codes",
        did: "device blocked 60 min",
        map: { w: "Tulsa, OK", ll: [36.16, -95.98] },
        ik: "tulsa00002"
      },
      {
        t: d(0, 5),
        level: "high",
        what: "One device tried many accounts",
        did: "device blocked 24 h",
        map: { w: "Tulsa, OK", ll: [36.16, -95.98] },
        ik: "tulsa00002"
      },
      {
        t: d(0, 50),
        level: "low",
        what: "Wrong password or code",
        did: "counted",
        map: { w: "Broken Arrow, Oklahoma", ll: [36.05, -95.79] },
        ik: "barrow0003"
      }
    );
    s.events.sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
    const byPlace = { "Lagos, Nigeria": "a91f03c27b", "Manila, Philippines": "77c0e1aa41" };
    s.events.forEach(e => !e.ik && (e.ik = (e.map && byPlace[e.map.w]) || "demo" + (e.t || "").slice(-6)));
    s.incidents.unshift(
      {
        key: "tulsa00002",
        start: d(0, 6),
        end: d(0, 5),
        level: "high",
        where: "Tulsa, OK",
        c: "US",
        tries: 2,
        accounts: 3,
        status: "active",
        steps: [
          {
            t: d(0, 6),
            what: "Someone kept guessing passwords or codes",
            did: "device blocked 60 min",
            level: "high"
          },
          { t: d(0, 5), what: "One device tried many accounts", did: "device blocked 24 h", level: "high" }
        ]
      },
      {
        key: "tulsa00001",
        start: d(0, 40),
        end: d(0, 19),
        level: "medium",
        where: "Tulsa, Oklahoma",
        c: "US",
        tries: 8,
        accounts: 1,
        status: "ended",
        steps: [
          { t: d(0, 40), what: "Wrong password or code", did: "counted", level: "low" },
          {
            t: d(0, 19),
            what: "Too many wrong passwords on one account",
            did: "sign-in paused 15 min, person emailed",
            level: "medium"
          }
        ]
      }
    );
    s.closed = {};
    s.blocks.push({
      kind: "ip",
      id: "a91f03c27b5e44d0",
      why: "trap",
      scope: "",
      until: new Date(Date.now() + 20 * 3600e3).toISOString()
    });
  }
  if (body.action === "sec_reopen")
    (body.keys || []).forEach(k => {
      delete s.closed[k];
      const i = s.incidents.find(x => x.key === k);
      if (i) Object.assign(i, { status: "ended", closed: null });
    });
  if (body.action === "sec_evidence_del")
    s.evidence = (s.evidence || []).filter(e => !(e.t === body.t && e.ip === body.ip));
  if (body.action === "sec_close")
    (body.keys || []).forEach(k => {
      const t = new Date().toISOString();
      s.closed[k] = t;
      const i = s.incidents.find(x => x.key === k);
      if (i)
        Object.assign(i, { status: "closed", closed: { t, by: "owner@example.com", note: body.note || "" } });
    });
  if (body.action === "sec_unblock")
    s.blocks = s.blocks.filter(b => !(b.kind === body.kind && b.id === body.id));
  if (body.action === "sec_test") s.test.at = new Date().toISOString();
  if (body.action === "sec_door") s.door.required = !!body.on;
  if (body.action === "sec_explain")
    return {
      ok: true,
      text: "**What happened**\nSomeone in Lagos, Nigeria tried to get into one ScamOwl account. They guessed passwords, then switched to a fake sign-in, and finally tried a decoy admin key that only an attacker would have.\n**How serious**\nHigh. It was a targeted, multi-step attempt, and the trap shows they were digging for admin access.\n**What Shield did**\n- Counted each wrong try and paused sign-in on that device at the 8th\n- Blocked the device after the fake sign-ins\n- Caught the decoy key and blocked the whole connection for 24 hours\n**What to do now**\n- Nothing, Shield handled it. The account owner was emailed.\n**Techniques:** T1110.001 Password Guessing · T1550 Use Alternate Authentication Material · D3FEND Decoy User Credential"
    };
  if (body.action === "sec_lockdown")
    s.lockdown = +body.minutes
      ? {
          until: Date.now() + body.minutes * 60000,
          by: "owner@example.com",
          why: "turned on in the Owner app"
        }
      : null;
  if (body.action === "sec_simulate") {
    const pos = {
      lagos: [6.45, 3.4, "Lagos, Nigeria"],
      moscow: [55.76, 37.62, "Moscow, Russia"],
      saopaulo: [-23.55, -46.63, "Sao Paulo, Brazil"],
      mumbai: [19.08, 72.88, "Mumbai, India"],
      bucharest: [44.43, 26.1, "Bucharest, Romania"],
      manila: [14.6, 120.98, "Manila, Philippines"],
      kingston: [18.02, -76.8, "Kingston, Jamaica"],
      tulsa: [36.15, -95.99, "Tulsa, Oklahoma"]
    }[body.place] || [6.45, 3.4, "Lagos, Nigeria"];
    s.events.unshift({
      t: new Date().toISOString(),
      level: "test",
      what: "TEST: Someone kept guessing passwords or codes",
      details: "simulated attack from " + pos[2] + " (for a demo)",
      did: "simulated, not real",
      map: { w: pos[2], ll: [pos[0], pos[1]] }
    });
  }
  return s;
}

/* Sample Scam Radar: ScamOwl's catches (from the sample Shield data) and sample FTC scam calls. */
function demoRadar(d) {
  const mine = Object.assign({}, demoSecurity(d, { action: "security" }).radar);
  mine.channels = mine.channels || { email: 21, text: 14, call: 6, web: 4 };
  const ST = [
    ["TX", "Texas", 1840],
    ["FL", "Florida", 1630],
    ["CA", "California", 1490],
    ["NY", "New York", 980],
    ["PA", "Pennsylvania", 760],
    ["OH", "Ohio", 690],
    ["GA", "Georgia", 640],
    ["NC", "North Carolina", 610],
    ["IL", "Illinois", 590],
    ["MI", "Michigan", 520],
    ["AZ", "Arizona", 480],
    ["OK", "Oklahoma", 260],
    ["WA", "Washington", 410],
    ["VA", "Virginia", 400],
    ["NJ", "New Jersey", 380],
    ["TN", "Tennessee", 350],
    ["MO", "Missouri", 300],
    ["CO", "Colorado", 290],
    ["IN", "Indiana", 280],
    ["KS", "Kansas", 150]
  ];
  const kinds = [
    ["impersonation", 3120, 2410],
    ["debt relief", 2210, 2300],
    ["medical or insurance", 1630, 1580],
    ["tech support", 1210, 690],
    ["warranty", 980, 1010],
    ["solar or home improvement", 760, 820],
    ["prize or lottery", 540, 300],
    ["silent or dropped call", 470, 520]
  ];
  const now = Date.now();
  return {
    ok: true,
    role: "owner",
    at: new Date().toISOString(),
    mine,
    listSize: 2318,
    ftc: {
      connected: true,
      today: 1312,
      week: 12890,
      lastWeek: 11240,
      days: [1610, 1830, 1990, 2040, 1880, 2210, 1312],
      states: ST.map(([st, name, n]) => ({ st, name, n })),
      kinds: kinds.map(([name, n, before]) => ({ name, n, before })),
      numbers: [
        { n: "+18885550142", c: 214, kind: "impersonation", last: new Date(now - 6e5).toISOString() },
        { n: "+12145550199", c: 167, kind: "tech support", last: new Date(now - 18e5).toISOString() },
        { n: "+14075550123", c: 133, kind: "debt relief", last: new Date(now - 36e5).toISOString() },
        { n: "+19185550161", c: 61, kind: "medical or insurance", last: new Date(now - 72e5).toISOString() },
        { n: "+13055550188", c: 58, kind: "prize or lottery", last: new Date(now - 9e6).toISOString() }
      ],
      feed: [
        { t: new Date(now - 4e4).toISOString(), st: "OK", kind: "tech support", robo: false },
        { t: new Date(now - 2.1e5).toISOString(), st: "TX", kind: "impersonation", robo: true },
        { t: new Date(now - 5e5).toISOString(), st: "FL", kind: "debt relief", robo: true },
        { t: new Date(now - 9e5).toISOString(), st: "CA", kind: "medical or insurance", robo: false }
      ]
    },
    reported: [
      { n: "+19185550175", c: 6, kind: "Fake toll or delivery", last: new Date(now - 3e6).toISOString() },
      { n: "+18005550110", c: 4, kind: "Tech support scam", last: new Date(now - 9e6).toISOString() },
      { n: "+14695550134", c: 2, kind: "Fake bank call", last: new Date(now - 2e7).toISOString() }
    ]
  };
}

/* ----- Cases: live help with people (chat, photos, shared emails, team notes) ----- */
let cases = null; // the latest list from the server
let caseNow = null; // the open case page
const caseCache = {}; // cases opened before, shown instantly next time
let caseFilter = "open";
let caseQuery = ""; // search: a case number or a name
const CASE_NO = /\bC\d{6}-[A-Z0-9]{4}\b/g;
const linkCases = html => html.replace(CASE_NO, id => `<a href="#case/${id}">${id}</a>`);
let casePhoto = ""; // a photo waiting to be sent
let quick = null; // quick replies
const casePhotos = {};
const CASE_STATUS = { new: "New", open: "Open", waiting: "Waiting for them", closed: "Closed" };
const caseChip = c =>
  `${c.Priority === "urgent" ? `<span class="chip c-blocked">Urgent</span>` : ""}<span class="chip ${c.Status === "closed" ? "c-quiet" : c.Status === "new" ? "c-follow" : "c-active"}">${CASE_STATUS[c.Status] || esc(c.Status)}</span>${+c["Team unread"] ? `<span class="chip c-follow">${+c["Team unread"]} new</span>` : ""}`;

function setCaseBadge(counts) {
  const b = $("casebadge");
  if (!b || !counts) return;
  const n = counts.unread || 0;
  b.hidden = !counts.open;
  b.textContent = n || counts.open;
  b.classList.toggle("quiet", !n && !counts.urgent);
  document.title = (n ? `(${n}) ` : "") + "ScamOwl Owner";
}

async function casesTab() {
  // Show the list we already have right away, then get the newest from the server.
  if (cases) drawCases();
  else main.innerHTML = `<h1>Cases</h1><p class="loading">Loading…</p>`;
  try {
    const j = await api({ action: "cases" });
    if (location.hash !== "#cases") {
      cases = j.cases;
      return; // they moved on
    }
    const changed = JSON.stringify(j.cases) !== JSON.stringify(cases);
    cases = j.cases;
    setCaseBadge(j.counts);
    if (changed || !main.querySelector("[data-f]")) drawCases();
  } catch (e) {
    if (!cases) main.innerHTML = `<h1>Cases</h1><p class="err">${esc(e.message)}</p>`;
  }
}
function drawCases() {
  const C = cases || [];
  const groups = {
    open: C.filter(c => c.Status !== "closed" && c.Status !== "waiting"),
    waiting: C.filter(c => c.Status === "waiting"),
    closed: C.filter(c => c.Status === "closed"),
    all: C
  };
  const q = caseQuery.trim().toLowerCase();
  const pool = q
    ? C.filter(c => [c["Case ID"], c.Name, c.Email, c.Reason].join(" ").toLowerCase().includes(q))
    : groups[caseFilter];
  const list = pool.slice().sort((a, b) => {
    const u = x => (x.Status !== "closed" && x.Priority === "urgent" ? 1 : 0);
    return (
      u(b) - u(a) ||
      +(b["Team unread"] > 0) - +(a["Team unread"] > 0) ||
      ms(b["Last update"]) - ms(a["Last update"])
    );
  });
  main.innerHTML = `<h1>Cases</h1>
  <p class="muted">People who asked for a person, said they were scammed, or sent you an email. Answer here: they see it in the app, and get an email if they're away.</p>
  <div id="pushbox"></div>
  <div class="casefind"><label class="sr" for="casefind">Find a case</label><input id="casefind" type="search" autocomplete="off" placeholder="Find a case number (like C261122-7F3A) or a name" value="${esc(caseQuery)}"></div>
  <div class="seg">${[
    ["open", "Open"],
    ["waiting", "Waiting"],
    ["closed", "Closed"],
    ["all", "All"]
  ]
    .map(
      ([k, l]) =>
        `<button data-f="${k}" aria-pressed="${caseFilter === k}">${l} <small>${groups[k].length}</small></button>`
    )
    .join("")}</div>
  <section class="card">${
    list.length
      ? `<ul class="plist">${list
          .map(
            c =>
              `<li><button data-case="${esc(c["Case ID"])}" class="${c.Priority === "urgent" && c.Status !== "closed" ? "urgentrow" : ""}"><span class="av">${esc(
                (String(c.Name || "?").match(/\b\w/g) || ["?"]).slice(0, 2).join("").toUpperCase()
              )}</span><span class="pl"><b>${esc(c.Name)}</b><span>${esc(c["Last message"] || c.Reason)}</span><span class="tags">${caseChip(c)}</span></span><span class="pr">${ago(c["Last update"] || c.Opened)}<small>${esc(c.Reason)}</small></span></button></li>`
          )
          .join("")}</ul>`
      : q
        ? `<p class="muted">No case matches "${esc(caseQuery)}". For an older case, type the full case number and press Enter.</p>`
        : `<p class="muted">${caseFilter === "open" ? "No open cases. When someone needs help, it shows up here and your phone gets an alert." : "Nothing here."}</p>`
  }</section>
  <details class="card" id="quickcard"><summary><b>Quick replies</b> <span class="muted small">ready-made answers you can send with one tap</span></summary><div id="quickedit"><p class="loading">Loading…</p></div></details>`;
  main
    .querySelectorAll("[data-f]")
    .forEach(b => (b.onclick = () => ((caseFilter = b.dataset.f), (caseQuery = ""), drawCases())));
  const find = $("casefind");
  find.oninput = () => {
    caseQuery = find.value;
    drawCases();
    const f = $("casefind");
    f.focus();
    f.setSelectionRange(f.value.length, f.value.length);
  };
  find.onkeydown = e => {
    if (e.key !== "Enter") return;
    const id = (find.value.toUpperCase().match(CASE_NO) || [])[0];
    if (id) go("case/" + id);
  };
  main.querySelectorAll("[data-case]").forEach(b => (b.onclick = () => go("case/" + b.dataset.case)));
  pushBox($("pushbox"));
  $("quickcard").ontoggle = () => $("quickcard").open && drawQuickEditor();
}

async function loadQuick() {
  if (!quick) quick = (await api({ action: "quick_list" })).quick;
  return quick;
}
async function drawQuickEditor() {
  const box = $("quickedit");
  try {
    await loadQuick();
  } catch (e) {
    box.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    return;
  }
  const ro = data.role === "viewer";
  box.innerHTML = `<div class="qlist">${quick
    .map(
      (q, i) =>
        `<div class="qrow"><input aria-label="Title" data-qt="${i}" value="${esc(q.title)}" ${ro ? "disabled" : ""}><textarea aria-label="Message" rows="2" data-qm="${i}" ${ro ? "disabled" : ""}>${esc(q.text)}</textarea>${ro ? "" : `<button class="linkbtn" data-qd="${i}">Remove</button>`}</div>`
    )
    .join(
      ""
    )}</div>${ro ? "" : `<div class="row"><button class="btn" id="qadd">Add a quick reply</button><button class="btn primary" id="qsave">Save quick replies</button></div>`}`;
  if (ro) return;
  const read = () =>
    quick.map((q, i) => ({
      title: box.querySelector(`[data-qt="${i}"]`).value,
      text: box.querySelector(`[data-qm="${i}"]`).value
    }));
  $("qadd").onclick = () => {
    quick = read().concat([{ title: "", text: "" }]);
    drawQuickEditor();
  };
  box.querySelectorAll("[data-qd]").forEach(
    b =>
      (b.onclick = () => {
        quick = read().filter((x, i) => i !== +b.dataset.qd);
        drawQuickEditor();
      })
  );
  $("qsave").onclick = async () => {
    try {
      const j = await api({ action: "quick_save", quick: read() });
      quick = j.quick;
      toast("Quick replies saved.");
      drawQuickEditor();
    } catch (e) {
      toast(e.message);
    }
  };
}

let casePoll = null;
/* ----- Speak instead of typing (like Mahi's mic in the customer app) ----- */
const CAN_TALK = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
let talking = null;
const stopTalking = () => talking && talking.stop();
/* A closed case shows "This case is closed" with a button to open it again, instead of the reply box. */
function syncComposer() {
  const closed = caseNow && caseNow.case.Status === "closed";
  if ($("composer")) $("composer").hidden = closed;
  if ($("caseclosed")) $("caseclosed").hidden = !closed;
  if (closed) stopTalking();
}
function dictate(box, btn) {
  if (talking) return talking.stop();
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new R();
  rec.lang = navigator.language || "en-US";
  rec.interimResults = true;
  rec.continuous = false; // stops by itself when they stop talking (or tap again to stop sooner)
  const before = box.value ? box.value.trim() + " " : "";
  const label = btn.querySelector("span");
  rec.onresult = e => {
    let txt = "";
    for (const r of e.results) txt += r[0].transcript;
    box.value = before + txt;
  };
  rec.onend = () => {
    talking = null;
    btn.classList.remove("on");
    btn.setAttribute("aria-pressed", "false");
    label.textContent = "Speak";
    box.focus();
  };
  rec.onerror = e => {
    if (e.error === "not-allowed") toast("Please allow the microphone to speak your reply.");
  };
  try {
    rec.start();
    talking = rec;
    btn.classList.add("on");
    btn.setAttribute("aria-pressed", "true");
    label.textContent = "Listening…";
  } catch (e) {
    toast("The microphone isn't available right now.");
  }
}
async function casePage(id) {
  clearInterval(casePoll);
  stopTalking();
  casePhoto = "";
  const here = () => location.hash === "#case/" + encodeURIComponent(id);
  // Opened before? Show it right away, then get the newest from the server.
  if (caseCache[id]) {
    caseNow = caseCache[id];
    drawCase();
  } else {
    main.innerHTML = `<button class="back" id="back">‹ Cases</button><p class="loading">Loading…</p>`;
    $("back").onclick = () => go("cases");
  }
  try {
    const fresh = await api({ action: "case", caseId: id });
    if (!here()) return;
    const changed = JSON.stringify(fresh) !== JSON.stringify(caseCache[id]);
    caseNow = caseCache[id] = fresh;
    if (changed) {
      if ($("thread")) {
        drawCaseHead();
        drawThread();
      } else drawCase();
    }
  } catch (e) {
    if (!caseCache[id]) {
      main.insertAdjacentHTML("beforeend", `<p class="err">${esc(e.message)}</p>`);
      return;
    }
    if (!here()) return;
  }
  loadQuick()
    .then(drawQuickChips)
    .catch(() => {});
  casePoll = setInterval(() => {
    if (!$("thread") || location.hash !== "#case/" + encodeURIComponent(id)) return clearInterval(casePoll);
    if (!document.hidden) refreshCase();
  }, 5000);
}
/* Checks the open case for new messages. Runs every 5 seconds, and right away when the app comes
   back to the screen or a phone alert arrives. */
async function refreshCase() {
  if (!caseNow || !$("thread")) return;
  const id = caseNow.case["Case ID"];
  try {
    const j = await api({ action: "case", caseId: id });
    if (!caseNow || caseNow.case["Case ID"] !== id || caseNow.messages.some(m => m.sending)) return;
    caseCache[id] = j;
    if (
      j.messages.length !== caseNow.messages.length ||
      j.case.Status !== caseNow.case.Status ||
      j.case.Priority !== caseNow.case.Priority
    ) {
      caseNow = j;
      drawThread();
      drawCaseHead();
    }
    liveMark();
  } catch (e) {}
}
/* "Live · updated 12:04:31" under the case title, so it's clear the page updates by itself. */
function liveMark() {
  const el = $("livemark");
  if (el)
    el.textContent =
      "Live · updated " +
      new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
}
/* Brings whatever page is open up to date, without a full reload. */
let refreshing = false;
async function refreshNow() {
  if (refreshing || document.hidden || !token) return;
  refreshing = true;
  try {
    const h = location.hash || "#overview";
    if (/^#case\//.test(h)) await refreshCase();
    else {
      await watchCases();
      // Overview and People: get fresh numbers, but never redraw while they're typing.
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (!typing && /^#(overview|people|alerts)?$/.test(h)) {
        const fresh = await api({ action: "overview" });
        data = fresh;
        Object.keys(people).forEach(k => delete people[k]);
        const y = scrollY;
        route();
        requestAnimationFrame(() => scrollTo(0, y)); // stay where they were reading
      }
    }
  } catch (e) {
  } finally {
    refreshing = false;
  }
}
// Coming back to the app (unlocking the phone, switching tabs) updates it at once.
document.addEventListener("visibilitychange", () => !document.hidden && refreshNow());
addEventListener("focus", () => refreshNow());
addEventListener("online", () => refreshNow());
// Lists and numbers also update every minute while the app is open.
setInterval(() => {
  if (!/^#case\//.test(location.hash || "")) refreshNow();
}, 60000);
function drawCase() {
  const p = caseNow.person;
  const ro = data.role === "viewer";
  main.innerHTML = `<button class="back" id="back">‹ Cases</button>
  <article class="doc casepage">
    <header class="doc-head" id="casehead"></header>
    <div class="caselayout">
      <section class="card threadcard">
        <div class="thread" id="thread" aria-live="polite"></div>
        ${
          ro
            ? `<p class="muted small">Viewers can read cases, but can't answer.</p>`
            : `<div class="caseclosed" id="caseclosed" hidden>
          <p><b>This case is closed.</b> If they write again, you get a new case and an alert.</p>
          <button class="btn primary" id="reopen">Open the chat again</button>
        </div>
        <div id="composer">
        <div class="quickchips" id="quickchips"></div>
        <div id="cpending" hidden></div>
        <label class="sr" for="ctext">Your message</label>
        <textarea id="ctext" rows="3" placeholder="Write to ${esc((p && p.name.split(" ")[0]) || "them")}… or tap a quick reply above"></textarea>
        <div class="row composer-row">
          <label class="btn">📷 Photo<input id="cfile" type="file" accept="image/*" hidden></label>
          ${CAN_TALK ? `<button class="btn" id="cmic" aria-pressed="false" title="Speak your reply instead of typing">🎤 <span>Speak</span></button>` : ""}
          <button class="btn" id="cnote" title="Only the ScamOwl team sees notes">Save as team note</button>
          <button class="btn primary" id="csend">Send to ${esc((p && p.name.split(" ")[0]) || "them")}</button>
        </div>
        <p class="muted small">Team notes are your investigation record: what you checked, who you called, what you found. The person never sees them.</p>
        </div>`
        }
      </section>
      <aside class="card personcard">${
        p
          ? `<h2>${esc(p.name || "No name")}</h2>
        <div class="kv"><span>Email</span><b>${esc(p.email || "—")} ${p.verified ? `<span class="chip c-active">confirmed</span>` : ""}</b></div>
        <div class="kv"><span>Born</span><b>${esc(bornText(p.dob) || "—")}</b></div>
        <div class="kv"><span>Lives in</span><b>${esc(p.place || "—")}</b></div>
        <div class="kv"><span>Language</span><b>${esc(p.language || "—")}</b></div>
        <div class="kv"><span>Last active</span><b>${ago(p.lastActive)}</b></div>
        <div class="kv"><span>Scams caught</span><b>${p.scams}</b></div>
        <h2 class="mt">Trusted people</h2>${
          p.family
            ? `<ul class="fam">${p.family
                .split("\n")
                .map(f => `<li>${esc(f)}</li>`)
                .join("")}</ul>`
            : `<p class="muted">None added.</p>`
        }
        <button class="btn" data-uid="${esc(p.uid)}">Open full profile</button>`
          : `<h2>${esc(caseNow.case.Name)}</h2><p class="muted">Not signed up. You can only answer here in the app.</p>`
      }
        ${caseNow.others.length ? `<h2 class="mt">Other cases</h2><ul class="feed">${caseNow.others.map(o => `<li><span class="fl"><a href="#case/${encodeURIComponent(o.id)}">${esc(o.reason)}</a><small>${when(o.opened)} · ${esc(CASE_STATUS[o.status] || o.status)}</small></span></li>`).join("")}</ul>` : ""}
      </aside>
    </div>
  </article>`;
  $("back").onclick = () => go("cases");
  bindOpen();
  drawCaseHead();
  drawThread();
  if (ro) return;
  if ($("reopen"))
    $("reopen").onclick = () => caseAct({ action: "case_status", status: "open" }, $("reopen"));
  const t = $("ctext");
  if ($("cmic")) $("cmic").onclick = () => dictate(t, $("cmic"));
  $("csend").onclick = () =>
    caseAct({ action: "reply", text: t.value, photo: casePhoto || undefined }, $("csend"), true);
  $("cnote").onclick = () => caseAct({ action: "case_note", text: t.value }, $("cnote"), true);
  t.onkeydown = e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $("csend").click();
  };
  $("cfile").onchange = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      casePhoto = await shrink(f);
      drawCasePending();
    } catch (err) {
      toast("That photo couldn't be opened.");
    }
  };
  if (quick) drawQuickChips();
}
function drawCaseHead() {
  const c = caseNow.case;
  setTimeout(syncComposer, 0); // the reply box follows the case's status
  const ro = data.role === "viewer";
  const closed = c.Status === "closed";
  $("casehead").innerHTML = `<div><h1>${esc(c.Name)}</h1>
    <p>${esc(c.Reason)} ${caseChip(c)}</p>
    <p class="muted small">Case ${esc(c["Case ID"])} · opened ${when(c.Opened)}${c.Closed ? " · closed " + when(c.Closed) : ""}${c.Outcome ? " · " + esc(c.Outcome) : ""}</p>
    <p class="livemark" id="livemark" aria-live="off">Live</p></div>
    ${
      ro
        ? ""
        : `<div class="actions">
      ${closed ? `<button class="btn" data-st="open">Open again</button>` : `<button class="btn" data-st="waiting" ${c.Status === "waiting" ? "disabled" : ""}>Waiting for them</button><button class="btn" data-pr="${c.Priority === "urgent" ? "normal" : "urgent"}">${c.Priority === "urgent" ? "Not urgent" : "Mark urgent"}</button><button class="btn primary" id="closebtn">Close case</button>`}
    </div>
    <div class="row keep">
      <button class="btn sm" id="cprint">🖨 Print / save as PDF</button>
      <button class="btn sm" id="cmailme">✉ Email it to me</button>
      ${caseNow.person && caseNow.person.verified ? `<button class="btn sm" id="cmailthem">✉ Email it to ${esc(String(c.Name).split(" ")[0])}</button>` : ""}
    </div>
    <div id="closebox" class="card compose" hidden>
      <label for="outcome">What happened? (for your records)</label>
      <input id="outcome" placeholder="For example: bank stopped the payment, it was a real email, reported to the FTC">
      <p class="muted small">The whole conversation is saved in the spreadsheet either way. Also:</p>
      <div class="chkgroup">
        <label class="chk"><input type="checkbox" id="closeme"><span>Email me a copy <small>with team notes</small></span></label>
        ${caseNow.person && caseNow.person.verified ? `<label class="chk"><input type="checkbox" id="closethem"><span>Email ${esc(String(c.Name).split(" ")[0])} a copy <small>without team notes</small></span></label>` : ""}
        <label class="chk"><input type="checkbox" id="closepdf"><span>Print or save as PDF</span></label>
      </div>
      <div class="row"><button class="btn primary" id="closego">Close case</button><button class="btn" id="closeno">Cancel</button></div>
      <p class="muted small">${esc(c.Name)} sees "The ScamOwl team closed this conversation" and can write again anytime.</p>
    </div>`
    }`;
  if (ro) return;
  main
    .querySelectorAll("[data-st]")
    .forEach(b => (b.onclick = () => caseAct({ action: "case_status", status: b.dataset.st }, b)));
  main
    .querySelectorAll("[data-pr]")
    .forEach(b => (b.onclick = () => caseAct({ action: "case_priority", priority: b.dataset.pr }, b)));
  if ($("closebtn"))
    $("closebtn").onclick = () => {
      $("closebox").hidden = false;
      $("outcome").focus();
    };
  $("cprint").onclick = () => printCase();
  $("cmailme").onclick = () => caseAct({ action: "case_email", to: "me" }, $("cmailme"));
  if ($("cmailthem"))
    $("cmailthem").onclick = () => caseAct({ action: "case_email", to: "person" }, $("cmailthem"));
  if ($("closego")) {
    $("closego").onclick = async () => {
      const me = $("closeme").checked,
        them = $("closethem") && $("closethem").checked,
        pdf = $("closepdf").checked;
      await caseAct({ action: "case_status", status: "closed", outcome: $("outcome").value }, $("closego"));
      if (me) await caseAct({ action: "case_email", to: "me" }, $("cmailme"));
      if (them && $("cmailthem")) await caseAct({ action: "case_email", to: "person" }, $("cmailthem"));
      if (pdf) printCase();
    };
    $("closeno").onclick = () => ($("closebox").hidden = true);
  }
}
function drawThread() {
  const th = $("thread");
  if (!th) return;
  const name1 = (caseNow.case.Name || "").split(" ")[0] || "Them";
  const time = m => `<small>${when(m.t)}</small>`;
  const photo = m =>
    m.photo
      ? `<img class="cimg" data-photo="${esc(m.photo)}" alt="Photo" ${casePhotos[m.photo] ? `src="${casePhotos[m.photo]}"` : ""}>`
      : "";
  th.innerHTML = caseNow.messages
    .map(m => {
      if (m.from === "system") return `<p class="tsys">${linkCases(esc(m.text))} · ${when(m.t)}</p>`;
      if (m.from === "note")
        return `<div class="tnote"><b>Team note · ${esc(m.who)}</b><span>${linkCases(esc(m.text))}</span>${time(m)}</div>`;
      if (m.from === "email" && m.email) {
        const e = m.email;
        return `<div class="temail"><b>📧 ${esc(name1)} shared an email</b>
          <div class="kv"><span>From</span><b>${esc(e.from)}</b></div>
          <div class="kv"><span>Subject</span><b>${esc(e.subject)}</b></div>
          ${e.date ? `<div class="kv"><span>Date</span><b>${esc(e.date)}</b></div>` : ""}
          ${e.verdict ? `<div class="kv"><span>ScamOwl said</span><b>${esc({ scam: "Scam", warn: "Be careful", safe: "Safe" }[e.verdict] || e.verdict)}</b></div>` : ""}
          ${e.reasons && e.reasons.length ? `<ul>${e.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
          ${e.text ? `<details><summary>Read the email</summary><pre>${esc(e.text)}</pre></details>` : ""}
          ${time(m)}</div>`;
      }
      // Mahi handed this person over: show Mahi's summary and their chat with Mahi.
      if (m.from === "user" && /^\(From Ask Mahi\)/.test(m.text || "")) {
        const [sum, chat] = String(m.text)
          .replace(/^\(From Ask Mahi\)\s*/, "")
          .split(/\n\nTheir chat with Mahi:\n/);
        return `<div class="temail"><b>🦉 Mahi connected ${esc(name1)} to you</b><span>${esc(sum)}</span>${
          chat
            ? `<details open><summary>Their chat with Mahi</summary><div class="tscript">${chat
                .split("\n")
                .map(l => {
                  const them = /^Them: /.test(l);
                  return `<p class="${them ? "them" : "mahi"}"><b>${them ? esc(name1) : "Mahi"}</b> ${esc(l.replace(/^(Them|Mahi): /, ""))}</p>`;
                })
                .join("")}</div></details>`
            : ""
        }${time(m)}</div>`;
      }
      const mine = m.from === "owner";
      return `<div class="tmsg ${mine ? "mine" : ""}"><b>${mine ? "You" + (m.who ? " · " + esc(m.who) : "") : esc(name1)}</b>${m.text ? `<span>${linkCases(esc(m.text))}</span>` : ""}${photo(m)}${m.sending ? "<small>Sending…</small>" : time(m)}</div>`;
    })
    .join("");
  th.querySelectorAll("img[data-photo]").forEach(async img => {
    const id = img.dataset.photo;
    img.onclick = () => img.src && window.open(img.src, "_blank");
    if (casePhotos[id]) return;
    try {
      casePhotos[id] = (await api({ action: "case_photo", id })).data;
      img.src = casePhotos[id];
    } catch (e) {}
  });
  th.scrollTop = th.scrollHeight;
}
// The browser's print window: choose "Save as PDF" to keep a file. Team notes are included.
function printCase() {
  document.body.classList.add("printing");
  setTimeout(() => {
    print();
    document.body.classList.remove("printing");
  }, 50);
}
function drawQuickChips() {
  const box = $("quickchips");
  if (!box || !quick) return;
  box.innerHTML = quick
    .map((q, i) => `<button class="qchip" data-q="${i}" title="${esc(q.text)}">${esc(q.title)}</button>`)
    .join("");
  box.querySelectorAll("[data-q]").forEach(
    b =>
      (b.onclick = () => {
        const t = $("ctext");
        const q = quick[+b.dataset.q].text.replace(/\{name\}/g, (caseNow.case.Name || "").split(" ")[0]);
        t.value = t.value.trim() ? t.value.trim() + "\n\n" + q : q;
        t.focus();
      })
  );
}
function drawCasePending() {
  const box = $("cpending");
  box.hidden = !casePhoto;
  box.innerHTML = casePhoto
    ? `<div class="cpend"><img src="${casePhoto}" alt="Photo to send"><button class="linkbtn" id="cnophoto">Remove photo</button></div>`
    : "";
  if (casePhoto) $("cnophoto").onclick = () => ((casePhoto = ""), drawCasePending());
}
async function caseAct(body, btn, clear) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Working…";
  // A reply shows in the chat right away ("Sending…"); the server's copy replaces it.
  const quick = body.action === "reply" && !body.photo;
  let typed = "";
  if (quick) {
    typed = $("ctext").value;
    caseNow.messages = caseNow.messages.concat({ from: "owner", text: body.text, t: "", sending: true });
    $("ctext").value = "";
    stopTalking();
    drawThread();
    btn.textContent = "Sending…";
  }
  try {
    const j = await api(Object.assign({ caseId: caseNow.case["Case ID"] }, body));
    caseNow = caseCache[j.case["Case ID"]] = j;
    toast(j.done || "Done");
    stopTalking();
    if (clear) {
      $("ctext").value = "";
      casePhoto = "";
      drawCasePending();
    }
    drawCaseHead();
    drawThread();
  } catch (e) {
    toast(e.message);
    if (quick) {
      caseNow.messages = caseNow.messages.filter(m => !m.sending);
      if (!$("ctext").value) $("ctext").value = typed; // give them their words back
      drawThread();
    }
  }
  btn.disabled = false;
  btn.textContent = old;
}
function shrink(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error("bad image"));
    };
    img.src = url;
  });
}

/* Every 30 seconds: any new case or message? Then a badge, a pop-up, and the page title say so. */
let caseSeen = null;
async function watchCases() {
  if (!data || document.hidden) return;
  try {
    const j = await api({ action: "cases" });
    setCaseBadge(j.counts);
    if (location.hash !== "#cases") cases = j.cases; // so the Cases screen opens instantly
    const fresh = j.cases.filter(c => c.Status !== "closed" && +c["Team unread"] > 0);
    const key = c => c["Case ID"] + ":" + c["Last update"];
    if (caseSeen) {
      const news = fresh.filter(c => !caseSeen.has(key(c)));
      news.forEach(c => {
        toast(`${c.Priority === "urgent" ? "🚨 " : ""}${c.Name}: ${c["Last message"] || c.Reason}`);
        try {
          if ("Notification" in window && Notification.permission === "granted" && !swReg) {
            const n = new Notification((c.Priority === "urgent" ? "URGENT · " : "") + c.Name, {
              body: c["Last message"] || c.Reason,
              tag: c["Case ID"]
            });
            n.onclick = () => {
              focus();
              go("case/" + c["Case ID"]);
            };
          }
        } catch (e) {}
      });
    }
    caseSeen = new Set(fresh.map(key));
    cases = j.cases;
    if (location.hash === "#cases" && main.querySelector("[data-f]")) drawCases();
  } catch (e) {}
}
setInterval(() => !document.hidden && watchCases(), 15000);

/* ----- Phone alerts (push notifications to this device) ----- */
const PUSH_OK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const IS_IOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let swReg = null;
if (PUSH_OK && !DEMO)
  navigator.serviceWorker
    .register("owner-sw.js", { scope: "./owner.html" })
    .then(r => (swReg = r))
    .catch(() => {});
if ("serviceWorker" in navigator)
  navigator.serviceWorker.addEventListener("message", e => {
    if (!e.data) return;
    if (e.data.go) go(e.data.go);
    if (e.data.refresh) refreshNow(); // a phone alert arrived while the app is open
  });

const keyBytes = b64 => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function pushSub() {
  if (!PUSH_OK || DEMO) return null;
  try {
    const reg = swReg || (await navigator.serviceWorker.ready);
    return await reg.pushManager.getSubscription();
  } catch (e) {
    return null;
  }
}
async function pushBox(box) {
  if (!box) return;
  if (DEMO) {
    box.innerHTML = `<p class="muted small">Phone alerts work on the real Owner app (not in the sample).</p>`;
    return;
  }
  if (!PUSH_OK) {
    box.innerHTML =
      IS_IOS && !STANDALONE
        ? `<div class="card warn"><b>Get alerts on this iPhone</b><p>In Safari, tap <b>Share</b> → <b>Add to Home Screen</b>. Then open <b>SS Owner</b> from your home screen and tap <b>Turn on phone alerts</b> here.</p></div>`
        : `<p class="muted small">This browser can't show phone alerts. Try Chrome, or Safari on iPhone from the home screen.</p>`;
    return;
  }
  const sub = await pushSub();
  if (!box.isConnected) return; // the page was redrawn meanwhile
  const on = sub && Notification.permission === "granted";
  box.innerHTML = on
    ? `<div class="pushon"><span>🔔 <b>Phone alerts are on</b> for this device. New cases and messages show up as a notification.</span><span class="row"><button class="btn" id="pushtest">Send a test alert</button><button class="btn" id="pushoff">Turn off</button></span></div>`
    : `<div class="card pushask"><b>Get a notification for every new case</b><p class="muted small">Like a text: it shows on your phone's lock screen. Tap it to open the case and answer.</p><button class="btn primary" id="pushon">Turn on phone alerts</button></div>`;
  if (on) {
    box.querySelector("#pushtest").onclick = async () => {
      try {
        toast((await api({ action: "push_test" })).done);
      } catch (e) {
        toast(e.message);
      }
    };
    box.querySelector("#pushoff").onclick = async () => {
      try {
        await api({ action: "push_off", endpoint: sub.endpoint });
        await sub.unsubscribe();
        toast("Phone alerts are off for this device.");
      } catch (e) {
        toast(e.message);
      }
      pushBox(box);
    };
  } else
    box.querySelector("#pushon").onclick = async () => {
      const b = box.querySelector("#pushon");
      b.disabled = true;
      b.textContent = "Turning on…";
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted")
          throw new Error(
            "Notifications weren't allowed. Turn them on in your phone's Settings for SS Owner."
          );
        const reg = swReg || (await navigator.serviceWorker.ready);
        const key = (await api({ action: "push_key" })).key;
        const s = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(key)
        });
        const j = await api({
          action: "push_save",
          sub: s.toJSON(),
          label:
            (IS_IOS ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "Computer") +
            " · " +
            new Date().toLocaleDateString()
        });
        await (
          await caches.open("ss-owner")
        ).put(
          "device",
          new Response(JSON.stringify({ server: SERVER_URL, device: j.device }), {
            headers: { "Content-Type": "application/json" }
          })
        );
        toast(j.done);
      } catch (e) {
        toast(e.message || "Couldn't turn on alerts.");
      }
      pushBox(box);
    };
}

/* ----- sample data (owner.html?demo) ----- */
const DEMO_PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" rx="16" fill="#eceef3"/><rect x="20" y="20" width="260" height="60" rx="12" fill="#fff"/><text x="34" y="46" font-family="sans-serif" font-size="14" fill="#111">USPS: Your package is on hold.</text><text x="34" y="66" font-family="sans-serif" font-size="12" fill="#b42318">usps-redeliver-help.top</text><text x="20" y="120" font-family="sans-serif" font-size="12" fill="#5f6673">(sample screenshot)</text></svg>'
  );
function demoCases(d) {
  if (demoCases.db) return demoCases.db;
  const list = [
    {
      "Case ID": "C261121-A1B2",
      Opened: d(0, 25),
      "User ID": "demoA0000000000001",
      uid: "demoA0000000000001",
      Name: "Maria Sample",
      Email: "maria.sample@example.com",
      Reason: "Said they were scammed",
      Priority: "urgent",
      Status: "new",
      "Last update": d(0, 4),
      "Last message": "They told me to buy gift cards. I already bought $300.",
      "Team unread": 3,
      "Person unread": 0
    },
    {
      "Case ID": "C261120-C3D4",
      Opened: d(20),
      "User ID": "demoB0000000000002",
      uid: "demoB0000000000002",
      Name: "George Example",
      Email: "george@example.com",
      Reason: "Shared an email for help",
      Priority: "normal",
      Status: "open",
      "Last update": d(3),
      "Last message": "Is this email from my bank real?",
      "Team unread": 1,
      "Person unread": 0
    },
    {
      "Case ID": "C261115-E5F6",
      Opened: d(140),
      "User ID": "demoD0000000000004",
      uid: "demoD0000000000004",
      Name: "Sam Placeholder",
      Email: "sam@example.com",
      Reason: "Asked to talk to a person",
      Priority: "normal",
      Status: "closed",
      "Last update": d(130),
      "Last message": "Team: Glad we could help!",
      "Team unread": 0,
      "Person unread": 0,
      Closed: d(130),
      Outcome: "It was a real text from his pharmacy"
    }
  ];
  const msgs = {
    "C261121-A1B2": [
      { t: d(0, 25), from: "system", text: "Said they were scammed (ScamOwl opened this case by itself)" },
      {
        t: d(0, 22),
        from: "user",
        text: "Someone called saying they were from Amazon and my account was hacked."
      },
      { t: d(0, 10), from: "user", text: "Here is the text they sent me after.", photo: "demo-photo" },
      { t: d(0, 4), from: "user", text: "They told me to buy gift cards. I already bought $300." }
    ],
    "C261120-C3D4": [
      { t: d(20), from: "system", text: "Shared an email for help" },
      {
        t: d(20),
        from: "email",
        email: {
          from: "Chase Fraud Dept <alerts@chase-secure-verify.com>",
          subject: "Unusual sign-in: verify your account within 24 hours",
          date: "Nov 20, 9:12 AM",
          verdict: "scam",
          reasons: [
            'Says it\'s from Chase, but it was sent from "chase-secure-verify.com", which is not Chase.',
            "Uses pressure to rush you."
          ],
          text: "Dear customer,\n\nWe noticed an unusual sign-in to your account. Verify your identity within 24 hours or your account will be locked.\n\nVerify now: https://chase-secure-verify.com/login"
        }
      },
      { t: d(3), from: "user", text: "Is this email from my bank real?" }
    ],
    "C261115-E5F6": [
      { t: d(140), from: "system", text: "Asked to talk to a person" },
      { t: d(140), from: "user", text: "Is a text from CVS about my prescription real?" },
      {
        t: d(135),
        from: "note",
        who: "owner@example.com",
        text: "Checked the number: it's CVS's real short code."
      },
      { t: d(134), from: "owner", text: "Good news: I checked it and it's real, not a scam." },
      { t: d(130), from: "owner", text: "Glad we could help!" },
      {
        t: d(130),
        from: "system",
        text: "The ScamOwl team closed this conversation. If you need anything else, just write here."
      }
    ]
  };
  const quick = [
    {
      title: "Hello",
      text: "Hi, this is the ScamOwl team. I'm here to help. Can you tell me what happened, in your own words?"
    },
    {
      title: "Don't pay, don't reply",
      text: "Please don't pay anything, don't click any links, and don't reply to them."
    },
    {
      title: "Gift cards",
      text: "If you paid with gift cards, call the number on the back of each card right away and tell them it was a scam. Keep the cards and the receipts."
    },
    {
      title: "Send a screenshot",
      text: "Can you send me a screenshot or a photo of the message? Tap the photo button next to the message box."
    }
  ];
  return (demoCases.db = { list, msgs, quick });
}
function demoApi(body) {
  const d = (h, m) => new Date(Date.now() - h * 3600e3 - (m || 0) * 60e3).toISOString();
  if (!demoApi.db) {
    const U = (id, f, l, e, extra) =>
      Object.assign(
        {
          "User ID": id,
          "First name": f,
          "Last name": l,
          Email: e,
          "Email verified": e ? "yes" : "",
          Gmail: e ? "connected Nov 18, 4:10 PM" : "",
          Outlook: "",
          Language: "en",
          "Daily report": "on",
          "Danger alerts": "on",
          "Trusted people": "",
          "First seen": d(200),
          "Last active": d(2),
          "Emails scanned": 40,
          "Scams caught": 3,
          Checks: 4,
          Alerts: 0,
          Devices: "",
          "Follow-up": "",
          Blocked: "",
          Status: "active",
          "Owner notes": ""
        },
        extra
      );
    demoApi.db = {
      users: [
        U("demoA0000000000001", "Maria", "Sample", "maria.sample@example.com", {
          "Trusted people": "Ana Sample | ana@example.com | 555-0101",
          "Follow-up": "needs follow-up",
          Alerts: 1,
          "Last active": d(0, 20),
          "Scams caught": 7,
          "Emails scanned": 212
        }),
        U("demoB0000000000002", "George", "Example", "george@example.com", {
          "First seen": d(30),
          "Emails scanned": 88,
          Checks: 9
        }),
        U("demoC0000000000003", "Linda", "Test", "", {
          "First seen": d(5),
          "Last active": d(5),
          "Emails scanned": 0,
          "Scams caught": 0,
          Checks: 1
        }),
        U("demoD0000000000004", "Sam", "Placeholder", "sam@example.com", {
          Status: "quiet 7+ days",
          "Last active": d(240)
        }),
        U("demoE0000000000005", "Pat", "Demo", "pat@example.com", { Blocked: "yes", "Last active": d(400) })
      ],
      activity: [
        {
          Time: d(0, 20),
          "User ID": "demoA0000000000001",
          Name: "Maria Sample",
          What: 'Opened "I was scammed"',
          Channel: "",
          Result: ""
        },
        {
          Time: d(1),
          "User ID": "demoA0000000000001",
          Name: "Maria Sample",
          What: "Checked something",
          Channel: "text",
          Result: "scam",
          "Scam type": "Toll scam"
        },
        {
          Time: d(3),
          "User ID": "demoB0000000000002",
          Name: "George Example",
          What: "Scanned email",
          Channel: "gmail",
          Result: "25 emails, 2 scams, 1 careful"
        },
        {
          Time: d(5),
          "User ID": "demoC0000000000003",
          Name: "Linda Test",
          What: "Checked their phone number",
          Channel: "",
          Result: "name and address public"
        },
        {
          Time: d(9),
          "User ID": "demoB0000000000002",
          Name: "George Example",
          What: "Checked an email for data leaks",
          Channel: "",
          Result: "2 leaks"
        },
        {
          Time: d(26),
          "User ID": "demoA0000000000001",
          Name: "Maria Sample",
          What: "Connected Gmail",
          Channel: "",
          Result: ""
        },
        {
          Time: d(30),
          "User ID": "demoA0000000000001",
          Name: "Maria Sample",
          What: "Checked something",
          Channel: "call",
          Result: "scam",
          "Scam type": "Grandparent scam"
        },
        {
          Time: d(34),
          "User ID": "demoB0000000000002",
          Name: "George Example",
          What: "Checked something",
          Channel: "web",
          Result: "warn"
        },
        {
          Time: d(40),
          "User ID": "demoB0000000000002",
          Name: "George Example",
          What: "Pause before you pay",
          Channel: "",
          Result: "scam"
        },
        {
          Time: d(52),
          "User ID": "demoA0000000000001",
          Name: "Maria Sample",
          What: "Checked something",
          Channel: "email",
          Result: "safe"
        }
      ],
      alerts: [
        {
          Time: d(0, 20),
          Name: "Maria Sample",
          Email: "maria.sample@example.com",
          "What happened": "said they were scammed and opened the recovery steps",
          "Emailed to": "owner, ana@example.com"
        }
      ],
      log: [
        {
          Time: d(48),
          Owner: "owner@example.com",
          Action: "Blocked",
          Person: "Pat Demo",
          "Person email": "pat@example.com"
        }
      ],
      team: [
        { email: "owner@example.com", role: "Owner", status: "active" },
        { email: "helper@example.com", role: "Admin", status: "active" },
        { email: "advisor@example.com", role: "Viewer", status: "invited" }
      ]
    };
  }
  const db = demoApi.db;
  const find = uid => db.users.find(u => u["User ID"] === uid);
  const person = uid => {
    const u = find(uid);
    return {
      ok: true,
      person: u,
      activity: db.activity.filter(a => a["User ID"] === uid),
      alerts: db.alerts.filter(a => a.Email && a.Email === u.Email),
      phoneChecksUsed: uid === "demoC0000000000003" ? 1 : 0,
      phoneChecksMax: 3
    };
  };
  return new Promise(res =>
    setTimeout(() => {
      if (body.action === "overview")
        return res({
          ok: true,
          owner: "owner@example.com",
          role: "owner",
          team: db.team,
          users: db.users,
          activity: db.activity,
          alerts: db.alerts,
          log: db.log,
          usage: {
            aiToday: 37,
            aiMonth: 412,
            aiDailyLimit: 300,
            sms: 4,
            lookups: 3,
            leaks: 6,
            estCost: 0.44
          },
          services: [
            { name: "Anthropic AI (Mahi + smart checks)", ok: true, link: "https://console.anthropic.com" },
            { name: "Twilio Verify (text codes)", ok: true, link: "https://console.twilio.com" },
            { name: "Trestle (phone lookup)", ok: true, link: "https://trestleiq.com" },
            {
              name: "Email leak check",
              ok: true,
              note: "XposedOrNot (free)",
              link: "https://xposedornot.com"
            },
            {
              name: "Automatic removal (Optery)",
              ok: false,
              note: "planned",
              link: "https://www.optery.com/api"
            }
          ],
          sheetUrl: "#",
          support: { open: 2, unread: 2, urgent: 1 }
        });
      if (body.action === "person") return res(person(body.uid));
      if (body.action === "security" || /^sec_/.test(body.action)) return res(demoSecurity(d, body));
      if (body.action === "radar") return res(demoRadar(d));
      const cs = demoCases(d);
      const counts = () => {
        const o = cs.list.filter(c => c.Status !== "closed");
        return {
          open: o.length,
          unread: o.filter(c => +c["Team unread"]).length,
          urgent: o.filter(c => c.Priority === "urgent").length
        };
      };
      if (body.action === "cases") return res({ ok: true, cases: cs.list, counts: counts() });
      if (body.action === "quick_list") return res({ ok: true, quick: cs.quick });
      if (body.action === "quick_save") {
        cs.quick = body.quick.filter(q => q.title && q.text);
        return res({ ok: true, quick: cs.quick, done: "Saved quick replies" });
      }
      if (body.action === "case_photo") return res({ ok: true, data: DEMO_PHOTO });
      const c = cs.list.find(x => x["Case ID"] === body.caseId);
      const view = () => ({
        ok: true,
        case: c,
        messages: cs.msgs[c["Case ID"]],
        person: c.uid
          ? {
              uid: c.uid,
              name: c.Name,
              email: c.Email,
              verified: true,
              family: "Ana Sample | ana@example.com | 555-0101",
              language: "en",
              lastActive: d(0, 20),
              scams: 7
            }
          : null,
        others: []
      });
      if (c) {
        const now = new Date().toISOString();
        const add = (from, text, photo) => {
          cs.msgs[c["Case ID"]].push({ t: now, from, who: "owner@example.com", text, photo });
          c["Last update"] = now;
          if (from !== "note") c["Last message"] = text;
        };
        if (body.action === "case") return res(((c["Team unread"] = 0), view()));
        if (body.action === "reply") {
          if (!String(body.text || "").trim() && !body.photo)
            return res({ ok: false, error: "Write a message first." });
          if (c.Status === "new") c.Status = "open";
          add("owner", body.text, body.photo ? "demo-photo" : "");
          return res(Object.assign(view(), { done: "Sent (sample: nobody gets it)" }));
        }
        if (body.action === "case_note") {
          if (!String(body.text || "").trim()) return res({ ok: false, error: "Write the note first." });
          add("note", body.text);
          return res(Object.assign(view(), { done: "Note saved" }));
        }
        if (body.action === "case_status") {
          c.Status = body.status;
          if (body.status === "closed") {
            c.Closed = now;
            c.Outcome = body.outcome || "";
            add("note", "Closed the case" + (c.Outcome ? ": " + c.Outcome : ""));
            add(
              "system",
              "The ScamOwl team closed this conversation. If you need anything else, just write here."
            );
          } else
            add(
              "note",
              body.status === "waiting" ? "Waiting for the person to answer" : "Opened the case again"
            );
          return res(Object.assign(view(), { done: "Case " + body.status }));
        }
        if (body.action === "case_priority") {
          c.Priority = body.priority;
          add("note", "Marked " + body.priority);
          return res(Object.assign(view(), { done: "Marked " + body.priority }));
        }
      }
      if (body.action === "team_add") {
        if (!/@/.test(body.email || ""))
          return res({ ok: false, error: "That doesn't look like an email address." });
        db.team.push({ email: body.email, role: body.role, status: "invited" });
        return res({ ok: true, done: "Invite sent (sample: nothing was sent)", team: db.team });
      }
      if (body.action === "team_remove") {
        db.team = db.team.filter(m => m.email !== body.email);
        return res({ ok: true, done: "Removed " + body.email, team: db.team });
      }
      const u = find(body.uid);
      const done = {
        block: () => ((u.Blocked = "yes"), "Blocked"),
        unblock: () => ((u.Blocked = ""), "Unblocked"),
        followup_done: () => ((u["Follow-up"] = "done"), "Follow-up marked done"),
        note: () => ((u["Owner notes"] = body.note), "Saved a note"),
        reset_phone: () => "Reset phone checks for this month",
        send_report: () => "Sent the daily report now (sample: nothing was sent)",
        email: () => "Emailed (sample: nothing was sent)"
      }[body.action]();
      db.log.unshift({
        Time: new Date().toISOString(),
        Owner: "owner@example.com",
        Action: done,
        Person: name(u)
      });
      res(Object.assign({ ok: true, done }, person(body.uid)));
    }, 150)
  );
}

/* ----- start ----- */
(function start() {
  // A link to a case (from the "New case" email) is remembered through the sign-in.
  if (/^#case\//.test(location.hash))
    try {
      sessionStorage.setItem("own_hash", location.hash);
    } catch (e) {}
  if (DEMO) return load();
  try {
    const s = JSON.parse(sessionStorage.getItem("own_t") || "null");
    if (s && s.exp > Date.now()) {
      provider = s.p || "google";
      token = s.t;
      return load();
    }
  } catch (e) {}
  finishMs().then(handled => {
    if (handled) return;
    // Not signed in: start on Home after signing in (a case link from an email is kept above).
    clearScreen();
    showSignIn();
  });
})();

/* Map popups (state details, attack details) close when you click or tap anywhere outside them, or press Esc. */
document.addEventListener(
  "pointerdown",
  e =>
    document.querySelectorAll(".mpop:not([hidden])").forEach(p => {
      if (!p.contains(e.target)) p.hidden = true;
    }),
  true
);
document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.querySelectorAll(".mpop:not([hidden])").forEach(p => (p.hidden = true));
});
