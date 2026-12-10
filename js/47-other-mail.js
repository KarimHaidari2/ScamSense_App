/*
 * ScamOwl · iCloud, Yahoo, AOL and other email
 * These don't have a "Sign in with…" button for apps. Instead the person makes an app-specific password
 * on their email company's website (it can only read mail, and they can remove it there any time) and
 * pastes it here once. It goes to ScamOwl's front door, which tries it and locks it: the ScamOwl server
 * only ever stores the locked copy, and nothing on this device keeps it (door/mail.js).
 * After that it works like Gmail: every scan checks it, and the server checks it every hour.
 * The mailbox is kept with the extra mailboxes as { kind: "imap", email, prov }.
 */
"use strict";

/* What the person sees for each email company. The front door decides the real server. */
const OTHER_MAIL = [
  {
    re: /@(icloud|me|mac)\.com$/i,
    name: "iCloud Mail",
    link: "https://account.apple.com",
    linkName: () => tr("Open Apple's website", "Abrir el sitio de Apple"),
    steps: () => [
      tr(
        "Tap the button below. Sign in with your Apple Account.",
        "Toque el botón de abajo. Inicie sesión con su cuenta de Apple."
      ),
      tr(
        "Choose <b>Sign-In and Security</b>, then <b>App-Specific Passwords</b>.",
        "Elija <b>Inicio de sesión y seguridad</b> y luego <b>Contraseñas específicas de apps</b>."
      ),
      tr(
        "Tap <b>+</b> (or <b>Generate</b>), type <b>ScamOwl</b> as the name, and tap <b>Create</b>.",
        "Toque <b>+</b> (o <b>Generar</b>), escriba <b>ScamOwl</b> como nombre y toque <b>Crear</b>."
      ),
      tr(
        "Copy the password Apple shows (it looks like <b>abcd-efgh-ijkl-mnop</b>), come back here and paste it below.",
        "Copie la contraseña que muestra Apple (se ve así: <b>abcd-efgh-ijkl-mnop</b>), vuelva aquí y péguela abajo."
      )
    ]
  },
  {
    re: /@(yahoo|ymail|rocketmail)\.[a-z.]+$/i,
    name: "Yahoo Mail",
    link: "https://login.yahoo.com/myaccount/security/",
    linkName: () => tr("Open Yahoo's website", "Abrir el sitio de Yahoo"),
    steps: () => [
      tr("Tap the button below and sign in to Yahoo.", "Toque el botón de abajo e inicie sesión en Yahoo."),
      tr(
        "Find <b>App passwords</b> (or <b>Generate app password</b>) on the Account Security page.",
        "Busque <b>Contraseñas de apps</b> (o <b>Generar contraseña de app</b>) en la página de Seguridad."
      ),
      tr(
        "Type <b>ScamOwl</b> as the app name and tap <b>Generate</b>.",
        "Escriba <b>ScamOwl</b> como nombre y toque <b>Generar</b>."
      ),
      tr(
        "Copy the password Yahoo shows, come back here and paste it below.",
        "Copie la contraseña que muestra Yahoo, vuelva aquí y péguela abajo."
      )
    ]
  },
  {
    re: /@(aol|aim|love|games|wow|ygm)\.com$/i,
    name: "AOL Mail",
    link: "https://login.aol.com/account/security",
    linkName: () => tr("Open AOL's website", "Abrir el sitio de AOL"),
    steps: () => [
      tr("Tap the button below and sign in to AOL.", "Toque el botón de abajo e inicie sesión en AOL."),
      tr(
        "Tap <b>Generate app password</b> (at the bottom of Account Security).",
        "Toque <b>Generar contraseña de app</b> (al final de Seguridad de la cuenta)."
      ),
      tr(
        "Type <b>ScamOwl</b> as the app name and tap <b>Generate password</b>.",
        "Escriba <b>ScamOwl</b> como nombre y toque <b>Generar contraseña</b>."
      ),
      tr(
        "Copy the password AOL shows, come back here and paste it below.",
        "Copie la contraseña que muestra AOL, vuelva aquí y péguela abajo."
      )
    ]
  },
  {
    re: /@(att|sbcglobal|bellsouth|pacbell|swbell|flash|prodigy|ameritech|wans|nvbell|snet)\.net$/i,
    name: "AT&T Mail",
    link: "https://www.att.com/my/",
    linkName: () => tr("Open AT&T's website", "Abrir el sitio de AT&T"),
    steps: () => [
      tr("Tap the button below and sign in to AT&T.", "Toque el botón de abajo e inicie sesión en AT&T."),
      tr(
        "Go to <b>Profile</b>, then <b>Sign-in info</b>, then <b>Secure mail key</b>.",
        "Vaya a <b>Perfil</b>, luego <b>Información de inicio de sesión</b> y <b>Clave de correo segura</b>."
      ),
      tr(
        "Add a key named <b>ScamOwl</b>, copy it, come back here and paste it below.",
        "Agregue una clave llamada <b>ScamOwl</b>, cópiela, vuelva aquí y péguela abajo."
      )
    ]
  },
  {
    re: /@comcast\.net$/i,
    name: "Xfinity (Comcast)",
    steps: () => [
      tr("Use your usual Xfinity email password.", "Use su contraseña habitual del correo de Xfinity."),
      tr(
        "If it doesn't work, open Xfinity email on a computer, go to Settings, then Security, and turn on <b>Third Party Access</b>.",
        "Si no funciona, abra el correo de Xfinity en una computadora, vaya a Configuración, luego Seguridad, y active <b>Acceso de terceros</b>."
      )
    ]
  }
];
const NOT_OTHER = [
  [/@(gmail|googlemail)\.com$/i, "gmail"],
  [/@(outlook|hotmail|live|msn)\.[a-z.]+$/i, "outlook"]
];
function otherMailInfo(email) {
  const e = String(email || "").toLowerCase();
  const p = OTHER_MAIL.find(x => x.re.test(e));
  if (p) return p;
  return {
    name: e.split("@")[1] || tr("your email", "su correo"),
    other: true,
    steps: () => [
      tr(
        "Many email companies need an <b>app password</b> for apps like ScamOwl. Look in your email account's security settings for <b>App passwords</b> and make one named <b>ScamOwl</b>.",
        "Muchas compañías de correo piden una <b>contraseña de app</b> para apps como ScamOwl. Busque <b>Contraseñas de apps</b> en la configuración de seguridad de su correo y cree una llamada <b>ScamOwl</b>."
      ),
      tr(
        "If yours doesn't have them, use your usual email password.",
        "Si la suya no las tiene, use su contraseña de correo habitual."
      )
    ]
  };
}
/* "iCloud Mail", "Yahoo Mail"... for a connected mailbox. */
function otherMailName(email) {
  const b = (typeof extraBoxes === "function" ? extraBoxes() : []).find(x => x.email === email);
  const l = typeof linkOf === "function" ? linkOf("imap", email) : null;
  return (b && b.prov) || (l && l.prov) || otherMailInfo(email).name;
}
const imapBoxes = () => (typeof extraBoxes === "function" ? extraBoxes() : []).filter(b => b.kind === "imap");

