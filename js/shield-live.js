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
      test: { passed: 37, total: 37, at: d(900) },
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
  async function tick() {
    try {
      draw(await load());
    } catch (e) {
      if (!$("feed").children.length || /Loading/.test($("feed").textContent))
        $("feed").innerHTML = `<li class="muted">Couldn't reach Shield right now. Trying again soon.</li>`;
    }
  }
  tick();
  setInterval(() => !document.hidden && tick(), 15000);
})();
