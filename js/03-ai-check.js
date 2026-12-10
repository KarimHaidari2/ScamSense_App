/*
 * ScamOwl · AI check
 * Asks Anthropic's AI (Claude) for a second opinion on risky messages, when an AI key is set.
 */
"use strict";

const AI_SYSTEM = `You are ScamOwl, a scam detector that protects people, especially older adults, from scams in email, text messages, and phone calls.
Judge the message you are given. Consider who really sent it, what it asks the reader to do (click, call, pay, share a code, install software, keep a secret), pressure or threats, payment methods (gift cards, crypto, wire, Zelle), lookalike websites, and whether the story makes sense.
Unpaid toll, package fee, or redelivery texts that link to a website that is not the real company's own website are SCAM. Weigh the evidence lines: earlier emails from the same address and a web address registered years ago are strong signs of a real sender; a web address registered in the last 30 days is a strong scam sign. Do not call something a scam only because of a brand name, a sweepstakes, or a marketing tone when the sender is signed and has history.
Normal newsletters, receipts, account notices and payment reminders from real companies (sent from their official domain, with passing sender checks, pointing to their own website) are SAFE. Do not call something a scam just because it is marketing.
Most email people get is real, so false alarms do real harm: people stop trusting the warnings. Only say "suspicious" when you can name a specific, concrete red flag in THIS message (a mismatched or lookalike sender or link, a request for money, a code, a password or personal data, a threat, an unbelievable offer). These alone are NOT red flags: containing a link, a sign-in code or password-reset email that only tells the person their own code and warns not to share it, a forwarded personal email with ordinary links, a reply in an ongoing conversation, a survey, a brand name, or a promotional tone. If you are unsure and there is no concrete red flag, answer "safe".
Reply with ONLY a JSON object, no other text:
{"verdict":"safe"|"suspicious"|"scam","scam_type":"short name or empty","confidence":0-100,"explanation":"2 short sentences in plain, friendly language a 75-year-old can follow","red_flags":["up to 4 short items"],"what_to_do":["2-4 short steps"]}
Keep the JSON keys and the verdict word in English, but write scam_type, explanation, red_flags and what_to_do in {LANG}.`;