/* ----- Connecting ----- */
function showOtherMail(prefill) {
  if (document.getElementById("othermail")) return;
  const m = document.createElement("div");
  m.className = "onb onb-gate onb-about";
  m.id = "othermail";
  let email = String(prefill || "").toLowerCase();
  let needHost = false;
  const close = () => m.remove();
  const step1 = msg => {
    m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="om-h"><section class="gate-body">
      <h1 id="om-h">${tr("Connect your email", "Conecte su correo")}</h1>
      <p class="about-lead">${tr(
        "For iCloud (@icloud.com, @me.com, @mac.com), Yahoo, AOL, AT&T, Xfinity and most other email.",
        "Para iCloud (@icloud.com, @me.com, @mac.com), Yahoo, AOL, AT&T, Xfinity y la mayoría de los correos."
      )}</p>
      ${msg ? `<p class="err" role="alert">${msg}</p>` : ""}
      <label class="gate-field">${tr("Your email address", "Su correo electrónico")}<input id="om-email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120" value="${esc(email)}" placeholder="name@icloud.com"></label>
      <button class="gate-btn primary-btn" type="button" id="om-next">${tr("Next", "Siguiente")}</button>
      <button class="gate-btn" type="button" id="om-cancel">${tr("Cancel", "Cancelar")}</button>
    </section></div>`;
    const inp = m.querySelector("#om-email");
    m.querySelector("#om-cancel").onclick = close;
    const next = () => {
      email = inp.value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email))
        return step1(tr("Please type your whole email address.", "Escriba su correo completo."));
      const not = NOT_OTHER.find(([re]) => re.test(email));
      if (not) return useInstead(not[1]);
      if (
        (typeof mainBoxEmail === "function" &&
          (mainBoxEmail("gmail") === email || mainBoxEmail("outlook") === email)) ||
        extraBoxes().some(b => b.email === email && !(b.kind === "imap" && b.broken))
      )
        return step1(esc(tr(`${email} is already connected.`, `${email} ya está conectado.`)));
      step2();
    };
    m.querySelector("#om-next").onclick = next;
    inp.onkeydown = e => e.key === "Enter" && next();
    setTimeout(() => inp.focus(), 50);
  };
  const useInstead = kind => {
    m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="om-h"><section class="gate-body">
      <h1 id="om-h">${kind === "gmail" ? tr("That's a Gmail", "Ese es un Gmail") : tr("That's an Outlook", "Ese es un Outlook")}</h1>
      <p class="about-lead">${
        kind === "gmail"
          ? tr(
              "Gmail has its own button. No password needed.",
              "Gmail tiene su propio botón. No necesita contraseña."
            )
          : tr(
              "Outlook and Hotmail have their own button. No password needed.",
              "Outlook y Hotmail tienen su propio botón. No necesita contraseña."
            )
      }</p>
      <button class="gate-btn primary-btn" type="button" id="om-use">${kind === "gmail" ? tr("Connect Gmail", "Conectar Gmail") : tr("Connect Outlook", "Conectar Outlook")}</button>
      <button class="gate-btn" type="button" id="om-back">${tr("Back", "Atrás")}</button>
    </section></div>`;
    m.querySelector("#om-back").onclick = () => step1();
    m.querySelector("#om-use").onclick = () => {
      close();
      const btn = document.getElementById(kind === "gmail" ? "gconn" : "oconn");
      if (btn) btn.click();
      else go("settings");
    };
  };
  const step2 = (msg, busy) => {
    const p = otherMailInfo(email);
    m.innerHTML = `<div class="gate-box about-box" role="dialog" aria-modal="true" aria-labelledby="om-h"><section class="gate-body">
      <h1 id="om-h">${esc(p.name)}</h1>
      <p class="about-lead">${tr(
        `${esc(p.name)} needs a special password just for ScamOwl. It can only read email, it isn't your real password, and you can remove it any time on ${esc(p.name)}'s website.`,
        `${esc(p.name)} pide una contraseña especial solo para ScamOwl. Solo puede leer el correo, no es su contraseña real, y puede quitarla cuando quiera en el sitio de ${esc(p.name)}.`
      )}</p>
      <ol class="gh-steps">${p
        .steps()
        .map(s => `<li>${s}</li>`)
        .join("")}</ol>
      ${p.link ? `<a class="gate-btn" href="${esc(p.link)}" target="_blank" rel="noopener" id="om-site">${esc(p.linkName())} ↗</a>` : ""}
      ${msg ? `<p class="err" role="alert">${msg}</p>` : ""}
      <label class="gate-field">${tr("Paste the password here", "Pegue la contraseña aquí")}<span class="pwwrap"><input id="om-pw" type="password" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="abcd-efgh-ijkl-mnop"><button type="button" class="pwshow" id="om-show" aria-pressed="false">${tr("Show", "Mostrar")}</button></span></label>
      ${
        needHost || p.other
          ? `<label class="gate-field">${tr("Mail server (only if your email company gave you one)", "Servidor de correo (solo si su compañía le dio uno)")}<input id="om-host" type="text" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="imap.${esc(email.split("@")[1] || "example.com")}"></label>`
          : ""
      }
      <button class="gate-btn primary-btn" type="button" id="om-go" ${busy ? "disabled" : ""}>${busy ? tr("Connecting…", "Conectando…") : tr("Connect", "Conectar")}</button>
      <button class="gate-btn" type="button" id="om-back">${tr("Back", "Atrás")}</button>
      <p class="small muted" style="margin:10px 0 0">${tr(
        "The password is locked as soon as it leaves this phone. ScamOwl never keeps your emails.",
        "La contraseña se bloquea en cuanto sale de este teléfono. ScamOwl nunca guarda sus correos."
      )}</p>
    </section></div>`;
    m.querySelector("#om-back").onclick = () => step1();
    const show = m.querySelector("#om-show");
    show.onclick = () => {
      const pw = m.querySelector("#om-pw");
      const on = pw.type === "password";
      pw.type = on ? "text" : "password";
      show.setAttribute("aria-pressed", String(on));
      show.textContent = on ? tr("Hide", "Ocultar") : tr("Show", "Mostrar");
    };
    const go2 = async () => {
      const pw = m.querySelector("#om-pw").value;
      const hostEl = m.querySelector("#om-host");
      const host = hostEl ? hostEl.value.trim().toLowerCase() : "";
      if (!pw.trim()) return step2(tr("Please paste the password first.", "Primero pegue la contraseña."));
      step2("", true);
      try {
        const got = await connectOtherMail(email, pw, host);
        close();
        toast(
          tr(
            `${got} is connected. ScamOwl checks it now and every hour.`,
            `${got} está conectado. ScamOwl lo revisa ahora y cada hora.`
          )
        );
        go("today");
        scanEmail();
      } catch (e) {
        if (e.needHost) needHost = true;
        step2(esc(e.message));
      }
    };
    m.querySelector("#om-go").onclick = go2;
    m.querySelector("#om-pw").onkeydown = e => e.key === "Enter" && go2();
  };
  document.body.appendChild(m);
  if (email) step2();
  else step1();
}
async function connectOtherMail(email, pw, host) {
  if (!serverOn())
    throw new Error(
      tr(
        "This needs the ScamOwl server. Please try again later.",
        "Esto necesita el servidor de ScamOwl. Intente más tarde."
      )
    );
  // A brand-new person: make their ScamOwl record first, so the server knows whose email this is.
  if (!S.get("acct", null) && typeof registerUser === "function")
    try {
      await registerUser();
    } catch (e) {}
  if (!S.get("acct", null))
    throw new Error(tr("Please sign in to ScamOwl first.", "Primero inicie sesión en ScamOwl."));
  if (!imapBoxes().some(b => b.email === email) && extraBoxes().length >= MAX_EXTRA_BOXES)
    throw new Error(
      tr(
        `You can add up to ${MAX_EXTRA_BOXES} more mailboxes.`,
        `Puede agregar hasta ${MAX_EXTRA_BOXES} buzones más.`
      )
    );
  // The password only goes out once the front door can lock it (door/mail.js).
  let ready = false;
  try {
    ready = !!(await (await fetch("https://scamsense-514006.appspot.com/", { cache: "no-store" })).json())
      .mail;
  } catch (e) {}
  if (!ready)
    throw new Error(
      tr(
        "Connecting this kind of email isn't ready yet. Please try again later today.",
        "Conectar este tipo de correo aún no está listo. Intente más tarde hoy."
      )
    );
  let j;
  try {
    j = await serverPost({ mode: "link", action: "imap_add", email, pw, host });
  } catch (e) {
    throw new Error(
      tr(
        "Couldn't reach ScamOwl. Check your internet and try again.",
        "No se pudo conectar con ScamOwl. Revise su internet e intente de nuevo."
      )
    );
  }
  if (!j || !j.ok) {
    const err = new Error(
      (j && j.error) || tr("That didn't connect. Please try again.", "No se conectó. Intente de nuevo.")
    );
    err.needHost = !!(j && j.needHost);
    throw err;
  }
  if (typeof rememberLink === "function") rememberLink(j.link);
  const e = j.email || email;
  saveExtraBoxes(
    extraBoxes()
      .filter(b => b.email !== e)
      .concat({
        kind: "imap",
        email: e,
        prov: (j.link && j.link.prov) || otherMailInfo(e).name,
        at: Date.now()
      })
  );
  const w = (S.get("xwaiting", []) || []).filter(x => x !== e);
  S.set("xwaiting", w);
  if (typeof serverEvent === "function") serverEvent({ t: "account", o: "imap_on" });
  setStatus();
  return e;
}
/* A new device: the server already has the locked password, so no typing is needed. */
async function addOtherMailHere(email) {
  const links = typeof refreshLinks === "function" ? await refreshLinks() : [];
  const l = links.find(x => x.k === "imap" && x.e === email);
  if (!l || l.broken) return showOtherMail(email);
  if (!extraBoxes().some(b => b.email === email))
    saveExtraBoxes(
      extraBoxes().concat({ kind: "imap", email, prov: l.prov || otherMailInfo(email).name, at: Date.now() })
    );
  return email;
}

