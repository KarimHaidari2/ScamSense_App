/*
 * ScamOwl · 3D live globe
 * The maps in the Owner app (Shield, Scam Radar) and the public Shield Live page, drawn as a dark 3D globe
 * in the style of the big live threat maps (dotted land, glowing atmosphere, attack arcs flying to
 * ScamOwl, rings pulsing on open cases). Built on globe.gl (MIT, vendor/globe.gl.min.js), loaded only
 * when a map is on screen. Without WebGL the pages keep the flat map.
 */
const SG = { lib: null, geo: {} };
function globeSupported() {
  try {
    if (/[?&]flat\b/.test(location.search)) return false;
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) {
    return false;
  }
}
function sgScript(src) {
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = no;
    document.head.appendChild(s);
  });
}
async function sgLib() {
  if (window.Globe) return window.Globe;
  if (!SG.lib) SG.lib = sgScript("vendor/globe.gl.min.js?v=2.46.2");
  await SG.lib;
  return window.Globe;
}
async function sgGeo(name) {
  if (!SG.geo[name]) SG.geo[name] = fetch("data/" + name + ".json").then(r => r.json());
  return SG.geo[name];
}
// ScamOwl's "night owl" look: a dark night-blue Earth, land as warm amber dots (the owl's eyes watching
// at night), attacks in red and orange, ScamOwl's home in shield green.
const SG_COLOR = { high: "#ff4d5e", med: "#ff9f1c", low: "#9db8ff", test: "#5fd3ff", home: "#3ce39b" };
const sgEsc = s =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
const reduceMotion = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

