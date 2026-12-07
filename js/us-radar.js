/*
 * ScamOwl · US scam map (command-center style)
 * Dark states with glowing borders. Each state with scams glows: bigger and redder = more scams.
 * Laser bolts fly in from outside and stop over a state, where ScamOwl's green shield ripples (scam stopped).
 * The newest state sends out a white beacon.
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
    o.fillStyle = "#03050c";
    o.fillRect(0, 0, W, H);
    // faint lat/long grid, like a command-center screen
    const p2 = this.d3.geoPath(this.proj, o);
    o.strokeStyle = "rgba(60,120,200,0.10)";
    o.lineWidth = 0.6;
    o.beginPath();
    p2(this.d3.geoGraticule().step([5, 5])());
    o.stroke();
    // land, a dark tint on states with scams
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (s) {
        const [r, g, b] = this.heat(s);
        o.fillStyle = `rgba(${r},${g},${b},${0.1 + 0.18 * Math.sqrt(s.n / this.max)})`;
      } else o.fillStyle = "#0a1a2c";
      o.fill(sh.p);
    });
    // glowing borders
    o.shadowColor = "#21d4fd";
    o.shadowBlur = 8;
    o.strokeStyle = "rgba(33,212,253,0.8)";
    o.lineWidth = 0.8;
    this.shapes.forEach(sh => o.stroke(sh.p));
    // states with scams get a border in their own color
    this.shapes.forEach(sh => {
      const s = this.by && this.by[sh.name.toLowerCase()];
      if (!s) return;
      const [r, g, b] = this.heat(s);
      o.shadowColor = `rgb(${r},${g},${b})`;
      o.shadowBlur = 12;
      o.strokeStyle = `rgba(${r},${g},${b},0.95)`;
      o.lineWidth = 1.3;
      o.stroke(sh.p);
    });
    o.shadowBlur = 0;
    this.base = off;
  }
  spots() {
    return this.shapes
      .map(sh => ({ sh, s: this.by && this.by[sh.name.toLowerCase()] }))
      .filter(x => x.s && x.sh.c && !isNaN(x.sh.c[0]));
  }
  fire(now) {
    // a scam comes in from outside and is stopped over the state; busier states get more
    const list = this.spots();
    if (!list.length) return;
    let r = Math.random() * list.reduce((a, x) => a + Math.sqrt(x.s.n), 0);
    const pick = list.find(x => (r -= Math.sqrt(x.s.n)) <= 0) || list[0];
    const W = this.W,
      H = this.H,
      side = Math.floor(Math.random() * 3);
    const from =
      side === 0
        ? [Math.random() * W, -10]
        : side === 1
          ? [W + 10, Math.random() * H * 0.8]
          : [-10, Math.random() * H * 0.8];
    const [cr, cg, cb] = this.heat(pick.s);
    this.bolts.push({ from, sh: pick.sh, c: `rgb(${cr},${cg},${cb})`, t: now });
  }
  draw() {
    if (!this.shapes || !this.W) return;
    if (!this.base) this.drawBase();
    const c = this.cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base, 0, 0);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const now = performance.now();
    const still = urReduce();
    this.bolts = this.bolts || [];
    this.hits = this.hits || [];
    if (!still && now - (this.lastFire || 0) > 900) {
      this.lastFire = now;
      this.fire(now);
    }
    // hotspots: a soft glow that breathes, bigger for busier states
    const list = this.spots();
    list.forEach(({ sh, s }, i) => {
      const [r, g, b] = this.heat(s);
      const t = Math.sqrt(s.n / this.max);
      const breathe = still ? 1 : 1 + 0.12 * Math.sin(now / 700 + i);
      const R = (14 + 30 * t) * breathe;
      const gr = c.createRadialGradient(sh.c[0], sh.c[1], 0, sh.c[0], sh.c[1], R);
      gr.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
      gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      c.fillStyle = gr;
      c.beginPath();
      c.arc(sh.c[0], sh.c[1], R, 0, Math.PI * 2);
      c.fill();
    });
    // laser bolts with fading tails
    c.lineCap = "round";
    this.bolts = this.bolts.filter(b => now - b.t < 1700);
    this.bolts.forEach(b => {
      const k = Math.min(1, (now - b.t) / 1100);
      const s = b.from,
        e = b.sh.c;
      const mx = (s[0] + e[0]) / 2,
        my = Math.min(s[1], e[1]) - Math.hypot(e[0] - s[0], e[1] - s[1]) * 0.22;
      const q = t => [
        (1 - t) * (1 - t) * s[0] + 2 * (1 - t) * t * mx + t * t * e[0],
        (1 - t) * (1 - t) * s[1] + 2 * (1 - t) * t * my + t * t * e[1]
      ];
      const tail = Math.max(0, k - 0.35);
      c.strokeStyle = b.c;
      c.shadowColor = b.c;
      c.shadowBlur = 10;
      for (let i = 0; i < 16; i++) {
        const p1 = q(tail + (k - tail) * (i / 16)),
          p2 = q(tail + (k - tail) * ((i + 1) / 16));
        c.globalAlpha = (i + 1) / 16;
        c.lineWidth = 1 + 2 * ((i + 1) / 16);
        c.beginPath();
        c.moveTo(p1[0], p1[1]);
        c.lineTo(p2[0], p2[1]);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.shadowBlur = 0;
      if (k < 1) {
        const h = q(k);
        c.fillStyle = "#fff";
        c.beginPath();
        c.arc(h[0], h[1], 2.3, 0, Math.PI * 2);
        c.fill();
      } else if (!b.hit) {
        b.hit = 1;
        this.hits.push({ x: e[0], y: e[1], t: now });
      }
    });
    // where a bolt lands, ScamOwl's green shield ripples: the scam was stopped
    this.hits = this.hits.filter(h => now - h.t < 1100);
    this.hits.forEach(h => {
      const k = (now - h.t) / 1100;
      c.strokeStyle = `rgba(93,255,180,${1 - k})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(h.x, h.y, 8 + 26 * k, 0, Math.PI * 2);
      c.stroke();
    });
    // hovered state
    if (this.hover) {
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      c.stroke(this.hover.p);
    }
    // beacon on the newest state
    list.forEach(({ sh, s }) => {
      if (!s.pulse) return;
      for (let k = 0; k < 2; k++) {
        const t = still ? 0.3 : (now / 1400 + k / 2) % 1;
        c.strokeStyle = `rgba(255,255,255,${0.8 * (1 - t)})`;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(sh.c[0], sh.c[1], 6 + t * 30, 0, Math.PI * 2);
        c.stroke();
      }
    });
    // glowing dot and count
    c.textBaseline = "middle";
    list.forEach(({ sh, s }) => {
      const [r, g, b] = this.heat(s);
      c.shadowColor = `rgb(${r},${g},${b})`;
      c.shadowBlur = 12;
      c.fillStyle = `rgb(${r},${g},${b})`;
      c.beginPath();
      c.arc(sh.c[0], sh.c[1], 4, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;
      const txt = this.opts.fmt ? this.opts.fmt(s.n) : String(s.n);
      c.font = "800 13px Sora, Inter, system-ui, sans-serif";
      c.textAlign = "left";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(3,5,12,0.9)";
      c.strokeText(txt, sh.c[0] + 8, sh.c[1] - 9);
      c.fillStyle = "#ffffff";
      c.fillText(txt, sh.c[0] + 8, sh.c[1] - 9);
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
