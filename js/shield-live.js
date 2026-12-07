/*
 * ScamOwl · Shield Live (public page)
 * Shows what Shield stopped in the last 7 days: a world map, a few numbers, and a feed.
 * The server sends only the kind of attack, the city and what Shield did. Never who.
 * ?demo shows sample data.
 */
"use strict";
(function () {
  let liveSeenT = null;
  let liveGlobe = null,
    usGlobe = null;
  const globeOn = () => typeof globeSupported === "function" && globeSupported();
  const SERVER =
    "https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec";
  const DEMO = /[?&]demo\b/.test(location.search);
  // Inside the Owner app (owner.html → Live): the Owner app sends the data, including every "Noted" try.
  const EMBED = /[?&]embed=1\b/.test(location.search) && window.parent !== window;
  if (EMBED) document.documentElement.classList.add("embed");
  const $ = id => document.getElementById(id);
  const esc = s =>
    String(s == null ? "" : s).replace(
      /[&<>"']/g,
      c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
    );
  const ago = t => {
    const m = Math.round((Date.now() - Date.parse(t)) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    if (h < 48) return h + (h === 1 ? " hour ago" : " hours ago");
    return Math.round(h / 24) + " days ago";
  };
  const icon = e => (e.test ? "🧪" : e.level === "high" ? "🛑" : "🛡️");
  function demo() {
    const d = m => new Date(Date.now() - m * 60000).toISOString();
    return {
      ok: true,
      week: { stopped: 41, serious: 9, tests: 2 },
      today: 11,
      days: [4, 7, 3, 6, 5, 5, 11],
      places: 9,
      campaigns: 1,
      countries: [
        { c: "NG", name: "Nigeria", n: 9 },
        { c: "RU", name: "Russia", n: 7 },
        { c: "IN", name: "India", n: 6 },
        { c: "BR", name: "Brazil", n: 4 },
        { c: "PH", name: "Philippines", n: 3 },
        { c: "RO", name: "Romania", n: 2 }
      ],
      kinds: [
        { name: "Someone kept guessing passwords or codes", n: 14 },
        { name: "Trap touched", n: 8 },
        { name: "Attack text sent to the server", n: 7 },
        { name: "One device tried many different accounts", n: 5 },
        { name: "Owner app access refused", n: 4 }
      ],
      events: [
        {
          t: d(1),
          what: "Someone kept guessing passwords or codes",
          did: "sign-in paused on that device 60 min",
          where: "Lagos, Nigeria",
          ll: [6.5, 3.4],
          c: "NG",
          level: "high"
        },
        {
          t: d(4),
          what: "Trap touched",
          did: "device blocked 24 h",
          where: "Moscow, Russia",
          ll: [55.8, 37.6],
          c: "RU",
          level: "high"
        },
        {
          t: d(9),
          what: "TEST",
          did: "simulated, not real",
          where: "Bucharest, Romania",
          ll: [44.4, 26.1],
          c: "RO",
          level: "test",
          test: true
        },
        {
          t: d(26),
          what: "Attack text sent to the server",
          did: "refused",
          where: "Manila, Philippines",
          ll: [14.6, 121],
          c: "PH",
          level: "medium"
        },
        {
          t: d(70),
          what: "One device tried many different accounts",
          did: "sign-in paused on that device 60 min",
          where: "São Paulo, Brazil",
          ll: [-23.6, -46.6],
          c: "BR",
          level: "high"
        },
        {
          t: d(130),
          what: "Owner app access refused",
          did: "refused",
          where: "Mumbai, India",
          ll: [19.1, 72.9],
          c: "IN",
          level: "medium"
        },
        {
          t: d(200),
          what: "Someone kept guessing passwords or codes",
          did: "sign-in paused on that device 60 min",
          where: "Abuja, Nigeria",
          ll: [9.1, 7.4],
          c: "NG",
          level: "high"
        },
        {
          t: d(320),
          what: "Repeated requests with a fake or old sign-in",
          did: "device blocked 60 min",
          where: "Dallas, Texas",
          ll: [32.8, -96.8],
          c: "US",
          level: "medium"
        },
        {
          t: d(500),
          what: "Trap touched",
          did: "device blocked 24 h",
          where: "Hanoi, Vietnam",
          ll: [21.0, 105.8],
          c: "VN",
          level: "high"
        },
        {
          t: d(800),
          what: "Attack text sent to the server",
          did: "refused",
          where: "London, United Kingdom",
          ll: [51.5, -0.1],
          c: "GB",
          level: "medium"
        }
      ],
      test: { passed: 39, total: 39, at: d(900) },
      radar: {
        week: 64,
        us: {
          level: "watch",
          kindName: "fake toll or delivery scam",
          kindCount: 21,
          rising: true,
          tip: "Toll and delivery companies don't text payment links. Don't tap the link; check on the real website instead."
        },
        kinds: [
          { k: "toll", name: "fake toll or delivery scam", n: 21 },
          { k: "tech", name: "tech support scam", n: 12 },
          { k: "family", name: "family emergency scam", n: 9 },
          { k: "prize", name: "fake prize scam", n: 7 }
        ],
        states: [
          { st: "OK", name: "Oklahoma", n: 19, weather: "storm" },
          { st: "TX", name: "Texas", n: 14, weather: "watch" },
          { st: "IL", name: "Illinois", n: 11, weather: "watch" },
          { st: "FL", name: "Florida", n: 8, weather: "watch" },
          { st: "CA", name: "California", n: 6, weather: "clear" }
        ],
        countries: [
          { c: "US", name: "United States", n: 64, weather: "watch" },
          { c: "AF", name: "Afghanistan", n: 9, weather: "storm" },
          { c: "GB", name: "United Kingdom", n: 6, weather: "watch" },
          { c: "CA", name: "Canada", n: 4, weather: "clear" },
          { c: "AT", name: "Austria", n: 3, weather: "clear" }
        ],
        feed: [
          { t: d(60), where: "Oklahoma", ch: "text", kindName: "fake toll or delivery scam" },
          { t: d(120), where: "Texas", ch: "call", kindName: "tech support scam" },
          { t: d(180), where: "Illinois", ch: "email", kindName: "fake prize scam" },
          { t: d(240), where: "United States", ch: "call", kindName: "family emergency scam" }
        ]
      },
      events: [
        {
          t: d(1),
          what: "Someone kept guessing passwords or codes",
          did: "sign-in paused on that device 60 min",
          where: "Lagos, Nigeria",
          ll: [6.5, 3.4],
          level: "high"
        },
        {
          t: d(6),
          what: "TEST",
          did: "simulated, not real",
          where: "Bucharest, Romania",
          ll: [44.4, 26.1],
          level: "test",
          test: true
        },
        {
          t: d(25),
          what: "Trap touched",
          did: "device blocked 24 h",
          where: "Moscow, Russia",
          ll: [55.8, 37.6],
          level: "high"
        },
        {
          t: d(70),
          what: "Attack text sent to the server",
          did: "refused",
          where: "Manila, Philippines",
          ll: [14.6, 121],
          level: "medium"
        },
        {
          t: d(200),
          what: "One device tried many different accounts",
          did: "sign-in paused on that device 60 min",
          where: "São Paulo, Brazil",
          ll: [-23.6, -46.6],
          level: "high"
        },
        {
          t: d(500),
          what: "Owner app access refused",
          did: "refused",
          where: "Mumbai, India",
          ll: [19.1, 72.9],
          level: "medium"
        },
        {
          t: d(900),
          what: "Repeated requests with a fake or old sign-in",
          did: "device blocked 60 min",
          where: "Dallas, Texas",
          ll: [32.8, -96.8],
          level: "medium"
        }
      ]
    };
  }
  async function load() {
    if (DEMO) return demo();
    const r = await fetch(SERVER, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ mode: "live" })
    });
    return r.json();
  }
  let replayList = [];
  let replayAt = 0;
  function draw(j) {
    if (!j || !j.ok) throw new Error((j && j.error) || "");
    $("a-today").textContent = (j.today || 0).toLocaleString();
    // Last 7 days
    const days = j.days || [0, 0, 0, 0, 0, 0, 0];
    const max = Math.max(1, ...days);
    const names = days.map((_, i) => {
      const d = new Date(Date.now() - (6 - i) * 864e5);
      return i === 6 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" });
    });
    $("a-days").innerHTML = days
      .map(
        (n, i) =>
          `<div class="bar" title="${names[i]}: ${n}"><div class="col"><i data-h="${Math.max(4, (n / max) * 100).toFixed(1)}"></i></div><b>${n}</b><span>${names[i]}</span></div>`
      )
      .join("");
    // (heights are set here, not inline: the page's security policy blocks inline styles)
    $("a-days")
      .querySelectorAll("i[data-h]")
      .forEach(el => (el.style.height = el.dataset.h + "%"));
    // Map: one place per city (newest first)
    const ev = j.events || [];
    const groups = cityGroups(
      ev.map(e => ({
        place: e.where,
        ll: e.ll,
        t: e.t,
        level: e.test ? "test" : e.level === "high" ? "high" : e.level === "low" ? "low" : "med"
      }))
    );
    if (globeOn()) {
      liveGlobe = liveGlobe || new ScamGlobe({ view: { lat: 28, lng: -45, altitude: 1.8 } });
      liveGlobe.mount(globeSlot($("dots")));
      liveGlobe.attacks(groups, SHIELD_HOME).catch(() => {});
      // a new attack turns the globe so you see it fly in from its city
      const top = ev.filter(e => e.ll).sort((a, b) => Date.parse(b.t) - Date.parse(a.t))[0];
      if (top && liveSeenT && Date.parse(top.t) > Date.parse(liveSeenT) && !$("view-attacks").hidden)
        liveGlobe.showAttack(top.ll, SHIELD_HOME.ll);
      if (top && (!liveSeenT || Date.parse(top.t) > Date.parse(liveSeenT))) liveSeenT = top.t;
      if (!liveSeenT) liveSeenT = new Date().toISOString();
    } else
      $("dots").innerHTML =
        `<image href="img/world-dots.svg" x="0" y="0" width="1000" height="500"/>` +
        attackMapInner(groups, { labels: 12 });
    // Feed
    $("feed").innerHTML = ev.length
      ? ev
          .slice(0, 14)
          .map(
            (e, i) =>
              `<li data-i="${i}" class="${e.test ? "is-test" : e.level === "high" ? "is-high" : ""}"><span class="ic lv-${e.test ? "test" : e.level === "high" ? "high" : e.level === "low" ? "low" : "med"}" aria-hidden="true"></span><span class="tx"><b>${esc(e.test ? "Test attack (a demo, not real)" : e.what)}</b><span>${new Date(e.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${e.c ? flagOf(e.c) + " " : ""}${esc(e.where || "Unknown place")} → ScamOwl${e.did ? " · " + esc(e.did) : ""}</span></span></li>`
          )
          .join("")
      : `<li class="muted">Quiet right now. Shield is watching.</li>`;
    // Right side
    $("a-countries").innerHTML = (j.countries || []).length
      ? j.countries
          .map(
            c =>
              `<li><span class="flag" aria-hidden="true">${flagOf(c.c)}</span><b>${esc(c.name)}</b><span class="n">${c.n}</span></li>`
          )
          .join("")
      : `<li class="muted">None yet this week.</li>`;
    $("a-kinds").innerHTML = (j.kinds || []).length
      ? j.kinds.map(k => `<li><b>${esc(k.name)}</b><span class="n">${k.n}</span></li>`).join("")
      : `<li class="muted">None yet this week.</li>`;
    $("n-test").textContent = j.test ? j.test.passed + " of " + j.test.total + " blocked" : "–";
    // Replay: recent attacks fly to ScamOwl one after another.
    const day = Date.now() - 864e5;
    replayList = ev.filter(e => e.ll && Date.parse(e.t) > day);
    if (!replayList.length) replayList = ev.filter(e => e.ll).slice(0, 12);
    const live = ev.some(e => Date.now() - Date.parse(e.t) < 10 * 60000);
    $("replay").textContent = replayList.length ? (live ? "● Live" : "↻ Replaying recent attacks") : "";
  }
  /* The 3D globe (js/globe-view.js) replaces the flat maps where the device can draw it. */
  function globeSlot(svg) {
    const box = svg.parentNode;
    let slot = box.querySelector(".sg-slot");
    if (!slot) {
      slot = document.createElement("div");
      slot.className = "sg-slot";
      box.appendChild(slot);
      box.classList.add("sg-box");
      svg.style.display = "none";
    }
    return slot;
  }
  function replayStep() {
    if (globeOn()) return; // on the globe the arcs keep flying by themselves
    if (document.hidden || !replayList.length || $("view-attacks").hidden) return;
    const i = replayAt++ % replayList.length;
    const e = replayList[i];
    playShot(
      $("dots"),
      e.ll,
      e.test ? "test" : e.level === "high" ? "high" : e.level === "low" ? "low" : "med"
    );
    const items = $("feed").querySelectorAll("li[data-i]");
    items.forEach(li => li.classList.remove("flash"));
    const idx = (window.__ev || []).indexOf(e);
    const li = $("feed").querySelector(`li[data-i="${idx}"]`);
    if (li) li.classList.add("flash");
  }
  setInterval(replayStep, 2600);
  const cap = t =>
    String(t || "")
      .charAt(0)
      .toUpperCase() + String(t || "").slice(1);
  const WX = { clear: ["☀️", "Clear"], watch: ["🌤", "Watch"], storm: ["⛈", "Stormy"] };
  const CH = { email: "📧", text: "💬", call: "📞", web: "🌐", link: "🌐" };
  function drawScams(r) {
    if (!r) return;
    const w = r.us || { level: "clear" };
    const [icon, word] = WX[w.level] || WX.clear;
    $("uswx").className = "wxcard wx-" + w.level;
    $("uswx").innerHTML =
      `<span class="wx-ic" aria-hidden="true">${icon}</span><span><small>Scam Weather for the US this week</small><b>${esc(word)}${
        w.level !== "clear" && w.kindName
          ? ": " + esc(cap(w.kindName)) + (w.rising ? " is rising" : " is going around")
          : ": no scam waves right now"
      }</b>${w.level !== "clear" && w.tip ? `<span class="tip">👉 ${esc(w.tip)}</span>` : ""}</span>`;
    $("s-week").textContent = r.week || 0;
    $("s-top").textContent = r.kinds && r.kinds[0] ? cap(r.kinds[0].name) : "–";
    $("s-states").textContent = (r.states || []).length;
    if (window.UsRadar) {
      usGlobe = usGlobe || new UsRadar({ countText: s => s.n + " scams caught this week" });
      usGlobe.mount(globeSlot($("usdots")));
      usGlobe.states(r.states || []).catch(() => {});
    } else $("usdots").innerHTML = usMapInner(r.states || []);
    $("worlddots").innerHTML = worldMapInner(r.countries || []);
    $("s-kinds").innerHTML = (r.kinds || []).length
      ? r.kinds.map(k => `<li><b>${esc(cap(k.name))}</b><span>${k.n}</span></li>`).join("")
      : `<li class="muted">None caught yet this week.</li>`;
    $("s-feed").innerHTML = (r.feed || []).length
      ? r.feed
          .slice(0, 10)
          .map(
            f =>
              `<li><span class="ic" aria-hidden="true">${CH[f.ch] || "⚠️"}</span><span class="tx"><b>${esc(cap(f.kindName))}</b><span>${esc(f.where)} · ${esc(ago(f.t))}</span></span></li>`
          )
          .join("")
      : `<li class="muted">Quiet right now. ScamOwl is watching.</li>`;
  }
  // United States / World
  document.querySelectorAll("[data-rv]").forEach(b => {
    b.onclick = () => {
      document.querySelectorAll("[data-rv]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      $("usbox").hidden = b.dataset.rv !== "us";
      $("worldbox").hidden = b.dataset.rv !== "world";
    };
  });
  // Tabs
  const tabs = [
    ["tab-scams", "view-scams"],
    ["tab-attacks", "view-attacks"]
  ];
  tabs.forEach(([t, v]) => {
    $(t).onclick = () =>
      tabs.forEach(([t2, v2]) => {
        $(t2).setAttribute("aria-selected", String(t2 === t));
        $(v2).hidden = v2 !== v;
      });
    // a globe built while its tab was hidden has no size yet: size it to its box and face ScamOwl
    const gl = v === "view-attacks" ? liveGlobe : usGlobe;
    if (gl && gl.fit) requestAnimationFrame(() => (gl.fit(), v === "view-attacks" && gl.home && gl.home()));
  });
  if (/#attacks/.test(location.hash)) $("tab-attacks").click();
  async function tick() {
    try {
      const j = await load();
      window.__ev = j.events || [];
      draw(j);
      drawScams(j.radar);
    } catch (e) {
      if (!$("feed").children.length || /Loading/.test($("feed").textContent))
        $("feed").innerHTML = `<li class="muted">Couldn't reach Shield right now. Trying again soon.</li>`;
    }
  }
  if (EMBED) {
    // Live data from the Owner app. Only messages from this same site are accepted.
    addEventListener("message", m => {
      if (m.origin !== location.origin || !m.data || m.data.type !== "shield-live") return;
      try {
        window.__ev = m.data.data.events || [];
        draw(m.data.data);
        drawScams(m.data.data.radar);
      } catch (e) {}
    });
    if (DEMO) tick();
    return;
  }
  tick();
  setInterval(() => !document.hidden && tick(), 15000);
})();