class ScamGlobe {
  constructor(opts) {
    this.opts = opts || {};
    this.host = document.createElement("div");
    this.host.className = "sg-host";
    this.g = null;
    this.ready = this.init().catch(e => {
      this.failed = true;
      throw e;
    });
  }
  async init() {
    const Globe = await sgLib();
    const world = await sgGeo("countries");
    const g = Globe({ animateIn: !reduceMotion(), rendererConfig: { antialias: true, alpha: true } })(
      this.host
    )
      .backgroundColor("rgba(0,0,0,0)")
      // ScamOwl's look: the Earth at night (NASA's night-lights photo, public domain), where scams hit the
      // places people live; attacks fly in as laser arcs and stop at ScamOwl's green shield.
      .globeImageUrl("img/earth-night.jpg")
      .bumpImageUrl("img/earth-topology.png")
      .showAtmosphere(true)
      .atmosphereColor("#6fa8ff")
      .atmosphereAltitude(0.17);
    void world;
    const m = g.globeMaterial();
    m.shininess = 4;
    const c = g.controls();
    c.autoRotate = !reduceMotion() && this.opts.rotate !== false;
    c.autoRotateSpeed = 0.35;
    c.enableZoom = true;
    c.minDistance = 150;
    c.maxDistance = 520;
    // a person dragging the globe stops the spin for a while
    let t = 0;
    c.addEventListener("start", () => {
      c.autoRotate = false;
      clearTimeout(t);
    });
    c.addEventListener("end", () => {
      if (this.opts.rotate !== false && !reduceMotion()) t = setTimeout(() => (c.autoRotate = true), 8000);
    });
    this.g = g;
    new ResizeObserver(() => this.fit()).observe(this.host);
    this.fit();
    if (this.opts.view) g.pointOfView(this.opts.view, 0);
    return g;
  }
  /* Turn and zoom to a place (tap a dot, a row or a state). The spin pauses so it stays there. */
  async flyTo(lat, lng, altitude) {
    const g = await this.ready;
    const c = g.controls();
    c.autoRotate = false;
    clearTimeout(this.spinT);
    if (this.opts.rotate !== false && !reduceMotion())
      this.spinT = setTimeout(() => (c.autoRotate = true), 20000);
    g.pointOfView({ lat, lng, altitude: altitude || 0.9 }, reduceMotion() ? 0 : 1400);
  }
  async home() {
    const g = await this.ready;
    if (this.opts.view) g.pointOfView(this.opts.view, reduceMotion() ? 0 : 1200);
    if (this.opts.rotate !== false && !reduceMotion()) g.controls().autoRotate = true;
  }
  fit() {
    if (!this.g) return;
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (w && h) this.g.width(w).height(h);
  }
  mount(slot) {
    if (!slot) return;
    if (this.host.parentNode !== slot) slot.appendChild(this.host);
    this.fit();
  }
  /* Attacks: one point per place, an arc from each to ScamOwl, rings on open cases and the newest. */
  async attacks(groups, home, onClick) {
    const g = await this.ready;
    const pts = groups.map((x, i) => ({
      i,
      lat: x.ll[0],
      lng: x.ll[1],
      c: SG_COLOR[x.level] || SG_COLOR.low,
      r: Math.min(1.4, 0.45 + Math.sqrt(x.n) * 0.16),
      label: `<div class="sg-tip"><b>${sgEsc(x.place)}</b><span>${sgEsc(x.sub || x.n + " events")}${x.flash ? " · <em>open case</em>" : ""}</span></div>`
    }));
    pts.push({
      i: -1,
      lat: home.ll[0],
      lng: home.ll[1],
      c: SG_COLOR.home,
      r: 0.55,
      label: `<div class="sg-tip"><b>🛡 ${sgEsc(home.name)}</b><span>Our front door</span></div>`
    });
    g.pointsData(pts)
      .pointLat("lat")
      .pointLng("lng")
      .pointColor("c")
      .pointAltitude(0.012)
      .pointRadius("r")
      .pointsMerge(false)
      .pointLabel("label")
      .onPointClick(p => p.i >= 0 && onClick && onClick(p.i));
    g.arcsData(
      groups
        .map((x, i) => ({ i, x }))
        .filter(({ x }) => x.level !== "test" || x.flash)
        .filter(({ x }) => Math.abs(x.ll[0] - home.ll[0]) + Math.abs(x.ll[1] - home.ll[1]) > 3)
        .map(({ i, x }) => ({
          i,
          startLat: x.ll[0],
          startLng: x.ll[1],
          endLat: home.ll[0],
          endLng: home.ll[1],
          color: [SG_COLOR[x.level] || SG_COLOR.low, "#ffffff"],
          speed: x.flash ? 1500 : 2600
        }))
    )
      .arcColor("color")
      .arcStroke(0.85)
      .arcAltitudeAutoScale(0.5)
      .arcDashLength(0.28)
      .arcDashGap(1.6)
      .arcDashInitialGap(() => Math.random() * 1.6)
      .arcDashAnimateTime(d => (reduceMotion() ? 0 : d.speed))
      .arcLabel(d => pts[d.i] && pts[d.i].label)
      .onArcClick(d => onClick && onClick(d.i));
    g.ringsData(
      groups
        .map((x, i) => ({ x, i }))
        .filter(({ x }) => x.flash || x.fresh)
        .map(({ x }) => ({
          lat: x.ll[0],
          lng: x.ll[1],
          c: SG_COLOR[x.level] || SG_COLOR.low,
          fast: !!x.flash
        }))
        .concat([
          { lat: home.ll[0], lng: home.ll[1], c: SG_COLOR.home, fast: false, shield: true },
          { lat: home.ll[0], lng: home.ll[1], c: SG_COLOR.home, fast: true, shield: true }
        ])
    )
      .ringColor(d => t => {
        const a = Math.max(0, 1 - t);
        const h = d.c.replace("#", "");
        const n = parseInt(h, 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(2)})`;
      })
      .ringMaxRadius(d => (d.shield ? (d.fast ? 2.2 : 4.5) : d.fast ? 4.2 : 3))
      .ringPropagationSpeed(d => (d.shield ? (d.fast ? 1.2 : 2) : d.fast ? 4 : 1.6))
      .ringRepeatPeriod(d => (reduceMotion() ? 1e9 : d.shield ? (d.fast ? 420 : 1400) : d.fast ? 650 : 1600));
    g.labelsData(
      groups
        .map((x, i) => ({ x, i }))
        .filter(({ x }) => x.level === "high" || x.flash)
        .slice(0, 8)
        .map(({ x }) => ({
          lat: x.ll[0],
          lng: x.ll[1],
          t: String(x.place || "").split(",")[0] + (x.n > 1 ? " · " + x.n : "")
        }))
        .concat([{ lat: home.ll[0] + 1.6, lng: home.ll[1] + 1.2, t: "ScamOwl shield", home: true }])
    )
      .labelText("t")
      .labelSize(1.3)
      .labelDotRadius(0)
      .labelColor(d => (d.home ? "#5dffb4" : "rgba(240,245,255,0.95)"))
      .labelResolution(2)
      .labelAltitude(0.015);
  }
  /* US states, raised by how many scams, colored by how busy. */
  async states(list, onClick) {
    const g = await this.ready;
    const us = await sgGeo("us-states");
    const byName = {};
    list.forEach(s => (byName[String(s.name || "").toLowerCase()] = s));
    const max = Math.max(1, ...list.map(s => s.n));
    // a smooth heat scale: green (few) → amber → red (most)
    const stops = [
      [0, [60, 227, 155]],
      [0.5, [255, 173, 51]],
      [1, [255, 77, 94]]
    ];
    const col = s => {
      if (!s) return "rgba(40,60,100,0.55)";
      const t = Math.sqrt(s.n / max);
      const k = t <= 0.5 ? 0 : 1;
      const [a, b] = [stops[k], stops[k + 1]];
      const f = (t - a[0]) / (b[0] - a[0]);
      const c = a[1].map((v, j) => Math.round(v + (b[1][j] - v) * f));
      return `rgb(${c.join(",")})`;
    };
    g.polygonsData(us.features)
      .polygonGeoJsonGeometry("geometry")
      .polygonCapColor(f => col(byName[f.properties.n.toLowerCase()]))
      .polygonSideColor(f =>
        byName[f.properties.n.toLowerCase()] ? "rgba(255,255,255,0.12)" : "rgba(40,60,100,0.25)"
      )
      .polygonStrokeColor(() => "rgba(10,20,45,0.9)")
      .polygonAltitude(f => {
        const s = byName[f.properties.n.toLowerCase()];
        return s ? 0.008 + 0.17 * Math.sqrt(s.n / max) : 0.004;
      })
      .polygonLabel(f => {
        const s = byName[f.properties.n.toLowerCase()];
        return `<div class="sg-tip"><b>${sgEsc(f.properties.n)}</b><span>${s ? sgEsc(this.opts.countText ? this.opts.countText(s) : s.n) : "Nothing this week"}</span></div>`;
      })
      .onPolygonClick(f => {
        const s = byName[f.properties.n.toLowerCase()];
        if (s && onClick) onClick(s.st);
      })
      .polygonsTransitionDuration(reduceMotion() ? 0 : 900);
    // the newest state pulses (at the middle of its biggest outline)
    const mid = f => {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
      const ring = polys.map(p => p[0]).sort((a, b) => b.length - a.length)[0] || [];
      let x = 0,
        y = 0;
      ring.forEach(p => ((x += p[0]), (y += p[1])));
      return ring.length ? [y / ring.length, x / ring.length] : null;
    };
    const pulse = list
      .filter(s => s.pulse)
      .map(s => us.features.find(f => f.properties.n.toLowerCase() === String(s.name || "").toLowerCase()))
      .filter(Boolean)
      .map(mid)
      .filter(Boolean);
    g.ringsData(pulse.map(c => ({ lat: c[0], lng: c[1] })))
      .ringColor(() => t => `rgba(255,77,94,${(1 - t).toFixed(2)})`)
      .ringMaxRadius(3.5)
      .ringPropagationSpeed(2.5)
      .ringRepeatPeriod(reduceMotion() ? 1e9 : 900)
      .ringAltitude(0.19);
  }
}
