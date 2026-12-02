/*
 * ScamSense · Shield attack map (shared by the Owner app and Shield Live)
 * A dotted world map (img/world-dots.svg, 1000 x 500, equirectangular) with:
 *  - an arc from each attacker's city to ScamSense's front door (Google's us-central data center in Iowa),
 *  - a dot and a city label for each place, red for serious, amber for the rest, blue for tests.
 * Arcs are only drawn for attacks, where the front door really knows the attacker's location.
 */
"use strict";
const SHIELD_HOME = { ll: [41.26, -95.86], name: "ScamSense" }; // our front door (Council Bluffs, Iowa)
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
  const dots = groups
    .map((g, i) => {
      const [x, y] = mapXY(g.ll);
      const city = String(g.place || "").split(",")[0];
      const right = x < 880;
      return `<g class="pt lv-${g.level}" data-g="${i}" ${opts.clickable ? `tabindex="0" role="button" aria-label="${mapEsc(g.place)}: ${g.n} ${g.n === 1 ? "event" : "events"}. Open details."` : ""}>
        ${g.fresh ? `<circle class="ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/>` : ""}
        <circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"/>
        <circle class="core" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5"/>
        ${labelled.has(i) ? `<text x="${(x + (right ? 8 : -8)).toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="${right ? "start" : "end"}">${mapEsc(city)}${g.n > 1 ? " · " + g.n : ""}</text>` : ""}
      </g>`;
    })
    .join("");
  const homeMark = `<g class="home-pt"><circle class="ring" cx="${home[0].toFixed(1)}" cy="${home[1].toFixed(1)}" r="7"/><circle class="core" cx="${home[0].toFixed(1)}" cy="${home[1].toFixed(1)}" r="5.5"/><text x="${(home[0] - 9).toFixed(1)}" y="${(home[1] - 9).toFixed(1)}" text-anchor="end">🛡 ${SHIELD_HOME.name}</text></g>`;
  return `<g class="arcs">${arcs}</g>${homeMark}<g class="pts">${dots}</g><path class="shot" d="" pathLength="100"/>`;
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
