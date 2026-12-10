/*
 * ScamOwl Shield · Front door (Google App Engine)
 * Every request from the ScamOwl apps comes here first. The door:
 *  - learns where the visitor is (Google adds country, region, city and map position to every request),
 *  - turns the IP address into a private code for blocking and maps. The raw IP goes on, signed, to the
 *    Mahi Server, which writes it down only for serious attacks (evidence for the police, 90 days).
 *    The door itself never stores it,
 *  - stops floods and blocked visitors right here, before they reach the Mahi Server,
 *  - signs the location with a secret only the door and the Mahi Server know, so nobody can fake it,
 *  - and passes the request on to the Mahi Server (Google Apps Script) at a private address that only
 *    the door knows (MAHI_URL), so nobody can go around the door.
 * It also reads other email (iCloud, Yahoo, AOL...) for the Mahi Server: see mail.js.
 * No outside packages: plain Node.js.
 */
"use strict";
const http = require("http");
const crypto = require("crypto");
const mail = require("./mail");

const MAHI = process.env.MAHI_URL;
const SECRET = process.env.DOOR_SECRET;
const PORT = process.env.PORT || 8080;
const FLOOD_PER_MIN = 300; // requests from one IP in a minute
const MAX_BODY = 6 * 1024 * 1024;
// The Mahi Server's old public address (it's in the app code). When MAHI_URL is a different, private
// address, the server is hidden: the door is the only way in.
const PUBLIC_ID = "AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg";
const HIDDEN = !!MAHI && MAHI.indexOf(PUBLIC_ID) < 0;

const blocked = new Map(); // private IP code -> blocked until (ms)
const mailTries = new Map(); // private IP code -> { n, start }: "connect this email" tries (password guessing)
const hits = new Map(); // private IP code -> { n, start }
const ipCode = ip =>
  crypto
    .createHmac("sha256", SECRET)
    .update("ip|" + ip)
    .digest("hex")
    .slice(0, 24);
// Signed as plain ASCII (encodeURIComponent) so the Mahi Server (Apps Script) computes exactly the same thing.
const sign = parts =>
  crypto
    .createHmac("sha256", SECRET)
    .update(encodeURIComponent(parts.join("|")))
    .digest("hex")
    .slice(0, 32);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};
const send = (res, code, obj) => {
  res.writeHead(code, CORS);
  res.end(typeof obj === "string" ? obj : JSON.stringify(obj));
};

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of blocked) if (v < now) blocked.delete(k);
  for (const [k, v] of hits) if (now - v.start > 60000) hits.delete(k);
  for (const [k, v] of mailTries) if (now - v.start > 15 * 60000) mailTries.delete(k);
}, 60000).unref();

http
  .createServer((req, res) => {
    if (req.method === "OPTIONS") return send(res, 204, "");
    if (req.method === "GET")
      return send(res, 200, {
        ok: true,
        door: "ScamOwl Shield",
        ready: !!(MAHI && SECRET),
        hidden: HIDDEN,
        mail: true // reads iCloud/Yahoo/AOL (mail.js)
      });
    if (req.method !== "POST") return send(res, 405, { error: "Not allowed." });
    if (!MAHI || !SECRET) return send(res, 503, { error: "The door isn't set up yet." });

    const ip =
      String(req.headers["x-appengine-user-ip"] || "") ||
      String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim() ||
      req.socket.remoteAddress ||
      "";
    const h = ipCode(ip);
    const now = Date.now();
    if ((blocked.get(h) || 0) > now)
      return send(res, 403, {
        error: "For your safety, ScamOwl paused this connection for a while.",
        shield: true
      });
    const f = hits.get(h);
    if (!f || now - f.start > 60000) hits.set(h, { n: 1, start: now });
    else if (++f.n > FLOOD_PER_MIN) {
      blocked.set(h, now + 15 * 60000);
      return send(res, 429, { error: "Too many requests. Please wait a while.", shield: true });
    }

    let size = 0;
    const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) {
        send(res, 413, { error: "That was too big to send.", shield: true });
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", async () => {
      if (res.headersSent) return;
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
      } catch (e) {
        return send(res, 400, { error: "Bad request." });
      }
      // The Mahi Server asking the door to read or move email in an iCloud/Yahoo/AOL mailbox (signed).
      if (body._mail && typeof body._mail === "object")
        return send(res, 200, await mail.serverAsk(body._mail, SECRET, sign));
      // The app connecting an iCloud/Yahoo/AOL mailbox: the door tries the password and locks it.
      // The Mahi Server only ever gets the locked copy.
      if (body.mode === "link" && body.action === "imap_add") {
        const mt = mailTries.get(h);
        if (!mt || now - mt.start > 15 * 60000) mailTries.set(h, { n: 1, start: now });
        else if (++mt.n > 8) {
          delete body.pw;
          return send(res, 429, {
            error: "Too many tries. Please wait 15 minutes and try again.",
            shield: true
          });
        }
        const r = await mail.connect(body, SECRET, sign);
        if (r.answer) return send(res, 200, r.answer);
        body = r.forward;
      } else delete body.pw; // a password only ever goes to the step above
      // Where the visitor is, from Google. Unknown values are "".
      const g = k =>
        String(req.headers["x-appengine-" + k] || "")
          .replace(/^\?$|^ZZ$/i, "")
          .slice(0, 60);
      const d = { h, c: g("country"), r: g("region"), ci: g("city"), ll: g("citylatlong"), t: now };
      d.s = sign([d.h, d.c, d.r, d.ci, d.ll, d.t]);
      // The raw IP, signed on its own. The server keeps it only for serious attacks (evidence, 90 days).
      d.ip = String(ip)
        .replace(/^::ffff:/, "")
        .slice(0, 45);
      d.is = sign(["ip", d.h, d.ip, d.t]);
      body._door = d;
      try {
        const r = await fetch(MAHI, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(body),
          redirect: "follow"
        });
        const text = await r.text();
        let j = null;
        try {
          j = JSON.parse(text);
        } catch (e) {}
        if (j && j._doorBlock) {
          // The Mahi Server's Shield asked us to stop this connection at the door too.
          blocked.set(String(j._doorBlock.h), now + Math.min(+j._doorBlock.min || 60, 1440) * 60000);
          delete j._doorBlock;
        }
        send(res, r.ok ? 200 : 502, j || { error: "The ScamOwl server didn't answer. Please try again." });
      } catch (e) {
        send(res, 502, { error: "The ScamOwl server didn't answer. Please try again." });
      }
    });
  })
  .listen(PORT);
