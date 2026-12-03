/*
 * ScamOwl · Shield attack map (shared by the Owner app and Shield Live)
 * A dotted world map (img/world-dots.svg, 1000 x 500, equirectangular) with:
 *  - an arc from each attacker's city to ScamOwl's front door (Google's us-central data center in Iowa),
 *  - a dot and a city label for each place, red for serious, amber for the rest, blue for tests.
 * Arcs are only drawn for attacks, where the front door really knows the attacker's location.
 */
"use strict";
const SHIELD_HOME = { ll: [41.26, -95.86], name: "ScamOwl" }; // our front door (Council Bluffs, Iowa)
const mapXY = ll => [((ll[1] + 180) / 360) * 1000, ((90 - ll[0]) / 180) * 500];
/* A country's flag from its two-letter code (🇳🇬 for NG). */
const flagOf = c =>
  /^[A-Z]{2}$/.test(String(c || "").toUpperCase())
    ? String.fromCodePoint(
        ...String(c)
          .toUpperCase()
          .split("")
          .map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65)
      )
    : "🌐";
/* A curved line from a to b that bows upward, like a flight path. */
function arcD(a, b) {
  const [x1, y1] = mapXY(a),
    [x2, y2] = mapXY(b);
  const dx = x2 - x1,
    dy = y2 - y1;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const mx = (x1 + x2) / 2,
    my = (y1 + y2) / 2 - Math.min(120, dist * 0.35);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}