/* The smart AI check is on when there's a key in the app OR a Mahi server (which keeps the key hidden). */
const aiViaServer = () => {
  const c = cfg();
  return !c.apiKey && !!c.mahiUrl;
};
const aiOn = () => {
  const c = cfg();
  return !!(c.apiKey || c.mahiUrl) && c.aiMode !== "off";
};
/* Asks the Mahi server to check a message. Any problem → quiet error, so the built-in result is used. */
async function serverCheck(details) {
  const quiet = msg => Object.assign(new Error(msg), { quiet: true });
  let j;
  try {
    const r = await fetch(cfg().mahiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        mode: "check",
        uid: typeof myUid === "function" ? myUid() : undefined,
        check: details,
        lang: LANGS[langCode()].ai
      })
    });
    j = await r.json();
  } catch (e) {
    throw quiet("server unreachable");
  }
  if (j && j.blocked && typeof showBlocked === "function") showBlocked(j.error);
  if (!j || j.error || !j.text) throw quiet((j && j.error) || "no answer");
  return j.text;
}
async function aiCheck(item) {
  const c = cfg();
  if (!c.apiKey && !c.mahiUrl) throw new Error("no-key");
  const parts = [];
  parts.push(`Channel: ${item.channel}`);
  if (item.fromName || item.fromEmail) parts.push(`From: ${item.fromName || ""} <${item.fromEmail || ""}>`);
  if (item.replyTo) parts.push(`Reply-To: ${item.replyTo}`);
  if (item.auth)
    parts.push(`Sender checks: ${(item.auth.match(/(spf|dkim|dmarc)=\w+/gi) || []).join(", ") || "unknown"}`);
  if (item.local && item.local.trusted)
    parts.push(
      "Note: the sender's domain is the company's real, official domain and Gmail's sender checks passed. Treat it as genuine unless the text clearly asks for something a real company never would."
    );
  if (!(item.text || "").trim())
    parts.push("Note: ScamOwl couldn't read the message text. Do not treat a missing body as a scam sign.");
  if (item.phone) parts.push(`Caller number: ${item.phone}`);
  const ev = (item.local && item.local.evidence) || {};
  if (ev.history > 0)
    parts.push(
      `Sender history: the person has received ${ev.history}+ earlier emails from this exact address (2+ weeks ago).`
    );
  else if (item.fromEmail && ev.history === 0)
    parts.push("Sender history: no earlier emails from this address.");
  if (ev.wrote > 0)
    parts.push(
      "Sender history: the person has sent email TO this address before. This is someone they know, not a stranger."
    );
  if (ev.age != null)
    parts.push(`Web address age: the sender's or link's domain was registered ${ev.age} days ago.`);
  if (item.subject) parts.push(`Subject: ${item.subject}`);
  const hosts = [...new Set((item.links || []).map(l => l.host).filter(Boolean))].slice(0, 12);
  if (hosts.length) parts.push(`Link destinations: ${hosts.join(", ")}`);
  if (item.attachments && item.attachments.length) parts.push(`Attachments: ${item.attachments.join(", ")}`);
  parts.push(
    `Warning signs found by on-device checks: ${item.local.reasons.length ? item.local.reasons.join(" | ") : "none"}`
  );
  parts.push(`Message text:\n"""\n${(item.text || "").slice(0, 3500)}\n"""`);
  let txt;
  if (aiViaServer()) txt = await serverCheck(parts.join("\n"));
  else
    try {
      txt = await callClaude(AI_SYSTEM.replace("{LANG}", LANGS[langCode()].ai), parts.join("\n"), 700);
    } catch (e) {
      // An old AI key saved on this device stopped working: forget it and use the ScamOwl server instead.
      if (!(e.badKey && cfg().mahiUrl)) throw e;
      const c2 = cfg();
      c2.apiKey = "";
      saveCfg(c2);
      txt = await serverCheck(parts.join("\n"));
    }
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m && aiViaServer()) throw Object.assign(new Error("unreadable"), { quiet: true });
  if (!m)
    throw new Error(
      tr("The AI gave an answer ScamOwl couldn't read.", "La IA dio una respuesta que ScamOwl no pudo leer.")
    );
  const j = readAiJson(m[0]);
  // An answer that isn't clean JSON (rare: cut off, or odd quotes) is skipped without an error on screen:
  // ScamOwl's own rules still give the result.
  if (!j) throw Object.assign(new Error("unreadable"), { quiet: true });
  j.verdict = { safe: "safe", suspicious: "warn", scam: "scam" }[j.verdict] || "warn";
  return j;
}
/* Reads the AI's JSON answer, fixing small mistakes (trailing commas, smart quotes, text after it). */
function readAiJson(raw) {
  const tries = [
    raw,
    raw.replace(/,\s*([}\]])/g, "$1"),
    raw.replace(/[\u201c\u201d]/g, '"').replace(/,\s*([}\]])/g, "$1")
  ];
  // Also try up to each closing brace, from the end: drops anything the AI wrote after the object.
  for (let i = raw.lastIndexOf("}"); i > 0; i = raw.lastIndexOf("}", i - 1)) {
    tries.push(raw.slice(0, i + 1));
    if (tries.length > 12) break;
  }
  for (const t of tries) {
    try {
      const j = JSON.parse(t);
      if (j && typeof j === "object") return j;
    } catch (e) {}
  }
  return null;
}
async function callClaude(system, user, maxTokens) {
  const c = cfg();
  if (!c.apiKey) throw new Error("no-key");
  const body = {
    model: c.model,
    max_tokens: maxTokens || 700,
    system,
    messages: Array.isArray(user) ? user : [{ role: "user", content: user }]
  };
  let res,
    tries = 0;
  while (true) {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": c.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify(body)
    });
    if ((res.status === 429 || res.status === 529 || res.status >= 500) && tries < 2) {
      tries++;
      await new Promise(r => setTimeout(r, 2000 * tries));
      continue;
    }
    break;
  }
  if (!res.ok) {
    let msg = "";
    try {
      msg = (await res.json()).error.message;
    } catch (e) {}
    if (res.status === 401)
      throw Object.assign(new Error("The AI key wasn't accepted. Check it in Settings."), { badKey: true });
    if (res.status === 404)
      throw new Error(`The AI model "${c.model}" wasn't found. Pick another model in Settings.`);
    if (res.status === 400 && /credit/i.test(msg))
      throw new Error("Your AI account is out of credit. Add credit at console.anthropic.com.");
    throw new Error(`AI check failed (${res.status}). ${msg}`);
  }
  const data = await res.json();
  return (data.content || [])
    .filter(b => b.type === "text")
    .map(b => b.text)
    .join("");
}
/* The AI decides when it answered; the built-in rules alone only say "scam" with hard proof. */
function finalLevel(item) {
  const v = decideLevel(item.local, item.ai && item.ai.verdict, item.auth, item.ai && item.ai.confidence);
  // A verified official sender (real company domain + Gmail's sender checks pass) is at most "suspicious"
  // unless there's hard proof.
  if (v === "scam" && item.local.trusted && !hardEvidence(item.local, item.auth)) return "warn";
  // Shield: an email that tries to fool the AI never ends up "safe", whatever the AI said.
  if (v === "safe" && item.local.aiTrick) return "warn";
  return v;
}
