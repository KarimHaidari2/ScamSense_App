/*
 * ScamOwl Shield · Front door · Other email (iCloud, Yahoo, AOL and most other providers)
 * Google's Apps Script (the Mahi Server) can't talk to a mailbox the way iCloud and Yahoo need (IMAP),
 * so the door does that one job:
 *
 *  - Connecting: the app sends the address and an app-specific password (made on Apple's or Yahoo's
 *    website, read-mail only, can be removed there any time). The door tries it, and if it works it
 *    locks the password (AES-256-GCM) and passes only the locked copy on to the Mahi Server. The
 *    Mahi Server stores the locked copy and can never unlock it. The door stores nothing.
 *  - Reading: the Mahi Server sends the locked copy back with a signed request ("read new emails").
 *    The door unlocks it, reads the newest emails (only the first 64 KB of each), and answers with the
 *    sender, subject and text, the same shape the Gmail reader makes. Nothing is kept.
 *  - Moving: "move this scam to Junk" and "put it back" work the same way.
 *
 * Plain Node.js, no outside packages.
 */
"use strict";
const tls = require("tls");
const dns = require("dns").promises;
const net = require("net");
const crypto = require("crypto");

/* ----- which server for which address ----- */
const PROVIDERS = [
  { re: /@(icloud|me|mac)\.com$/i, host: "imap.mail.me.com", name: "iCloud Mail", local: true },
  { re: /@(yahoo|ymail|rocketmail)\.[a-z.]+$/i, host: "imap.mail.yahoo.com", name: "Yahoo Mail" },
  { re: /@(aol|aim|love|games|wow|ygm)\.com$/i, host: "imap.aol.com", name: "AOL Mail" },
  { re: /@comcast\.net$/i, host: "imap.comcast.net", name: "Xfinity (Comcast)" },
  {
    re: /@(att|sbcglobal|bellsouth|pacbell|swbell|flash|prodigy|ameritech|wans|nvbell|snet)\.net$/i,
    host: "imap.mail.att.net",
    name: "AT&T Mail"
  },
  { re: /@(gmx)\.(com|net|us)$/i, host: "imap.gmx.com", name: "GMX" },
  { re: /@(mail|email|usa|post)\.com$/i, host: "imap.mail.com", name: "mail.com" },
  { re: /@zoho(mail)?\.com$/i, host: "imap.zoho.com", name: "Zoho Mail" },
  { re: /@(fastmail)\.(com|fm)$/i, host: "imap.fastmail.com", name: "Fastmail" },
  { re: /@(proton|protonmail)\.(me|com|ch)$/i, none: "Proton Mail only works with its own Bridge app." },
  { re: /@(gmail|googlemail)\.com$/i, none: "For Gmail, use Connect Gmail instead." },
  {
    re: /@(outlook|hotmail|live|msn)\.[a-z.]+$/i,
    none: "For Outlook or Hotmail, use Connect Outlook instead."
  }
];
function providerFor(email, host) {
  const p = PROVIDERS.find(x => x.re.test(email));
  if (p && p.none) return { error: p.none };
  if (p) return { host: p.host, name: p.name, local: !!p.local };
  const h = String(host || "")
    .toLowerCase()
    .trim();
  if (h) return { host: h, name: h };
  return { host: "imap." + email.split("@")[1], name: email.split("@")[1], guessed: true };
}

/* Only real mail servers on the internet: never this machine, a private network or Google's own
   metadata address. The connection goes to the address checked here (no switching it later). */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const s = ip.toLowerCase();
  if (s.startsWith("::ffff:")) return privateIp(s.slice(7));
  return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s);
}
async function safeAddress(host) {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(host))
    throw userError("That mail server name doesn't look right.");
  let found;
  try {
    found = await dns.lookup(host, { all: true });
  } catch (e) {
    throw userError(`Couldn't find the mail server "${host}".`);
  }
  const ok = found.map(x => x.address).filter(a => !privateIp(a));
  if (!ok.length || ok.length !== found.length) throw userError("That mail server can't be used.");
  return ok[0];
}
let resolveHost = safeAddress; // tests swap this for a local test server
function userError(msg, extra) {
  const e = new Error(msg);
  e.user = true;
  Object.assign(e, extra || {});
  return e;
}

