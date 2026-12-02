/*
 * ScamSense · Shield Live (public page)
 * Shows what Shield stopped in the last 7 days: a world map, a few numbers, and a feed.
 * The server sends only the kind of attack, the city and what Shield did. Never who.
 * ?demo shows sample data.
 */
"use strict";
(function () {
  const SERVER =
    "https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec";
  const DEMO = /[?&]demo\b/.test(location.search);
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
      places: 7,
      campaigns: 1,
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
  function draw(j) {
    if (!j || !j.ok) throw new Error((j && j.error) || "");
    $("n-stopped").textContent = (j.week && j.week.stopped) || 0;
    $("n-serious").textContent = (j.week && j.week.serious) || 0;
    $("n-places").textContent = j.places || 0;
    $("n-test").textContent = j.test ? j.test.passed + "/" + j.test.total : "–";
    $("n-camp").textContent = j.campaigns || 0;
    const ev = j.events || [];
    const seen = {};
    $("dots").innerHTML = ev
      .filter(e => e.ll)
      .filter(e => !seen[e.where + e.level] && (seen[e.where + e.level] = 1))
      .reverse()
      .map(e => {
        const x = (((e.ll[1] + 180) / 360) * 1000).toFixed(1);
        const y = (((90 - e.ll[0]) / 180) * 500).toFixed(1);
        const cls = e.test ? "d-test" : e.level === "high" ? "d-high" : "d-med";
        const fresh = Date.now() - Date.parse(e.t) < 10 * 60000;
        return `<g class="dot ${cls}"><title>${esc(e.what)} · ${esc(e.where)} · ${esc(ago(e.t))}</title>${fresh ? `<circle class="ring" cx="${x}" cy="${y}" r="7"/>` : ""}<circle cx="${x}" cy="${y}" r="6"/></g>`;
      })
      .join("");
    $("feed").innerHTML = ev.length
      ? ev
          .slice(0, 15)
          .map(
            e =>
              `<li class="${e.test ? "is-test" : e.level === "high" ? "is-high" : ""}"><span class="ic" aria-hidden="true">${icon(e)}</span><span class="tx"><b>${esc(e.test ? "Test attack (a demo, not real)" : e.what)}</b><span>${e.where ? esc(e.where) + " · " : ""}${esc(ago(e.t))}${e.did ? " · " + esc(e.did) : ""}</span></span></li>`
          )
          .join("")
      : `<li class="muted">Quiet right now. Shield is watching.</li>`;
  }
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
    const max = Math.max(1, ...(r.states || []).map(x => x.n));
    const svg = $("usdots");
    svg.querySelectorAll("g").forEach(g => g.remove());
    svg.insertAdjacentHTML(
      "beforeend",
      (r.states || [])
        .filter(x => US_STATE_LL[x.st])
        .map(x => {
          const [cx, cy] = usXY(US_STATE_LL[x.st]);
          const rad = (1.6 + 3.2 * Math.sqrt(x.n / max)).toFixed(2);
          return `<g class="rdot wx-${x.weather}"><title>${esc(x.name)}: ${x.n} scams caught this week · Scam Weather ${esc((WX[x.weather] || WX.clear)[1])}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad}"/><text x="${cx.toFixed(1)}" y="${(cy + 0.9).toFixed(1)}">${esc(x.st)}</text></g>`;
        })
        .join("")
    );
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
      : `<li class="muted">Quiet right now. ScamSense is watching.</li>`;
  }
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
  });
  if (/#attacks/.test(location.hash)) $("tab-attacks").click();
  async function tick() {
    try {
      const j = await load();
      draw(j);
      drawScams(j.radar);
    } catch (e) {
      if (!$("feed").children.length || /Loading/.test($("feed").textContent))
        $("feed").innerHTML = `<li class="muted">Couldn't reach Shield right now. Trying again soon.</li>`;
    }
  }
  tick();
  setInterval(() => !document.hidden && tick(), 15000);
})();