/* ----- Reading (called from collectExtraBoxes) ----- */
async function collectImap(email) {
  const c = cfg();
  renderToday({ progress: { label: tr(`Checking ${email}…`, `Revisando ${email}…`), pct: 12 } });
  const seen = cachedResults("imap", email);
  const j = await serverPost({
    mode: "link",
    action: "fetch",
    kind: "imap",
    email,
    days: scanDays(),
    max: Math.min(200, c.max || 100),
    have: Object.keys(seen).slice(-400)
  });
  if (!j || !j.ok) {
    if (j && j.broken) {
      const list = extraBoxes();
      const b = list.find(x => x.email === email);
      if (b) {
        b.broken = true;
        saveExtraBoxes(list);
      }
      if (typeof refreshLinks === "function") refreshLinks();
    }
    throw new Error((j && j.error) || "couldn't read");
  }
  const list = extraBoxes();
  const b = list.find(x => x.email === email);
  if (b && b.broken) {
    delete b.broken;
    saveExtraBoxes(list);
  }
  // Ones read before keep their answer (the door skipped them); only emails from the scan window stay.
  const from = Date.now() - scanDays() * 864e5;
  const kept = Object.values(seen)
    .filter(it => (it.date || 0) >= from)
    .map(it => Object.assign({}, it, { _cached: true }));
  return kept.concat((j.items || []).map(it => Object.assign(it, { source: "imap" })));
}

