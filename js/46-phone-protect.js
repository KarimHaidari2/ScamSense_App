/*
 * ScamOwl · Phone protection (only inside the ScamOwl phone app)
 * The installed app adds protection a website can't: scam-call labels or blocking, the iPhone text
 * filter, and "Share → ScamOwl". This file shows a Home card and a screen to turn them on.
 * It talks to the phone through the ScamOwlProtect plugin (mobile/android and mobile/ios).
 */
"use strict";

/* A pretend scam text for testing the text filter: the rules mark it a clear scam (checked: score 9). */
const PP_TEXT_SAMPLE =
  "USPS FINAL NOTICE: Your package is on hold due to an unpaid $1.99 fee. Pay within 12 hours at https://usps-redelivery-help.top or it will be returned. Reply Y, then reopen this message to activate the link.";

const inApp = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
/* In the iPhone app, tapping a box to type made iPhone zoom in, and the app couldn't zoom back out.
   There, the page keeps its size (people make text bigger in Settings → Look instead). */
(function noStuckZoom() {
  if (!inApp()) return;
  const m = document.querySelector('meta[name="viewport"]');
  if (m && !/maximum-scale/.test(m.content)) m.content += ", maximum-scale=1";
})();
const protectPlugin = () => (inApp() && Capacitor.Plugins && Capacitor.Plugins.ScamOwlProtect) || null;
let protectState = null;

async function refreshPhoneProtect() {
  const p = protectPlugin();
  if (!p) return;
  try {
    protectState = await p.status();
  } catch (e) {
    protectState = null;
  }
  const box = document.getElementById("phoneprot");
  if (box) box.outerHTML = phoneProtectHTML();
  bindPhoneProtect();
}

/* The Home card. Empty on the website. */
function phoneProtectHTML() {
  if (!protectPlugin()) return "";
  const on = protectState && protectState.calls;
  const count = +(protectState && protectState.listCount) || 0;
  const onLabel =
    count > 0
      ? tr(
          "Watching " + count.toLocaleString() + " known scam numbers",
          "Vigilando " + count.toLocaleString() + " números de estafa"
        )
      : tr("Scam calls are being watched", "Se vigilan las llamadas de estafa");
  return `<button class="scamwx ${on ? "wx-clear" : "wx-watch"}" id="phoneprot">
    <span class="wx-ic" aria-hidden="true">${on ? "📱" : "📵"}</span>
    <span class="wx-tx"><small>${esc(tr("Phone protection", "Protección del teléfono"))}</small><b>${esc(
      on ? onLabel : tr("Turn on scam-call protection", "Active la protección contra llamadas de estafa")
    )}</b></span>${ic("chev", "chev")}
  </button>`;
}
function bindPhoneProtect() {
  const b = document.getElementById("phoneprot");
  if (b) b.onclick = showPhoneProtect;
}

