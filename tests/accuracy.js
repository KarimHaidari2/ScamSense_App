/* ScamOwl accuracy test, on the app's real rules (js/02-scam-rules.js): node tests/accuracy.js
   Each email goes through analyze → evidence → the final decision, with no AI and with the AI's answer
   when the case gives one ("ai": {"verdict","confidence"}). Real emails must end up safe; scams must not. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const ctx = { console, URL, tr: a => a, xl: x => x, uiLang: () => "en", isDisposable: () => false, S: { get: (k, d) => (k === "ownsender" ? "mahi.sender@gmail.com" : d) } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/02-scam-rules.js"), "utf8") + ";this.R={analyze,applyEvidence,decideLevel,hardEvidence};", ctx);
const R = ctx.R;
const parseFrom = f => { const m = String(f).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/); return m ? { name: m[1].trim(), email: m[2].toLowerCase() } : { name: "", email: String(f).toLowerCase() }; };
const cases = ["emails.json", "emails-2.json"].flatMap(f => JSON.parse(fs.readFileSync(path.join(__dirname, f), "utf8")));
let fp = 0, careful = 0, missed = 0, weak = 0;
cases.forEach(c => {
  const f = parseFrom(c.from);
  const urls = (c.text.match(/https?:\/\/[^\s]+/g) || []).map(u => ({ href: u, host: u.replace(/^https?:\/\//, "").split("/")[0].toLowerCase(), text: "" }));
  const msg = { subject: c.subject, text: c.text, fromName: f.name, fromEmail: f.email, replyTo: c.replyTo || "", auth: c.auth || "", source: c.source || "gmail", listUnsub: !!c.unsub, links: urls, attachments: [] };
  const local = R.applyEvidence(R.analyze(msg), { history: c.history || 0, wrote: c.wrote || 0, age: c.age == null ? null : c.age }, msg.auth);
  const ai = c.ai || null;
  let level = R.decideLevel(local, ai && ai.verdict, msg.auth, ai && ai.confidence);
  if (level === "scam" && local.trusted && !R.hardEvidence(local, msg.auth)) level = "warn";
  let mark = "ok";
  if (c.label === "real" && level !== "safe") { mark = level === "scam" ? "FALSE ALARM" : "warn"; level === "scam" ? fp++ : careful++; }
  if (c.label === "scam" && level === "safe") { mark = "MISSED"; missed++; }
  if (c.label === "scam" && level === "warn") { mark = "weak"; weak++; }
  console.log(`${mark.padEnd(11)} ${c.label.padEnd(4)} → ${level.padEnd(4)} ${ai ? "(AI " + ai.verdict + ") " : ""}${c.name}`);
});
const real = cases.filter(c => c.label === "real").length, scam = cases.length - real;
console.log(`\nReal → scam: ${fp}/${real}   Real → "be careful": ${careful}/${real}   Scams missed: ${missed}/${scam}   Scams only "be careful": ${weak}/${scam}`);
process.exitCode = fp || careful || missed ? 1 : 0;
