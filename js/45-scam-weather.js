/*
 * ScamSense · Scam Weather
 * A simple local scam forecast on Home: ☀️ Clear, 🌤 Watch, or ⛈ Stormy, with one tip.
 * It comes from the scams ScamSense actually caught for everyone (Scam Radar on the server), for the
 * person's state when 3 or more people there are protected, otherwise for the whole US.
 * It only needs the state from "About you". Nothing about the person is sent to get it.
 */
"use strict";

const WX_KEY = "scamwx";
const WX_HOURS = 3; // check again after this long
const WX_TIPS = {
  payment: [
    "Nobody real asks you to pay with gift cards, crypto, or a wire. Stop and call someone you trust first.",
    "Nadie real le pide pagar con tarjetas de regalo, cripto o transferencia. Deténgase y llame a alguien de confianza."
  ],
  account: [
    "Never share a code that was texted or emailed to you, even with someone who says they're from the company.",
    "Nunca comparta un código que le llegó por mensaje o correo, ni siquiera con alguien que dice ser de la empresa."
  ],
  pressure: [
    "Real companies give you time. If a message says “right now or else”, slow down and check first.",
    "Las empresas reales le dan tiempo. Si un mensaje dice “ahora mismo o si no”, vaya despacio y revise primero."
  ],
  threat: [
    "Police and government agencies don't call or text to demand money. Hang up and call the agency's real number.",
    "La policía y el gobierno no llaman ni escriben para exigir dinero. Cuelgue y llame al número real de la agencia."
  ],
  family: [
    "If a grandchild or relative says they're in trouble, hang up and call them back on the number you already have.",
    "Si un nieto o familiar dice que está en problemas, cuelgue y llámelo al número que usted ya tiene."
  ],
  prize: [
    "If you have to pay to get a prize, it's not a prize. Don't send money or your details.",
    "Si tiene que pagar para recibir un premio, no es un premio. No envíe dinero ni sus datos."
  ],
  callback: [
    "Don't call the number in a “refund” or “order problem” message. Use the number on the company's real website.",
    "No llame al número de un mensaje de “reembolso” o “problema con su pedido”. Use el número del sitio web real."
  ],
  tech: [
    "Microsoft and Apple never call or pop up asking to fix your computer. Close it and don't let anyone connect.",
    "Microsoft y Apple nunca llaman ni muestran avisos para arreglar su computadora. Ciérrelo y no deje que nadie se conecte."
  ],
  toll: [
    "Toll and delivery companies don't text payment links. Don't tap the link; check on the real website instead.",
    "Las compañías de peaje y de entregas no envían enlaces de pago por mensaje. No toque el enlace; revise en el sitio real."
  ],
  sender: [
    "The name on a message can be faked. Check the real email address or call the company yourself.",
    "El nombre en un mensaje se puede falsificar. Revise la dirección real o llame usted mismo a la empresa."
  ],
  link: [
    "Don't sign in from a link in a message. Open the website or app yourself instead.",
    "No inicie sesión desde un enlace en un mensaje. Abra usted mismo el sitio web o la app."
  ],
  crypto: [
    "Anyone promising big, sure returns on crypto is a scammer. Don't invest through someone you met online.",
    "Quien promete ganancias grandes y seguras con cripto es un estafador. No invierta con alguien que conoció en línea."
  ],
  storage: [
    "“Your storage is full” emails with payment links are fake. Check your account in the real app instead.",
    "Los correos de “su almacenamiento está lleno” con enlaces de pago son falsos. Revise su cuenta en la app real."
  ],
  job: [
    "Real jobs don't pay you before you start or ask you to buy equipment. Don't send money or your ID.",
    "Los trabajos reales no le pagan antes de empezar ni le piden comprar equipo. No envíe dinero ni su identificación."
  ],
  romance: [
    "Never send money or gift cards to someone you've only met online, however kind they seem.",
    "Nunca envíe dinero ni tarjetas de regalo a alguien que solo conoce en línea, por amable que parezca."
  ],
  loan: [
    "Real lenders don't ask for a fee before giving you a loan. Don't pay upfront.",
    "Los prestamistas reales no cobran una tarifa antes de darle un préstamo. No pague por adelantado."
  ]
};
const WX_DEFAULT_TIP = [
  "If a message rushes you to pay, click, or share a code, stop and check it with ScamSense first.",
  "Si un mensaje le apura a pagar, hacer clic o compartir un código, deténgase y revíselo primero con ScamSense."
];
const WX_LOOK = {
  clear: ["☀️", () => tr("Clear", "Despejado")],
  watch: ["🌤", () => tr("Watch", "Atención")],
  storm: ["⛈", () => tr("Stormy", "Tormenta")]
};
function wxState() {
  const c = cfg();
  const us =
    !c.country || (typeof isUS === "function" ? isUS(c.country) : /united states|usa/i.test(c.country));
  return us ? String(c.state || "").toUpperCase() : "";
}
const wxCountry = () => String(cfg().country || "");
const wxPlace = () => wxState() + "|" + wxCountry();
function wxCached() {
  const w = S.get(WX_KEY, null);
  return w && w.data && w.state === wxPlace() ? w : null;
}
let wxLoading = false;
async function refreshScamWeather(force) {
  if (wxLoading || !serverOn() || !navigator.onLine) return;
  const c = wxCached();
  if (!force && c && Date.now() - c.at < WX_HOURS * 36e5) return;
  wxLoading = true;
  try {
    const j = await serverPost({ mode: "weather", state: wxState(), country: wxCountry() });
    if (j && j.ok) {
      S.set(WX_KEY, { at: Date.now(), state: wxPlace(), data: j });
      const box = document.getElementById("scamwx");
      if (box) box.outerHTML = scamWeatherHTML();
      bindScamWeather();
    }
  } catch (e) {
  } finally {
    wxLoading = false;
  }
}
const wxArea = w =>
  w.local ? w.area : w.scope === "world" ? tr("Worldwide", "Todo el mundo") : tr("the US", "EE. UU.");