/* ----- a small IMAP client (RFC 3501), just what ScamOwl needs ----- */
const OP_TIMEOUT = 25000;
class Imap {
  constructor() {
    this.buf = Buffer.alloc(0);
    this.n = 0;
    this.waiting = null; // { tag, resolve, reject, untagged: [] }
    this.caps = "";
  }
  async open(host) {
    const where = await resolveHost(host);
    const ip = typeof where === "string" ? where : where.ip;
    const port = typeof where === "string" ? 993 : where.port; // always 993, except in tests
    await new Promise((resolve, reject) => {
      const s = tls.connect({ host: ip, servername: host, port, timeout: OP_TIMEOUT });
      this.sock = s;
      const fail = e => {
        if (this.waiting) this.waiting.reject(e);
        else reject(e);
        this.waiting = null;
      };
      s.on("timeout", () => {
        fail(userError("The mail server took too long to answer. Please try again."));
        s.destroy();
      });
      s.on("error", e => fail(userError("Couldn't connect to the mail server.", { cause: e.message })));
      s.on("close", () => fail(userError("The mail server closed the connection.")));
      // The server says hello first ("* OK ..."): treat it like the answer to a command.
      this.waiting = { tag: "*", untagged: [], resolve, reject };
      s.on("data", d => {
        this.buf = Buffer.concat([this.buf, d]);
        if (this.buf.length > 40 * 1024 * 1024) return fail(userError("That answer was too big."));
        this.pump();
      });
    });
  }
  /* Splits what arrived into responses. A response can carry "literals": {123}\r\n then 123 raw bytes. */
  pump() {
    for (;;) {
      const r = this.readResponse();
      if (!r) return;
      const w = this.waiting;
      if (!w) continue;
      if (w.tag === "*" && /^\* (OK|PREAUTH)/i.test(r.text)) {
        this.waiting = null;
        w.resolve([]);
        continue;
      }
      if (w.tag === "*" && /^\* BYE/i.test(r.text)) {
        this.waiting = null;
        w.reject(userError("The mail server is busy. Please try again in a few minutes."));
        continue;
      }
      if (r.text.startsWith(w.tag + " ")) {
        this.waiting = null;
        const status = r.text.slice(w.tag.length + 1);
        if (/^OK/i.test(status)) w.resolve(w.untagged);
        else w.reject(Object.assign(new Error(status.slice(0, 300)), { imapNo: true }));
      } else if (r.text.startsWith("+")) {
        // a continuation request we don't use (we never send literals)
      } else w.untagged.push(r);
    }
  }
  readResponse() {
    let pos = 0;
    let text = "";
    const lits = [];
    for (;;) {
      const nl = this.buf.indexOf("\r\n", pos);
      if (nl < 0) return null;
      const line = this.buf.toString("latin1", pos, nl);
      const m = line.match(/\{(\d+)\}$/);
      if (!m) {
        text += line;
        this.buf = this.buf.subarray(nl + 2);
        return { text, lits };
      }
      const size = Number(m[1]);
      const start = nl + 2;
      if (this.buf.length < start + size) return null;
      text += line.slice(0, -m[0].length) + "\u0000" + lits.length + "\u0000";
      lits.push(this.buf.subarray(start, start + size));
      pos = start + size;
    }
  }
  run(cmd) {
    if (!this.sock || this.sock.destroyed) return Promise.reject(userError("Not connected."));
    const tag = "S" + ++this.n;
    return new Promise((resolve, reject) => {
      this.waiting = { tag, untagged: [], resolve, reject };
      this.sock.write(tag + " " + cmd + "\r\n");
    });
  }
  close() {
    try {
      if (this.sock && !this.sock.destroyed) {
        this.sock.write("S0 LOGOUT\r\n");
        this.sock.end();
        setTimeout(() => this.sock.destroy(), 1000).unref();
      }
    } catch (e) {}
  }
}
const q = s => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const okText = s => /^[\x20-\x7e]*$/.test(String(s));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const imapDate = ms => {
  const d = new Date(ms);
  return d.getUTCDate() + "-" + MONTHS[d.getUTCMonth()] + "-" + d.getUTCFullYear();
};
const searchIds = rows =>
  rows
    .filter(r => /^\* SEARCH\b/i.test(r.text))
    .map(r => r.text.replace(/^\* SEARCH\s*/i, "").replace(/\(.*\)/, ""))
    .join(" ")
    .split(/\s+/)
    .filter(x => /^\d+$/.test(x))
    .map(Number);