/* ----- Acting on one email (31-email-actions.js and 40-auto-protect.js call these) ----- */
async function imapAction(it, action, extra) {
  const j = await serverPost(
    Object.assign(
      {
        mode: "link",
        action,
        kind: "imap",
        email: it.box,
        id: it.id,
        muid: Number(String(it.id || "").split(":")[1]) || 0,
        mid: it.mid || ""
      },
      extra || {}
    )
  );
  if (!j || !j.ok)
    throw new Error(
      (j && j.error) || tr("That didn't work. Please try again.", "No funcionó. Intente de nuevo.")
    );
  return j;
}

/* ----- Settings ----- */
function otherMailRowHTML() {
  const lead = `<span class="lead-ic l-purple">${ic("mail")}</span>`;
  const n = imapBoxes().length;
  return `<div class="grow">${lead}<span class="gl"><b>${tr("iCloud, Yahoo, AOL and others", "iCloud, Yahoo, AOL y otros")}</b><span>${
    n
      ? tr(`${n} connected · checked every hour`, `${n} conectado${n === 1 ? "" : "s"} · se revisa cada hora`)
      : tr(
          "@icloud.com, @me.com, @mac.com, @yahoo.com, @aol.com…",
          "@icloud.com, @me.com, @mac.com, @yahoo.com, @aol.com…"
        )
  }</span></span><button class="btn sm primary" id="iconn">${n ? tr("Add", "Agregar") : tr("Connect", "Conectar")}</button></div>`;
}
/* Removing one: the server forgets the locked password too. */
async function removeOtherMail(email) {
  const j = await serverPost({ mode: "link", action: "unlink", kind: "imap", email }).catch(() => null);
  if (j && j.cancelled) return false;
  if (j && j.error && !j.notLinked) {
    toast(j.error);
    return false;
  }
  return true;
}