const mapEsc = s =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
/* groups: [{ place, ll, level: "high"|"med"|"test", fresh, n, key }]. Returns the SVG's inner markup. */
function attackMapInner(groups, opts) {
  opts = opts || {};
  const home = mapXY(SHIELD_HOME.ll);
  const arcs = groups
    .map(
      (g, i) =>
        `<path class="arc lv-${g.level}${g.fresh ? " arc-new" : ""}" d="${arcD(g.ll, SHIELD_HOME.ll)}" pathLength="100" data-i="${i}"/>`
    )
    .join("");
  const labelled = new Set(
    groups
      .map((g, i) => [g, i])
      .slice(0, opts.labels || 14)
      .map(x => x[1])
  );
  // Places near ScamOwl's home are too close together on a world map: they get a zoomed-in close-up box.
  const near = groups
    .map((g, i) => i)
    .filter(i => {
      const [x, y] = mapXY(groups[i].ll);
      return Math.hypot(x - home[0], y - home[1]) < 25;
    });
  near.forEach(i => labelled.delete(i));
  // Labels of places close together (Tulsa and Broken Arrow) move up or down so they never overlap.
  const boxes = [];
  const home0 = mapXY(SHIELD_HOME.ll);
  boxes.push({
    x1: home0[0] - 9 - SHIELD_HOME.name.length * 7 - 14,
    x2: home0[0] - 9,
    y1: home0[1] - 21,
    y2: home0[1] - 6
  });
  const placeLabel = (x, y, right, text) => {
    const w = text.length * 6.6 + 4;
    const x1 = right ? x + 6 : x - 6 - w,
      x2 = x1 + w;
    for (const dy of [3.5, 17, -10, 30, -23, 43]) {
      const b = { x1, x2, y1: y + dy - 10, y2: y + dy + 2 };
      if (!boxes.some(o => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1)) {
        boxes.push(b);
        return dy;
      }
    }
    return 3.5;
  };
  // Tests are drawn first, so a real attack from the same city sits on top and is never hidden.
  const order = groups
    .map((g, i) => i)
    .sort((a, b) => (groups[a].level === "test" ? 0 : 1) - (groups[b].level === "test" ? 0 : 1));
  const dots = order
    .map(i => {
      const g = groups[i];
      const [x, y] = mapXY(g.ll);
      const city = String(g.place || "").split(",")[0];
      const right = x < 880;
      const ltext = city + (g.n > 1 ? " · " + g.n : "");
      const dy = labelled.has(i) ? placeLabel(x, y, right, ltext) : 3.5;
      return `<g class="pt lv-${g.level}" data-g="${i}" ${opts.clickable && near.indexOf(i) < 0 ? `tabindex="0" role="button" aria-label="${mapEsc(g.place)}: ${g.n} ${g.n === 1 ? "event" : "events"}. Open details."` : ""}>
        ${g.fresh ? `<circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/>` : ""}
        <circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"/>
        <circle class="core" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/>
        ${labelled.has(i) ? `<text x="${(x + (right ? 8 : -8)).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${right ? "start" : "end"}">${mapEsc(city)}${g.n > 1 ? " · " + g.n : ""}</text>` : ""}
      </g>`;
    })
    .join("");
  let zoom = "";
  if (near.length) {
    const BX = 24,
      BY = 268,
      BW = 270,
      BH = 136;
    const pts = near.map(i => mapXY(groups[i].ll));
    const xs = pts.map(p => p[0]),
      ys = pts.map(p => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const k = Math.min((BW - 150) / Math.max(maxX - minX, 0.6), (BH - 60) / Math.max(maxY - minY, 0.6), 60);
    const cx = (minX + maxX) / 2,
      cy = (minY + maxY) / 2;
    const Z = p => [BX + BW / 2 + (p[0] - cx) * k, BY + 22 + (BH - 22) / 2 + (p[1] - cy) * k];
    const zb = [];
    const zLabel = (x, y, text) => {
      const w = text.length * 7.2 + 4;
      for (const [dx, dy, anchor] of [
        [9, 5, "start"],
        [-9, 5, "end"],
        [9, 20, "start"],
        [-9, 20, "end"],
        [9, -10, "start"],
        [-9, -10, "end"]
      ]) {
        const x1 = anchor === "start" ? x + dx : x + dx - w;
        const bb = { x1, x2: x1 + w, y1: y + dy - 12, y2: y + dy + 3 };
        if (bb.x1 < BX + 2 || bb.x2 > BX + BW - 2 || bb.y1 < BY + 20 || bb.y2 > BY + BH - 2) continue;
        if (!zb.some(o => bb.x1 < o.x2 && bb.x2 > o.x1 && bb.y1 < o.y2 && bb.y2 > o.y1)) {
          zb.push(bb);
          return `<text x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${mapEsc(text)}</text>`;
        }
      }
      return "";
    };
    const homeZ = "";
    const zdots = near
      .slice()
      .sort((a, b) => (groups[a].level === "test" ? 0 : 1) - (groups[b].level === "test" ? 0 : 1))
      .map(i => {
        const g = groups[i];
        const [x, y] = Z(mapXY(g.ll));
        const text = String(g.place || "").split(",")[0] + (g.n > 1 ? " · " + g.n : "");
        return `<g class="pt lv-${g.level}" data-g="${i}" ${opts.clickable ? `tabindex="0" role="button" aria-label="${mapEsc(g.place)}: ${g.n} ${g.n === 1 ? "event" : "events"}. Open details."` : ""}><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/><circle class="core" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/>${zLabel(x, y, text)}</g>`;
      })
      .join("");
    zoom = `<g class="zoom"><path class="zoom-line" d="M${home[0].toFixed(1)} ${(home[1] + 8).toFixed(1)}L${(BX + BW / 2).toFixed(1)} ${BY}"/><rect class="zoom-box" x="${BX}" y="${BY}" width="${BW}" height="${BH}" rx="10"/><text class="zoom-title" x="${BX + 12}" y="${BY + 17}">Close-up: near ScamOwl</text>${homeZ}${zdots}</g>`;
  }
  const homeMark = `<g class="home-pt"><circle class="ring" cx="${home[0].toFixed(1)}" cy="${home[1].toFixed(1)}" r="7"/><circle class="core" cx="${home[0].toFixed(1)}" cy="${home[1].toFixed(1)}" r="5.5"/><text x="${(home[0] - 9).toFixed(1)}" y="${(home[1] - 9).toFixed(1)}" text-anchor="end">🛡 ${SHIELD_HOME.name}</text></g>`;
  let grid = "";
  for (let lon = -150; lon <= 180; lon += 30) grid += `M${((lon + 180) / 360) * 1000} 0V500`;
  for (let lat = -60; lat <= 60; lat += 30) grid += `M0 ${((90 - lat) / 180) * 500}H1000`;
  const defs = `<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  return `${defs}<path class="grat" d="${grid}"/><g class="arcs" filter="url(#glow)">${arcs}</g>${homeMark}<g class="pts" filter="url(#glow)">${dots}</g>${zoom}<path class="shot" d="" pathLength="100" filter="url(#glow)"/>`;
}
/* Plays one "shot" along an arc (for the live replay). */
function playShot(svg, ll, level) {
  const shot = svg && svg.querySelector(".shot");
  if (!shot || !ll) return;
  shot.setAttribute("d", arcD(ll, SHIELD_HOME.ll));
  shot.setAttribute("class", "shot lv-" + level);
  void shot.getBoundingClientRect(); // restart the animation
  shot.classList.add("fly");
}

/* ----- The US map for Scam Radar: real state outlines (js/us-map.js), shaded by Scam Weather ----- */
const US_WX_NAME = { storm: "Stormy", watch: "Watch", clear: "Clear" };
/* states: [{ st, name, n, weather }]. Returns the SVG's inner markup (viewBox 0 0 975 610). */
function usMapInner(states, opts) {
  opts = opts || {};
  if (typeof US_MAP === "undefined") return "";
  const by = {};
  (states || []).forEach(x => (by[x.st] = x));
  const max = Math.max(1, ...(states || []).map(x => x.n));
  const shapes = Object.keys(US_MAP)
    .map(k => {
      const s = by[k];
      const cls = s ? "st has wx-" + (s.weather || "clear") : "st";
      const label = s
        ? `${US_MAP[k].n}: ${s.n} ${s.n === 1 ? "scam" : "scams"} this week, Scam Weather ${US_WX_NAME[s.weather] || "Clear"}`
        : US_MAP[k].n;
      return `<path class="${cls}" d="${US_MAP[k].d}" data-st="${k}"${s && opts.clickable ? ` tabindex="0" role="button" aria-label="${mapEsc(label)}"` : ""}><title>${mapEsc(label)}</title></path>`;
    })
    .join("");
  const badges = (states || [])
    .filter(s => US_MAP[s.st])
    .map(s => {
      const [x, y] = US_MAP[s.st].c;
      const r = 9 + 9 * Math.sqrt(s.n / max);
      return `<g class="badge wx-${s.weather || "clear"}" data-st="${s.st}"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}"/><text x="${x}" y="${y + 4}">${s.n}</text></g>`;
    })
    .join("");
  return `<g class="states">${shapes}</g><g class="badges">${badges}</g>`;
}