function showPhoneProtect() {
  const p = protectPlugin();
  if (!p) return;
  const st = protectState || {};
  const ios = st.platform === "ios";
  const count = +st.listCount || 0;
  const pill = on =>
    on
      ? `<span class="pp-pill on">${tr("On", "Activado")}</span>`
      : `<span class="pp-pill off">${tr("Off", "Apagado")}</span>`;
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about pp-screen";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="pp-h">
  <header class="pp-top"><button class="pp-back" type="button" id="pp-back">${ic("back")}<span>${tr(
    "Back",
    "Atrás"
  )}</span></button><h1 id="pp-h">${tr("Phone protection", "Protección del teléfono")}</h1></header>
  <section class="gate-body pp-body">

    <div class="pp-card">
      <div class="pp-head"><span class="pp-ic" aria-hidden="true">📞</span><b>${tr("Scam calls", "Llamadas de estafa")}</b>${pill(st.calls)}</div>
      ${
        st.calls
          ? ""
          : `<button class="gate-btn primary-btn" type="button" id="pp-calls">${
              ios ? tr("Turn on in Settings", "Activar en Ajustes") : tr("Turn on", "Activar")
            }</button>${
              ios
                ? `<p class="pp-steps">${tr(
                    "Settings → Apps → Phone → Call Blocking & Identification → ScamOwl",
                    "Ajustes → Apps → Teléfono → Bloqueo e identificación de llamadas → ScamOwl"
                  )}</p>`
                : ""
            }`
      }
      <p class="pp-q">${tr("When a known scam number calls:", "Cuando llama un número de estafa conocido:")}</p>
      <label class="pp-opt"><input type="radio" name="pp-mode" value="warn"${st.block ? "" : " checked"}><span><b>${tr(
        "Warn me",
        "Avisarme"
      )}</b> <em>${tr("(recommended)", "(recomendado)")}</em><br>${
        ios
          ? tr(
              "The phone rings and shows “Scam Likely” (with the kind of scam when ScamOwl knows it, like “Scam Likely (Bank scam)”).",
              "El teléfono suena y muestra “Scam Likely” (con el tipo de estafa cuando ScamOwl lo sabe, como “Scam Likely (Bank scam)”)."
            )
          : tr(
              "The call is silenced and you get a note saying why.",
              "La llamada se silencia y recibe un aviso con el motivo."
            )
      }</span></label>
      <label class="pp-opt"><input type="radio" name="pp-mode" value="block"${st.block ? " checked" : ""}><span><b>${tr(
        "Block it",
        "Bloquearla"
      )}</b><br>${tr("The phone doesn't ring at all.", "El teléfono no suena.")}</span></label>
      ${
        ios && st.calls
          ? `<div class="pp-test"><p class="pp-q">${tr("Test it", "Pruébelo")}</p><p>${tr(
              "Type the number of a friend or family member. For 10 minutes, their calls show as “Scam Likely (TEST)”. Ask them to call you with a normal phone call (not WhatsApp or FaceTime). Use a number that is NOT saved in your Contacts: iPhone always shows a saved contact's name instead of any warning.",
              "Escriba el número de un amigo o familiar. Durante 10 minutos, sus llamadas aparecerán como “Scam Likely (TEST)”. Pídale que le llame con una llamada normal (no WhatsApp ni FaceTime). Use un número que NO esté guardado en sus Contactos: el iPhone siempre muestra el nombre de un contacto guardado en lugar de cualquier aviso."
            )}</p><div class="pp-testrow"><input type="tel" id="pp-testnum" inputmode="tel" autocomplete="off" placeholder="(918) 555-1234" aria-label="${tr(
              "Phone number to test with",
              "Número para la prueba"
            )}"><button class="gate-btn" type="button" id="pp-test">${tr("Start test", "Empezar")}</button></div></div>`
          : ""
      }
      <p class="pp-meta">${tr("Scam numbers on this phone", "Números de estafa en este teléfono")}: <b>${count}</b> · <button class="linklike" type="button" id="pp-refresh">${tr(
        "Update now",
        "Actualizar ahora"
      )}</button></p>
    </div>

    <div class="pp-card">
      <div class="pp-head"><span class="pp-ic" aria-hidden="true">💬</span><b>${tr("Scam texts", "Mensajes de estafa")}</b></div>
      ${
        ios
          ? `<p>${tr(
              "Scam texts from people not in your contacts go to the Junk folder. They are checked on your phone and never sent anywhere. ScamOwl also checks the sender against its known scam-number list, and sorts codes and receipts into Transactions and ads into Promotions.",
              "Los mensajes de estafa de personas que no están en sus contactos van a la carpeta de basura. Se revisan en su teléfono y nunca se envían a ningún lado. ScamOwl también compara el remitente con su lista de números de estafa, y ordena los códigos y recibos en Transacciones y los anuncios en Promociones."
            )}</p>
            <p class="pp-label">${tr("Turn it on", "Activarlo")}</p>
            <p class="pp-steps">${tr(
              "Settings → Apps → Messages → Text Message Filter → ScamOwl",
              "Ajustes → Apps → Mensajes → Filtro de mensajes → ScamOwl"
            )}</p>
            <div class="pp-test"><p class="pp-q">${tr("Test it", "Pruébelo")}</p><p>${tr(
              "Copy this pretend scam text and ask someone who is NOT in your Contacts to send it to you as a normal text (green bubble, not iMessage or WhatsApp). It should go straight to Junk with no buzz.",
              "Copie este mensaje de estafa de prueba y pida a alguien que NO esté en sus Contactos que se lo envíe como mensaje normal (burbuja verde, no iMessage ni WhatsApp). Debería ir directo a Basura sin sonar."
            )}</p><p class="pp-steps" id="pp-sample">${esc(PP_TEXT_SAMPLE)}</p><button class="gate-btn" type="button" id="pp-copytext">${tr("Copy the test text", "Copiar el mensaje de prueba")}</button></div>
            <p class="pp-label">${tr("See what was moved", "Ver lo que se movió")}</p>
            <p class="pp-steps">${tr(
              "Messages → Filters (top left) → Junk. Not a scam? Open it and tap “Not Junk”.",
              "Mensajes → Filtros (arriba a la izquierda) → Basura. ¿No es estafa? Ábralo y toque “No es basura”."
            )}</p>`
          : `<p>${tr(
              "Android lets only the main texting app read texts. To check one: press and hold the message → Share → ScamOwl.",
              "Android solo deja leer mensajes a la app principal de mensajes. Para revisar uno: mantenga presionado el mensaje → Compartir → ScamOwl."
            )}</p>`
      }
    </div>

    <div class="pp-card">
      <div class="pp-head"><span class="pp-ic" aria-hidden="true">🔗</span><b>${tr("Check anything", "Revisar cualquier cosa")}</b></div>
      <p>${tr(
        "In any app, tap Share → ScamOwl to check a message, email or link. For a voicemail, copy its text and paste it in “Check something”.",
        "En cualquier app, toque Compartir → ScamOwl para revisar un mensaje, correo o enlace. Para un buzón de voz, copie su texto y péguelo en “Revisar algo”."
      )}</p>
    </div>

    <div class="pp-card pp-note">
      <div class="pp-head"><span class="pp-ic" aria-hidden="true">🔒</span><b>${tr("What ScamOwl can see", "Lo que ScamOwl puede ver")}</b></div>
      <p>${
        ios
          ? tr(
              "For your privacy, iPhone never tells apps who called you, never lets them hear voicemails, and doesn't let the text filter keep a list. So ScamOwl can't show a history here. Warned calls stay in your Recents, and moved texts stay in Junk.",
              "Por su privacidad, el iPhone nunca les dice a las apps quién lo llamó, no les deja oír los mensajes de voz y no deja que el filtro guarde una lista. Por eso ScamOwl no puede mostrar un historial aquí. Las llamadas avisadas quedan en Recientes y los mensajes movidos en Basura."
            )
          : tr(
              "ScamOwl only sees the phone number of calls from people not in your contacts. It never hears calls or voicemails.",
              "ScamOwl solo ve el número de las llamadas de personas que no están en sus contactos. Nunca escucha llamadas ni mensajes de voz."
            )
      }</p>
    </div>

    <button class="gate-btn" type="button" id="pp-close">${tr("Done", "Listo")}</button>
  </section></div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  const redo = async () => {
    await refreshPhoneProtect();
    m.remove();
    showPhoneProtect();
  };
  m.querySelector("#pp-close").onclick = close;
  m.querySelector("#pp-back").onclick = close;
  m.addEventListener("keydown", e => e.key === "Escape" && close());
  const calls = m.querySelector("#pp-calls");
  if (calls)
    calls.onclick = async () => {
      try {
        await p.enableCalls();
      } catch (e) {
        toast(e.message || tr("That didn't work.", "No funcionó."));
      }
      redo();
    };
  m.querySelectorAll('input[name="pp-mode"]').forEach(
    r =>
      (r.onchange = async () => {
        const block = r.value === "block";
        try {
          await p.setBlock({ block });
          if (protectState) protectState.block = block;
          toast(
            block
              ? tr("Scam calls will be blocked.", "Las llamadas de estafa se bloquearán.")
              : tr("You'll be warned about scam calls.", "Se le avisará de las llamadas de estafa.")
          );
        } catch (e) {
          toast(e.message || tr("That didn't work.", "No funcionó."));
        }
      })
  );
  const copyText = m.querySelector("#pp-copytext");
  if (copyText)
    copyText.onclick = async () => {
      try {
        await navigator.clipboard.writeText(PP_TEXT_SAMPLE);
        toast(
          tr(
            "Copied. Send it to the person who will text you.",
            "Copiado. Envíelo a la persona que le escribirá."
          )
        );
      } catch (e) {
        toast(
          tr(
            "Press and hold the text above to copy it.",
            "Mantenga presionado el texto de arriba para copiarlo."
          )
        );
      }
    };
  const testBtn = m.querySelector("#pp-test");
  if (testBtn)
    testBtn.onclick = async () => {
      let d = (m.querySelector("#pp-testnum").value || "").replace(/\D/g, "");
      if (d.length === 10) d = "1" + d; // a US number without the 1
      if (d.length < 11)
        return toast(
          tr("Type the whole number with the area code.", "Escriba el número completo con el código de área.")
        );
      if (typeof p.testCall !== "function")
        return toast(
          tr("Update the ScamOwl app first (run it again from Xcode).", "Primero actualice la app ScamOwl.")
        );
      try {
        await p.testCall({ number: d, minutes: 10 });
        toast(
          tr(
            "Test on for 10 minutes. Ask them to call you now.",
            "Prueba activa por 10 minutos. Pídale que le llame ahora."
          )
        );
      } catch (e) {
        const old = e.code === "UNIMPLEMENTED" || /not implemented/i.test(e.message || "");
        toast(
          old
            ? tr(
                "Update the ScamOwl app first (run it again from Xcode).",
                "Primero actualice la app ScamOwl."
              )
            : e.message || tr("That didn't work.", "No funcionó.")
        );
      }
    };
  m.querySelector("#pp-refresh").onclick = async () => {
    try {
      const r = await p.refreshList();
      toast(tr("Updated: ", "Actualizado: ") + r.listCount + tr(" scam numbers.", " números de estafa."));
      redo();
    } catch (e) {
      toast(e.message || tr("That didn't work.", "No funcionó."));
    }
  };
}

if (inApp()) {
  setTimeout(refreshPhoneProtect, 1500);
  addEventListener("visibilitychange", () => !document.hidden && refreshPhoneProtect());
}
