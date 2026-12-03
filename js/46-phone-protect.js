/*
 * ScamOwl · Phone protection (only inside the ScamOwl phone app)
 * The installed app adds protection a website can't: scam-call labels or blocking, the iPhone text
 * filter, and "Share → ScamOwl". This file shows a Home card and a screen to turn them on.
 * It talks to the phone through the ScamOwlProtect plugin (mobile/android and mobile/ios).
 */
"use strict";

const inApp = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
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
  return `<button class="scamwx ${on ? "wx-clear" : "wx-watch"}" id="phoneprot">
    <span class="wx-ic" aria-hidden="true">${on ? "📱" : "📵"}</span>
    <span class="wx-tx"><small>${esc(tr("Phone protection", "Protección del teléfono"))}</small><b>${esc(
      on
        ? tr("Scam calls are being watched", "Se vigilan las llamadas de estafa")
        : tr("Turn on scam-call protection", "Active la protección contra llamadas de estafa")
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
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="pp-h"><section class="gate-body">
    <h1 id="pp-h">${tr("Phone protection", "Protección del teléfono")}</h1>
    <h2>📞 ${tr("Scam calls", "Llamadas de estafa")}: ${st.calls ? `<span class="ok">${tr("On", "Activada")}</span>` : tr("Off", "Desactivada")}</h2>
    <p>${
      ios
        ? tr(
            "Calls from numbers on ScamOwl's scam list show “Scam Likely - ScamOwl”, or are blocked.",
            "Las llamadas de números en la lista de ScamOwl muestran “Scam Likely - ScamOwl”, o se bloquean."
          )
        : tr(
            "ScamOwl checks calls from numbers not in your contacts before they ring. Scam calls are silenced, and you get a note saying why.",
            "ScamOwl revisa las llamadas de números que no están en sus contactos antes de que suenen. Las de estafa se silencian y le avisa por qué."
          )
    }</p>
    ${
      st.calls
        ? ""
        : `<button class="gate-btn primary-btn" type="button" id="pp-calls">${
            ios ? tr("Open Settings to turn it on", "Abrir Ajustes para activarla") : tr("Turn on", "Activar")
          }</button>${
            ios
              ? `<p class="small muted">${tr(
                  "In Settings: Apps → Phone → Call Blocking & Identification → turn on ScamOwl.",
                  "En Ajustes: Apps → Teléfono → Bloqueo e identificación de llamadas → active ScamOwl."
                )}</p>`
              : ""
          }`
    }
    <label class="pp-row"><input type="checkbox" id="pp-block"${st.block ? " checked" : ""}> ${tr(
      "Block scam calls completely (instead of only warning)",
      "Bloquear por completo las llamadas de estafa (en vez de solo avisar)"
    )}</label>
    <p class="small muted">${tr("Scam numbers on this phone", "Números de estafa en este teléfono")}: ${+st.listCount || 0} · <button class="linklike" type="button" id="pp-refresh">${tr("Update now", "Actualizar ahora")}</button></p>
    <h2>💬 ${tr("Scam texts", "Mensajes de estafa")}</h2>
    <p>${
      ios
        ? tr(
            "Turn on the text filter: Settings → Apps → Messages → Unknown & Spam → ScamOwl. Scam texts from unknown senders then go to the Junk folder. ScamOwl checks them on your phone; your texts are never sent anywhere.",
            "Active el filtro: Ajustes → Apps → Mensajes → Desconocidos y spam → ScamOwl. Los mensajes de estafa de desconocidos irán a la carpeta de basura. ScamOwl los revisa en su teléfono; sus mensajes nunca se envían a ningún lado."
          )
        : tr(
            "Android lets only the main texting app read texts. To check one: press and hold the message → Share → ScamOwl.",
            "Android solo deja leer mensajes a la app principal de mensajes. Para revisar uno: mantenga presionado el mensaje → Compartir → ScamOwl."
          )
    }</p>
    <h2>🔗 ${tr("Anything else", "Cualquier otra cosa")}</h2>
    <p>${tr(
      "In any app, tap Share → ScamOwl to check a message, email or link.",
      "En cualquier app, toque Compartir → ScamOwl para revisar un mensaje, correo o enlace."
    )}</p>
    <button class="gate-btn" type="button" id="pp-close">${tr("Done", "Listo")}</button>
  </section></div>`;
  document.body.appendChild(m);
  const redo = async () => {
    await refreshPhoneProtect();
    m.remove();
    showPhoneProtect();
  };
  m.querySelector("#pp-close").onclick = () => m.remove();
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
  m.querySelector("#pp-block").onchange = async e => {
    await p.setBlock({ block: e.target.checked });
    toast(
      e.target.checked
        ? tr("Scam calls will be blocked.", "Las llamadas de estafa se bloquearán.")
        : tr("Scam calls will be labeled, not blocked.", "Las llamadas de estafa se marcarán, sin bloquear.")
    );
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