/* Sign in and open a folder. iCloud also accepts just the part before @, so that's tried too. */
async function signIn(box) {
  const c = new Imap();
  await c.open(box.h);
  if (!okText(box.u) || !okText(box.p) || !box.p)
    throw userError("Please paste the password again: it has letters ScamOwl can't send.");
  const tries = [box.u];
  if (box.local && box.u.indexOf("@") > 0) tries.push(box.u.split("@")[0]);
  for (let i = 0; i < tries.length; i++) {
    try {
      await c.run("LOGIN " + q(tries[i]) + " " + q(box.p));
      box.u = tries[i];
      try {
        const caps = await c.run("CAPABILITY");
        c.caps = caps
          .map(r => r.text)
          .join(" ")
          .toUpperCase();
      } catch (e) {}
      return c;
    } catch (e) {
      if (!e.imapNo) throw e;
      if (i === tries.length - 1) {
        c.close();
        throw userError(
          "The mail server said the address or password isn't right. Make sure you pasted the app-specific password (not your usual password).",
          { auth: true }
        );
      }
    }
  }
}
async function openFolder(c, name, write) {
  const rows = await c.run((write ? "SELECT " : "EXAMINE ") + q(name));
  const uv = rows.map(r => (r.text.match(/\[UIDVALIDITY (\d+)\]/i) || [])[1]).find(Boolean);
  return Number(uv || 0);
}
/* Finds the Junk and Sent folders by their special-use flags, else by their usual names. */
async function folders(c) {
  const rows = await c.run('LIST "" "*"');
  const list = rows
    .filter(r => /^\* LIST /i.test(r.text))
    .map(r => {
      const m = r.text.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i);
      if (!m) return null;
      let name = m[2].trim();
      const lit = name.match(/^\u0000(\d+)\u0000$/);
      if (lit) name = r.lits[+lit[1]].toString("utf8");
      else if (name.startsWith('"')) name = name.slice(1, -1).replace(/\\(.)/g, "$1");
      return { flags: m[1].toLowerCase(), name };
    })
    .filter(Boolean);
  const pick = (flag, names) =>
    (list.find(f => f.flags.indexOf(flag) >= 0) || list.find(f => names.test(f.name)) || {}).name || "";
  return {
    junk: pick("\\junk", /^(junk|bulk( mail)?|spam|junk e-?mail)$/i),
    sent: pick("\\sent", /^(sent( messages| items| mail)?)$/i)
  };
}