/* ----- The world map for Scam Radar: real country outlines (js/world-map.js), shaded by Scam Weather ----- */
function worldMapInner(countries, opts) {
  opts = opts || {};
  if (typeof WORLD_MAP === "undefined") return "";
  const by = {};
  (countries || []).forEach(x => (by[x.c] = x));
  const max = Math.max(1, ...(countries || []).map(x => x.n));
  const shapes = Object.keys(WORLD_MAP)
    .map(k => {
      const s = by[k];
      const label = s
        ? `${WORLD_MAP[k].n}: ${s.n} ${s.n === 1 ? "scam" : "scams"} this week, Scam Weather ${US_WX_NAME[s.weather] || "Clear"}`
        : WORLD_MAP[k].n;
      return `<path class="${s ? "st has wx-" + (s.weather || "clear") : "st"}" d="${WORLD_MAP[k].d}" data-c="${k}"${s && opts.clickable ? ` tabindex="0" role="button" aria-label="${mapEsc(label)}"` : ""}><title>${mapEsc(label)}</title></path>`;
    })
    .join("");
  const badges = (countries || [])
    .filter(s => WORLD_MAP[s.c])
    .map(s => {
      const [x, y] = WORLD_MAP[s.c].c;
      const r = 7 + 7 * Math.sqrt(s.n / max);
      return `<g class="badge wx-${s.weather || "clear"}" data-c="${s.c}"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}"/><text x="${x}" y="${y + 3.5}">${s.n}</text></g>`;
    })
    .join("");
  return `<g class="states">${shapes}</g><g class="badges">${badges}</g>`;
}
