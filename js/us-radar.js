/*
 * ScamOwl · Scam Weather radar (US map)
 * Scam Radar's map drawn like a weather radar, since ScamOwl reports "Scam Weather": a dark map of the
 * states with glowing borders, each state shaded by how many scams it has, and a radar sweep going round.
 * When the sweep passes a busy state, it flares up like a storm echo. The newest state sends out a beacon.
 * Uses d3 (ISC license, vendor/d3.min.js), loaded only when the map is on screen.
 * Drag to move, scroll or pinch to zoom, tap a state for its details.
 */
const UR = { lib: null, geo: null };
function urLoad() {
  if (window.d3 && window.d3.geoAlbersUsa) return Promise.resolve(window.d3);
  if (!UR.lib)
    UR.lib = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "vendor/d3.min.js?v=7.9.0";
      s.onload = () => ok(window.d3);
      s.onerror = no;
      document.head.appendChild(s);
    });
  return UR.lib;
}
function urGeo() {
  if (!UR.geo) UR.geo = fetch("data/us-states.json").then(r => r.json());
  return UR.geo;
}
const urReduce = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
const urEsc = s =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );

class UsRadar {
  /* opts: { fmt(n) → short number text, countText(state) → tooltip line } */
  constructor(opts) {
    this.opts = opts || {};
    this.host = document.createElement("div");
    this.host.className = "ur-host";
    this.host.innerHTML = `<canvas class="ur-cv"></canvas><div class="ur-tip" hidden></div>`;
    this.cv = this.host.querySelector("canvas");
    this.tip = this.host.querySelector(".ur-tip");
    this.list = [];
    this.view = { k: 1, x: 0, y: 0 };
    this.t0 = performance.now();
    this.ready = this.init();
  }
  async init() {
    const d3 = await urLoad();
    this.d3 = d3;
    this.us = await urGeo();
    this.proj = d3.geoAlbersUsa();
    new ResizeObserver(() => this.fit()).observe(this.host);
    this.bind();
    this.fit();
    const loop = () => {
      if (this.host.isConnected && !document.hidden) this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  mount(slot) {
    if (slot && this.host.parentNode !== slot) slot.appendChild(this.host);
    this.fit();
  }
  fit() {
    if (!this.proj || !this.us) return;
    const W = this.host.clientWidth,
      H = this.host.clientHeight;
    if (!W || !H) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = W;
    this.H = H;
    this.cv.width = W * this.dpr;
    this.cv.height = H * this.dpr;
    this.proj.fitExtent(
      [
        [24, 24],
        [W - 24, H - 24]
      ],
      this.us
    );
    const s = this.proj.scale(),
      t = this.proj.translate();
    this.proj
      .scale(s * this.view.k)
      .translate([
        (t[0] - W / 2) * this.view.k + W / 2 + this.view.x,
        (t[1] - H / 2) * this.view.k + H / 2 + this.view.y
      ]);
    this.path = this.d3.geoPath(this.proj);
    this.shapes = this.us.features.map(f => ({
      f,
      name: f.properties.n,
      p: new Path2D(this.path(f) || ""),
      c: this.path.centroid(f)
    }));
    this.base = null;
  }
  /* list: [{ st, name, n, pulse }] */
  async states(list, onClick) {
    await this.ready;
    this.list = list || [];
    this.onClick = onClick;
    this.by = {};
    this.list.forEach(s => (this.by[String(s.name || "").toLowerCase()] = s));
    this.max = Math.max(1, ...this.list.map(s => s.n));
    this.base = null;
  }
  heat(s) {
    // green (few) → amber → red (most), on a square-root scale so smaller states still show
    const t = Math.sqrt(s.n / this.max);
    const A = [60, 227, 155],
      B = [255, 173, 51],
      C = [255, 77, 94];
    const [a, b, f] = t < 0.5 ? [A, B, t / 0.5] : [B, C, (t - 0.5) / 0.5];
    return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * f));
  }
  drawBase() {
    const off = document.createElement("canvas");
    off.width = this.cv.width;
    off.height = this.cv.height;
    const o = off.getContext("2d");
    o.scale(this.dpr, this.dpr);
    const W = this.W,
      H = this.H;
    const bg = o.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, "#0c1a2e");
    bg.addColorStop(1, "#03060d");
    o.fillStyle = bg;
    o.fillRect(0, 0, W, H);
    // range rings and crosshair, like a radar screen
    const cx = W / 2,
      cy = H / 2,
      R = Math.hypot(W, H) / 2;
    o.strokeStyle = "rgba(60,227,155,0.08)";
    o.lineWidth = 1;
    for (let r = R / 5; r < R; r += R / 5) {
      o.beginPath();
      o.arc(cx, cy, r, 0, Math.PI * 2);
      o.stroke();
    }
    o.beginPath();
    o.moveTo(0, cy);
    o.lineTo(W, cy);
    o.moveTo(cx, 0);
    o.lineTo(cx, H);
    o.stroke();
    // states
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (s) {
        const [r, g, b] = this.heat(s);
        o.fillStyle = `rgba(${r},${g},${b},${0.28 + 0.5 * Math.sqrt(s.n / this.max)})`;
      } else o.fillStyle = "rgba(20,38,64,0.85)";
      o.fill(sh.p);
    });
    o.shadowColor = "#21d4fd";
    o.shadowBlur = 6;
    o.strokeStyle = "rgba(33,212,253,0.55)";
    o.lineWidth = 0.8;
    this.shapes.forEach(sh => o.stroke(sh.p));
    o.shadowBlur = 0;
    this.base = off;
  }
  draw() {
    if (!this.shapes || !this.W) return;
    if (!this.base) this.drawBase();
    const c = this.cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base, 0, 0);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const W = this.W,
      H = this.H,
      cx = W / 2,
      cy = H / 2,
      R = Math.hypot(W, H) / 2;
    const now = performance.now();
    const still = urReduce();
    const ang = still ? -Math.PI / 2 : (((now - this.t0) / 5200) % 1) * Math.PI * 2 - Math.PI / 2;
    // the sweep: a soft green wedge trailing the beam
    if (!still) {
      for (let i = 0; i < 24; i++) {
        const a0 = ang - (i + 1) * 0.035,
          a1 = ang - i * 0.035;
        c.fillStyle = `rgba(60,227,155,${0.16 * (1 - i / 24)})`;
        c.beginPath();
        c.moveTo(cx, cy);
        c.arc(cx, cy, R, a0, a1);
        c.closePath();
        c.fill();
      }
      c.strokeStyle = "rgba(93,255,180,0.7)";
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R);
      c.stroke();
    }
    // echoes: a busy state flares when the beam has just passed over it
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (!s || !sh.c || isNaN(sh.c[0])) return;
      let d = ang - Math.atan2(sh.c[1] - cy, sh.c[0] - cx);
      d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const glow = still ? 0.35 : Math.max(0, 1 - d / 1.4);
      if (glow > 0.02) {
        const [r, g, b] = this.heat(s);
        c.save();
        c.globalAlpha = glow * (0.35 + 0.65 * Math.sqrt(s.n / this.max));
        c.shadowColor = `rgb(${r},${g},${b})`;
        c.shadowBlur = 18;
        c.fillStyle = `rgba(${r},${g},${b},0.55)`;
        c.fill(sh.p);
        c.restore();
      }
    });
    // hovered state
    if (this.hover) {
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      c.stroke(this.hover.p);
    }
    // beacons on the newest state
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (!s || !s.pulse || !sh.c || isNaN(sh.c[0])) return;
      for (let k = 0; k < 2; k++) {
        const t = still ? 0.3 : (now / 1400 + k / 2) % 1;
        c.strokeStyle = `rgba(255,77,94,${1 - t})`;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(sh.c[0], sh.c[1], 6 + t * 34, 0, Math.PI * 2);
        c.stroke();
      }
    });
    // numbers
    c.textAlign = "center";
    c.textBaseline = "middle";
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (!s || !sh.c || isNaN(sh.c[0])) return;
      const txt = this.opts.fmt ? this.opts.fmt(s.n) : String(s.n);
      const r = 10 + Math.min(8, txt.length * 2.4);
      c.fillStyle = "rgba(3,6,13,0.82)";
      c.beginPath();
      c.arc(sh.c[0], sh.c[1], r, 0, Math.PI * 2);
      c.fill();
      const [rr, gg, bb] = this.heat(s);
      c.strokeStyle = `rgb(${rr},${gg},${bb})`;
      c.lineWidth = 1.6;
      c.stroke();
      c.fillStyle = "#ffffff";
      c.font = "800 12px Sora, Inter, system-ui, sans-serif";
      c.fillText(txt, sh.c[0], sh.c[1] + 0.5);
    });
  }
  at(e) {
    const r = this.cv.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    const c = this.cv.getContext("2d");
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return { x, y, sh: (this.shapes || []).find(sh => c.isPointInPath(sh.p, x, y)) };
  }
  bind() {
    let drag = null,
      moved = false;
    const cv = this.cv;
    cv.addEventListener("pointerdown", e => {
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y };
      moved = false;
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", e => {
      if (drag) {
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (moved && this.view.k > 1) {
          this.view.x = drag.vx + dx;
          this.view.y = drag.vy + dy;
          this.fit();
        }
        return;
      }
      const { x, y, sh } = this.at(e);
      this.hover = sh && this.by && this.by[sh.name.toLowerCase()] ? sh : null;
      cv.style.cursor = this.hover ? "pointer" : this.view.k > 1 ? "grab" : "default";
      if (sh) {
        const s = this.by && this.by[sh.name.toLowerCase()];
        this.tip.innerHTML = `<b>${urEsc(sh.name)}</b><span>${s ? urEsc(this.opts.countText ? this.opts.countText(s) : s.n) : "Nothing this week"}</span>`;
        this.tip.style.left = Math.min(x + 14, this.W - 190) + "px";
        this.tip.style.top = Math.max(8, y - 10) + "px";
        this.tip.hidden = false;
      } else this.tip.hidden = true;
    });
    cv.addEventListener("pointerleave", () => {
      this.hover = null;
      this.tip.hidden = true;
    });
    cv.addEventListener("pointerup", e => {
      const was = drag;
      drag = null;
      if (was && !moved) {
        const { sh } = this.at(e);
        const s = sh && this.by && this.by[sh.name.toLowerCase()];
        if (s && this.onClick) this.onClick(s.st);
      }
    });
    cv.addEventListener(
      "wheel",
      e => {
        e.preventDefault();
        this.zoom(e.deltaY < 0 ? 1.15 : 0.87);
      },
      { passive: false }
    );
    // two-finger pinch on phones
    const pts = new Map();
    let pinch0 = 0;
    cv.addEventListener("pointerdown", e => pts.set(e.pointerId, e));
    cv.addEventListener("pointermove", e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, e);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (pinch0) this.zoom(d / pinch0);
        pinch0 = d;
      }
    });
    const end = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch0 = 0;
    };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
  }
  zoom(f) {
    this.view.k = Math.min(5, Math.max(1, this.view.k * f));
    if (this.view.k === 1) this.view.x = this.view.y = 0;
    this.fit();
  }
  reset() {
    this.view = { k: 1, x: 0, y: 0 };
    this.fit();
  }
}
window.UsRadar = UsRadar;