function wxLine(w) {
  if (w.level === "clear") return tr("No scam waves right now", "No hay olas de estafas ahora");
  const kind = w.kind && typeof TYPES !== "undefined" ? TYPES[w.kind] : "";
  if (!kind) return tr("Scams are going around", "Hay estafas circulando");
  const k = kind.charAt(0).toUpperCase() + kind.slice(1);
  return w.rising
    ? tr(k + " is rising", k + " va en aumento")
    : tr(k + " is going around", k + " está circulando");
}
/* The Home card. */
function scamWeatherHTML() {
  const c = wxCached();
  if (!c) return `<div id="scamwx" hidden></div>`;
  const w = c.data;
  const [icon, word] = WX_LOOK[w.level] || WX_LOOK.clear;
  return `<button class="scamwx wx-${w.level}" id="scamwx" aria-label="${esc(tr("Scam Weather", "Clima de estafas"))}: ${esc(word())}">
    <span class="wx-ic" aria-hidden="true">${icon}</span>
    <span class="wx-tx"><small>${esc(tr("Scam Weather", "Clima de estafas"))} · ${esc(wxArea(w))}</small><b>${esc(word())}: ${esc(wxLine(w))}</b></span>${ic("chev", "chev")}
  </button>`;
}
function bindScamWeather() {
  const b = document.getElementById("scamwx");
  if (b && !b.hidden) b.onclick = showScamWeather;
}
function showScamWeather() {
  const c = wxCached();
  if (!c) return;
  const w = c.data;
  const [icon, word] = WX_LOOK[w.level] || WX_LOOK.clear;
  const tip = WX_TIPS[w.kind] || WX_DEFAULT_TIP;
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="wx-h"><section class="gate-body">
    <div class="wx-big" aria-hidden="true">${icon}</div>
    <h1 id="wx-h">${esc(tr("Scam Weather", "Clima de estafas"))}: ${esc(word())}</h1>
    <p class="muted">${esc(wxArea(w))}${!w.local ? " · " + esc(tr("Your area gets its own forecast once more people there use ScamSense.", "Su zona tendrá su propio pronóstico cuando más personas allí usen ScamSense.")) : ""}</p>
    <p><b>${esc(wxLine(w))}</b>${w.n ? " · " + esc(tr(`${w.kindCount || w.n} caught this week`, `${w.kindCount || w.n} detectadas esta semana`)) : ""}</p>
    <div class="wx-tip">👉 ${esc(tr(tip[0], tip[1]))}</div>
    <p class="small muted">${esc(
      tr(
        "Made from the scams ScamSense caught for everyone this week. Only the kind of scam is counted, never anyone's messages.",
        "Se basa en las estafas que ScamSense detectó para todos esta semana. Solo se cuenta el tipo de estafa, nunca los mensajes de nadie."
      )
    )}</p>
    <button class="gate-btn primary-btn" type="button" id="wx-ok">${esc(tr("Got it", "Entendido"))}</button>
  </section></div>`;
  document.body.appendChild(m);
  m.querySelector("#wx-ok").onclick = () => m.remove();
}
setTimeout(() => refreshScamWeather(false), 3000);
addEventListener("visibilitychange", () => !document.hidden && refreshScamWeather(false));