/* ----- reading an email (the first 64 KB is plenty to judge it) ----- */
const FETCH_BYTES = 65536;
function decodeWords(s) {
  return String(s || "")
    .replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, "$1")
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (m, cs, enc, data) => {
      try {
        const bytes =
          enc.toLowerCase() === "b"
            ? Buffer.from(data, "base64")
            : Buffer.from(
                data
                  .replace(/_/g, " ")
                  .replace(/=([0-9a-f]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16))),
                "latin1"
              );
        return decodeBytes(bytes, cs);
      } catch (e) {
        return m;
      }
    });
}
function decodeBytes(buf, charset) {
  const cs = String(charset || "utf-8")
    .toLowerCase()
    .replace(/^(us-ascii|ascii)$/, "utf-8");
  try {
    return new TextDecoder(cs).decode(buf);
  } catch (e) {
    try {
      return new TextDecoder("utf-8").decode(buf);
    } catch (e2) {
      return buf.toString("latin1");
    }
  }
}
function decodeQP(s) {
  const t = String(s).replace(/=\r?\n/g, "");
  const out = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "=" && /^[0-9a-f]{2}$/i.test(t.substr(i + 1, 2))) {
      out.push(parseInt(t.substr(i + 1, 2), 16));
      i += 2;
    } else out.push(t.charCodeAt(i) & 255);
  }
  return Buffer.from(out);
}
function splitHead(buf) {
  let i = buf.indexOf("\r\n\r\n");
  let gap = 4;
  const j = buf.indexOf("\n\n");
  if (i < 0 || (j >= 0 && j < i)) {
    i = j;
    gap = 2;
  }
  if (i < 0) return { head: buf.toString("latin1"), body: Buffer.alloc(0) };
  return { head: buf.toString("latin1", 0, i), body: buf.subarray(i + gap) };
}
function parseHeaders(head) {
  const H = {};
  head
    .replace(/\r?\n[ \t]+/g, " ")
    .split(/\r?\n/)
    .forEach(line => {
      const k = line.indexOf(":");
      if (k <= 0) return;
      const key = line.slice(0, k).trim().toLowerCase();
      // Header text is mostly ASCII; 8-bit bytes are usually UTF-8.
      let v = line.slice(k + 1).trim();
      if (/[\x80-\xff]/.test(v)) v = decodeBytes(Buffer.from(v, "latin1"), "utf-8");
      H[key] = H[key] ? H[key] + " ; " + v : v;
    });
  return H;
}
function param(value, name) {
  const v = String(value || "");
  const ext = v.match(new RegExp(";\\s*" + name + "\\*0?\\*?=\\s*([^;]+)", "i"));
  if (ext) {
    const raw = ext[1].trim().replace(/^"|"$/g, "");
    const m = raw.match(/^([^']*)'[^']*'(.*)$/);
    try {
      return m ? decodeBytes(Buffer.from(decodeURIComponent(m[2]), "latin1"), m[1]) : raw;
    } catch (e) {
      return raw;
    }
  }
  const m = v.match(new RegExp(";\\s*" + name + '\\s*=\\s*("([^"]*)"|[^;\\s]+)', "i"));
  return m ? decodeWords(m[2] != null ? m[2] : m[1]) : "";
}
function walkPart(buf, H, acc, depth) {
  const ctype = String(H["content-type"] || "text/plain").toLowerCase();
  const type = ctype.split(";")[0].trim();
  const disp = String(H["content-disposition"] || "");
  const fname = param(disp, "filename") || param(H["content-type"], "name");
  if (/^multipart\//.test(type) && depth < 8) {
    const b = param(H["content-type"], "boundary");
    if (!b) return;
    const parts = buf.toString("latin1").split("--" + b);
    parts.slice(1).forEach(p => {
      if (/^--/.test(p)) return; // the closing boundary
      const sub = splitHead(Buffer.from(p.replace(/^\r?\n/, ""), "latin1"));
      walkPart(sub.body, parseHeaders(sub.head), acc, depth + 1);
    });
    return;
  }
  if (type === "message/rfc822") {
    acc.attachments.push(fname || "Forwarded email");
    return;
  }
  const isText = type === "text/plain" || type === "text/html";
  if (!isText || (fname && /^\s*attachment/i.test(disp))) {
    if (fname || !isText) acc.attachments.push(fname || type);
    return;
  }
  const te = String(H["content-transfer-encoding"] || "").toLowerCase();
  let bytes = buf;
  if (te.indexOf("base64") >= 0)
    bytes = Buffer.from(buf.toString("latin1").replace(/[^A-Za-z0-9+/=]/g, ""), "base64");
  else if (te.indexOf("quoted-printable") >= 0) bytes = decodeQP(buf.toString("latin1"));
  const text = decodeBytes(bytes, param(H["content-type"], "charset"));
  if (type === "text/html") acc.html += text;
  else acc.plain += text + "\n";
}
const hostOfUrl = u => {
  const m = String(u || "").match(/^https?:\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase().replace(/^www\./, "") : "";
};
/* HTML to plain text and its links (the same way the Mahi Server does it for Gmail). */
function htmlText(html) {
  const links = [];
  String(html || "").replace(
    /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (m, href, inner) => {
      if (/^https?:/i.test(href) && links.length < 80)
        links.push({
          href: href.replace(/&amp;/g, "&"),
          text: inner
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 140),
          host: hostOfUrl(href)
        });
      return m;
    }
  );
  const text = String(html || "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|p|div|tr|li)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : " "))
    .replace(/\s+/g, " ")
    .trim();
  return { text, links };
}
function addr(v) {
  const s = decodeWords(v || "");
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  return {
    name: m ? m[1].trim() : "",
    email: (m ? m[2] : s)
      .trim()
      .toLowerCase()
      .replace(/\s+.*$/, "")
  };
}
function parseEmail(raw, uid, uv, internalDate) {
  const { head, body } = splitHead(raw);
  const H = parseHeaders(head);
  const acc = { plain: "", html: "", attachments: [] };
  walkPart(body, H, acc, 0);
  let text = acc.plain.trim();
  let links = [];
  if (acc.html) {
    const h = htmlText(acc.html);
    links = h.links;
    if (!text) text = h.text;
  }
  if (!links.length)
    (text.match(/\bhttps?:\/\/[^\s<>"')]+/gi) || [])
      .slice(0, 80)
      .forEach(href => links.push({ href, text: "", host: hostOfUrl(href) }));
  const from = addr(H["from"]);
  const rt = addr(H["reply-to"]);
  const date = Date.parse(H["date"] || "") || Date.parse(internalDate || "") || Date.now();
  return {
    id: uv + ":" + uid,
    uid,
    mid: String(H["message-id"] || "")
      .trim()
      .slice(0, 300),
    folder: "Inbox",
    inSpam: false,
    channel: "email",
    source: "imap",
    fromName: from.name,
    fromEmail: from.email,
    replyTo: H["reply-to"] ? rt.email : "",
    subject: decodeWords(H["subject"] || "").slice(0, 400) || "(no subject)",
    date: Math.min(date, Date.now() + 3600e3),
    text: text.replace(/\s+/g, " ").slice(0, 6000),
    links: links.slice(0, 80),
    attachments: acc.attachments.slice(0, 20).map(x => String(x).slice(0, 120)),
    auth: (H["authentication-results"] || "") + " " + (H["arc-authentication-results"] || ""),
    listUnsub: !!H["list-unsubscribe"]
  };
}
function fetchRows(rows, uv) {
  return rows
    .filter(r => /^\* \d+ FETCH /i.test(r.text))
    .map(r => {
      const uid = Number((r.text.match(/\bUID (\d+)/i) || [])[1] || 0);
      const idate = (r.text.match(/INTERNALDATE "([^"]+)"/i) || [])[1] || "";
      const lit = r.text.match(/BODY\[\](?:<\d+>)? \u0000(\d+)\u0000/i);
      if (!uid || !lit) return null;
      try {
        return parseEmail(r.lits[+lit[1]], uid, uv, idate);
      } catch (e) {
        return null;
      }
    })
    .filter(Boolean);
}

/* ----- what the door is asked to do ----- */
/* The newest emails in the inbox: after the last one read (afterUid), else the last few days. */
async function readNew(box, o) {
  const c = await signIn(box);
  try {
    const uv = await openFolder(c, "INBOX", false);
    const sameBox = o.uv && Number(o.uv) === uv;
    let uids;
    if (sameBox && o.afterUid) {
      uids = searchIds(await c.run("UID SEARCH UID " + (Number(o.afterUid) + 1) + ":*")).filter(
        u => u > Number(o.afterUid)
      );
    } else {
      const days = Math.max(1, Math.min(14, Number(o.days) || 1));
      uids = searchIds(await c.run("UID SEARCH SINCE " + imapDate(Date.now() - days * 864e5)));
    }
    uids.sort((a, b) => a - b);
    const max = Math.max(1, Math.min(200, Number(o.max) || 100));
    const have = new Set((o.have || []).map(x => Number(String(x).split(":").pop())));
    // Oldest first when catching up (the rest come next time); the newest when the app asks.
    const pickFrom = o.oldestFirst ? uids : uids.slice(-max * 2);
    const want = (o.oldestFirst ? pickFrom.slice(0, max) : pickFrom.slice(-max)).filter(u => !have.has(u));
    let items = [];
    for (let i = 0; i < want.length; i += 20) {
      const rows = await c.run(
        "UID FETCH " +
          want.slice(i, i + 20).join(",") +
          " (UID INTERNALDATE BODY.PEEK[]<0." +
          FETCH_BYTES +
          ">)"
      );
      items = items.concat(fetchRows(rows, uv));
    }
    // Evidence, the same as Gmail's: earlier emails from this sender (2+ weeks old), and emails they sent TO them.
    const senders = [
      ...new Set(items.map(it => it.fromEmail).filter(e => /^[^@\s"\\]+@[^@\s"\\]+$/.test(e)))
    ].slice(0, 40);
    const hist = {},
      wrote = {};
    for (const s of senders) {
      try {
        hist[s] = searchIds(
          await c.run("UID SEARCH FROM " + q(s) + " BEFORE " + imapDate(Date.now() - 14 * 864e5))
        ).length;
      } catch (e) {}
    }
    try {
      const f = await folders(c);
      if (f.sent && senders.length) {
        await openFolder(c, f.sent, false);
        for (const s of senders) {
          try {
            wrote[s] = Math.min(2, searchIds(await c.run("UID SEARCH TO " + q(s))).length);
          } catch (e) {}
        }
      }
    } catch (e) {}
    items.forEach(it => {
      it.evHistory = hist[it.fromEmail] != null ? Math.min(3, hist[it.fromEmail]) : null;
      it.evWrote = wrote[it.fromEmail] || 0;
    });
    const newest = uids.length ? uids[uids.length - 1] : Number(o.afterUid) || 0;
    const lastRead = o.oldestFirst && want.length ? Math.max(...want) : newest;
    return { ok: true, uv, items, lastUid: lastRead, more: o.oldestFirst && uids.length > max };
  } finally {
    c.close();
  }
}
/* Moves one email between the inbox and Junk. It's found by its UID, or by its Message-ID. */
async function move(box, o) {
  const c = await signIn(box);
  try {
    const f = await folders(c);
    if (!f.junk) throw userError("This mailbox has no Junk folder.");
    const toJunk = o.to !== "inbox";
    const from = toJunk ? "INBOX" : f.junk;
    const to = toJunk ? f.junk : "INBOX";
    const uv = await openFolder(c, from, true);
    let uid = toJunk && o.uv && Number(o.uv) === uv ? Number(o.uid) || 0 : 0;
    if (!uid && o.mid && okText(o.mid)) {
      const ids = searchIds(await c.run("UID SEARCH HEADER Message-ID " + q(o.mid)));
      uid = ids[ids.length - 1] || 0;
    }
    if (!uid) return { ok: false, gone: true };
    if (c.caps.indexOf("MOVE") >= 0) await c.run("UID MOVE " + uid + " " + q(to));
    else {
      await c.run("UID COPY " + uid + " " + q(to));
      await c.run("UID STORE " + uid + " +FLAGS.SILENT (\\Deleted)");
      await c.run(c.caps.indexOf("UIDPLUS") >= 0 ? "UID EXPUNGE " + uid : "EXPUNGE");
    }
    return { ok: true };
  } finally {
    c.close();
  }
}

/* ----- locking the password ----- */
const keyOf = secret => crypto.createHmac("sha256", secret).update("scamowl-mailbox-key-v1").digest();
function lock(secret, box) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const data = Buffer.concat([c.update(JSON.stringify(box), "utf8"), c.final()]);
  return "v1." + Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}
function unlock(secret, s) {
  const m = String(s || "").match(/^v1\.([A-Za-z0-9_-]+)$/);
  if (!m) throw userError("Please connect this email again.", { auth: true });
  const raw = Buffer.from(m[1], "base64url");
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
  } catch (e) {
    throw userError("Please connect this email again.", { auth: true });
  }
}
const sha32 = s => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, 32);

/* The app's "connect this email" (it goes through the door on its way to the Mahi Server).
   Returns { forward: body } to pass on, or { answer } to send straight back. */
async function connect(body, secret, sign) {
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const pw = String(body.pw || "").replace(/\s+/g, "");
  delete body.pw; // never passed on, whatever happens next
  if (!/^[^@\s"\\]+@[^@\s"\\]+\.[a-z]{2,}$/i.test(email) || email.length > 120)
    return { answer: { error: "Please type the whole email address." } };
  if (!pw || pw.length > 200) return { answer: { error: "Please paste the app-specific password." } };
  const p = providerFor(email, body.host);
  if (p.error) return { answer: { error: p.error } };
  const box = { h: p.host, u: email, p: pw, local: !!p.local };
  let c;
  try {
    c = await signIn(box);
    await openFolder(c, "INBOX", false);
  } catch (e) {
    return {
      answer: {
        error: e.user
          ? p.guessed && !e.auth
            ? `ScamOwl couldn't find the mail server for ${email.split("@")[1]}. Ask your email company for its "IMAP server" and type it in.`
            : e.message
          : "Couldn't connect. Please try again.",
        auth: !!e.auth,
        needHost: !!(p.guessed && !e.auth)
      }
    };
  } finally {
    if (c) c.close();
  }
  const locked = lock(secret, { h: box.h, u: box.u, p: box.p, local: box.local });
  body.email = email;
  body.box = locked;
  body.provider = p.name;
  body.boxSig = sign(["box", email, sha32(locked)]);
  delete body.host;
  return { forward: body };
}

/* A signed request from the Mahi Server: { op, t, sig, box, ... } */
async function serverAsk(m, secret, sign) {
  const t = Number(m.t) || 0;
  if (Math.abs(Date.now() - t) > 5 * 60000) return { error: "Too old." };
  const want = sign(["mail", String(m.op), t, sha32(m.box)]);
  const a = Buffer.from(String(m.sig || ""));
  const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { error: "Not signed." };
  try {
    const box = unlock(secret, m.box);
    if (m.op === "read") return await readNew(box, m);
    if (m.op === "move") return await move(box, m);
    if (m.op === "test") {
      const c = await signIn(box);
      c.close();
      return { ok: true };
    }
    return { error: "Unknown." };
  } catch (e) {
    return { error: e.user ? e.message : "The mail server had a problem.", auth: !!e.auth };
  }
}

module.exports = {
  connect,
  serverAsk,
  // for tests
  _: {
    setResolver: f => (resolveHost = f),
    parseEmail,
    htmlText,
    decodeWords,
    providerFor,
    privateIp,
    lock,
    unlock,
    Imap,
    readNew,
    move
  }
};
