/*
 * ScamSense · Shield (the app side)
 * The server's Shield watches for anyone trying to break in (see mahi-server, section 20).
 * Here in the app:
 *  - Safety code: a risky change (a new account email, turning off automatic protection, making a
 *    password) from a device that signed in recently needs a code from the account's own email.
 *    serverPost() calls shieldStepUpAsk() whenever the server asks for one, then tries again with it.
 *  - Settings → Sign-in and security → "Recent activity": sign-ins, changes, and anything Shield stopped.
 */
"use strict";

/* Asks for the code the server just emailed. Resolves with the code, or null if they cancel. */
function shieldStepUpAsk(j) {
  return new Promise(resolve => {
    const old = document.getElementById("stepup");
    if (old) old.remove();
    const m = document.createElement("div");
    m.id = "stepup";
    m.className = "onb onb-gate onb-about stepup";
    m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="su-h"><section class="gate-body">
      <div class="su-badge">${ic("shield")}</div>
      <h1 id="su-h">${tr("One quick safety check", "Una revisión rápida de seguridad")}</h1>
      <p>${tr(
        "This device signed in recently, so before this change we emailed a 6-digit code to ",
        "Este dispositivo inició sesión hace poco, así que antes de este cambio enviamos un código de 6 dígitos a "
      )}<b>${esc(j.sentTo || tr("your email", "su correo"))}</b>.</p>
      <p class="small muted">${tr(
        "This stops someone who got into your account from taking it over. ScamSense will never call or text you for this code.",
        "Esto evita que alguien que entró a su cuenta se apodere de ella. ScamSense nunca le llamará ni le enviará mensajes para pedir este código."
      )}</p>
      <form id="su-form" novalidate>
        <label>${tr("6-digit code", "Código de 6 dígitos")}<input id="su-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
        <p class="about-err" id="su-err" role="alert">${j.stepCodeTried ? esc(j.error || "") : ""}</p>
        <button class="gate-btn primary-btn" type="submit">${tr("Confirm", "Confirmar")}</button>
        <button class="gate-demo" type="button" id="su-cancel">${tr("Cancel", "Cancelar")}</button>
      </form></section></div>`;
    document.body.appendChild(m);
    const input = m.querySelector("#su-c");
    setTimeout(() => input.focus(), 30);
    m.querySelector("#su-cancel").onclick = () => {
      m.remove();
      resolve(null);
    };
    m.querySelector("#su-form").onsubmit = e => {
      e.preventDefault();
      const code = input.value.replace(/\D/g, "");
      if (code.length !== 6) {
        m.querySelector("#su-err").textContent = tr("Please type all 6 numbers.", "Escriba los 6 números.");
        return;
      }
      m.remove();
      resolve(code);
    };
  });
}

/* Settings → Sign-in and security: the row, and the list it opens. */
function shieldActivityRowHTML() {
  return `<button class="grow linkrow" id="sec-activity"><span class="lead-ic l-green">${ic("shield")}</span><span class="gl"><b>${tr(
    "Recent activity",
    "Actividad reciente"
  )}</b><span>${tr(
    "Sign-ins, changes, and anyone ScamSense Shield stopped",
    "Inicios de sesión, cambios y quien ScamSense Shield detuvo"
  )}</span></span>${ic("chev", "chev")}</button>`;
}
function shieldWhen(t) {
  const d = new Date(t);
  if (isNaN(d)) return "";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
async function showShieldActivity() {
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="sa-h"><section class="gate-body">
    <h1 id="sa-h">${tr("Recent activity", "Actividad reciente")}</h1>
    <p class="small muted">${tr(
      "ScamSense Shield watches your account day and night. If someone tries to get in, we stop them and email you.",
      "ScamSense Shield vigila su cuenta día y noche. Si alguien intenta entrar, lo detenemos y le enviamos un correo."
    )}</p>
    <div id="sa-list" class="sa-list"><p class="muted">${tr("Loading…", "Cargando…")}</p></div>
    <button class="gate-btn primary-btn" type="button" id="sa-close">${tr("Done", "Listo")}</button>
  </section></div>`;
  document.body.appendChild(m);
  m.querySelector("#sa-close").onclick = () => m.remove();
  const list = m.querySelector("#sa-list");
  try {
    const j = await authCall({ action: "security" });
    const items = j.items || [];
    if (!items.length) {
      list.innerHTML = `<p class="muted">${tr("Nothing to show yet.", "Nada que mostrar todavía.")}</p>`;
      return;
    }
    list.innerHTML = items
      .map(it => {
        const stopped = it.level === "high" || it.level === "medium";
        return `<div class="sa-item${stopped ? " sa-stop" : ""}">
          <span class="lead-ic ${stopped ? "l-red" : "l-green"}">${ic(stopped ? "shield" : "user")}</span>
          <span class="gl"><b>${esc(it.what || "")}</b><span>${esc(shieldWhen(it.t))}${
            it.did ? " · " + esc(it.did) : ""
          }</span></span></div>`;
      })
      .join("");
    list.insertAdjacentHTML(
      "beforeend",
      `<p class="small muted sa-foot">${tr(
        "Something here wasn't you? One tap signs out every other phone and computer.",
        "¿Algo aquí no fue usted? Un toque cierra la sesión en todos los otros teléfonos y computadoras."
      )}</p><button class="gate-btn danger-btn" type="button" id="sa-notme">${tr(
        "Something here wasn't me",
        "Algo aquí no fui yo"
      )}</button>`
    );
    m.querySelector("#sa-notme").onclick = async e => {
      e.target.disabled = true;
      try {
        const r = await authCall({ action: "lock_others" });
        if (r.expires) S.set("session", Object.assign(S.get("session", {}) || {}, { exp: r.expires }));
        m.remove();
        toast(
          tr(
            "Every other device was signed out. Now choose a new password.",
            "Se cerró la sesión en los otros dispositivos. Ahora elija una contraseña nueva."
          )
        );
        if (typeof changePassword === "function") changePassword();
      } catch (x) {
        e.target.disabled = false;
        toast(x.message || tr("That didn't work. Try again.", "No funcionó. Intente de nuevo."));
      }
    };
  } catch (e) {
    list.innerHTML = `<p class="muted">${esc(
      e.message ||
        tr("Couldn't load right now. Try again later.", "No se pudo cargar ahora. Intente más tarde.")
    )}</p>`;
  }
}

/* "This wasn't me: lock my account" from a Shield email opens the app with ?notme=... */
async function shieldNotMeFromLink() {
  const q = new URLSearchParams(location.search);
  const token = q.get("notme");
  if (!token) return;
  history.replaceState(null, "", location.pathname + location.hash);
  let j = null;
  try {
    j = await serverPost({ mode: "auth", action: "not_me", token });
  } catch (e) {
    j = {
      error: tr(
        "Couldn't reach ScamSense. Check your internet and tap the button in the email again.",
        "No se pudo conectar con ScamSense. Revise su internet y toque otra vez el botón del correo."
      )
    };
  }
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about stepup";
  m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="nm-h"><section class="gate-body">
    <div class="su-badge">${ic("shield")}</div>
    <h1 id="nm-h">${j && j.ok ? tr("Your account is locked down", "Su cuenta está protegida") : tr("That didn't work", "Eso no funcionó")}</h1>
    ${
      j && j.ok
        ? `<p>${tr(
            "Done. Everyone was signed out of your ScamSense account, including whoever it was, and the old password no longer works.",
            "Listo. Se cerró la sesión de todos en su cuenta de ScamSense, incluida la persona que no era usted, y la contraseña anterior ya no funciona."
          )}</p><p>${tr(
            "To get back in, tap “I already have an account”, then “Forgot password”. We'll email a code to ",
            "Para volver a entrar, toque “Ya tengo una cuenta” y luego “Olvidé mi contraseña”. Enviaremos un código a "
          )}<b>${esc(j.email || tr("your email", "su correo"))}</b>.</p><p class="small muted">${tr(
            "Your trusted people were told too. ScamSense will never call you or ask for a code.",
            "También se avisó a sus personas de confianza. ScamSense nunca le llamará ni le pedirá un código."
          )}</p>`
        : `<p>${esc((j && j.error) || "")}</p>`
    }
    <button class="gate-btn primary-btn" type="button" id="nm-ok">${tr("OK", "Entendido")}</button>
  </section></div>`;
  document.body.appendChild(m);
  m.querySelector("#nm-ok").onclick = () => {
    m.remove();
    if (j && j.ok && S.get("acct", null) && typeof signOutLocal === "function") signOutLocal("all");
  };
}
setTimeout(shieldNotMeFromLink, 600);
