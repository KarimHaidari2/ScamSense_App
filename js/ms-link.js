/*
 * ScamSense · Outlook automatic protection, step 2
 * Microsoft sends people here with a one-time code. This page hands the code to the ScamSense
 * server (which swaps it for a lasting sign-in, see "18. Always-on protection"), leaves the short
 * answer for the app, and goes back to the app. Nothing here is shown for long.
 */
"use strict";
(function () {
  const get = k => {
    try {
      return JSON.parse(localStorage.getItem("ss_" + k));
    } catch (e) {
      return null;
    }
  };
  const DEFAULT_SERVER =
    "https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec";
  const q = new URLSearchParams(location.search);
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem("ss_mslink") || "null");
    localStorage.removeItem("ss_mslink");
  } catch (e) {}
  const back = (saved && saved.back) || location.href.replace(/ms-link\.html.*$/, "");
  const finish = result => {
    try {
      localStorage.setItem("ss_mslinked", JSON.stringify(result));
    } catch (e) {}
    location.replace(back + "#today");
  };
  if (q.has("error"))
    return finish({ error: q.get("error_description") || "Outlook sign-in was cancelled." });
  if (!saved || saved.state !== q.get("state") || !q.get("code"))
    return finish({ error: "That sign-in didn't match. Please try again." });
  const server = DEFAULT_SERVER; // the current ScamSense server (old saved addresses no longer work)
  fetch(server, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      mode: "link",
      action: "ms_code",
      uid: get("uid"),
      code: q.get("code"),
      verifier: saved.verifier,
      redirect: location.origin + location.pathname,
      spam: !!get("autoSpam")
    })
  })
    .then(r => r.json())
    .then(j => {
      if (!j || !j.ok)
        return finish({ error: (j && j.error) || "Couldn't connect Outlook. Please try again." });
      finish({
        email: j.email,
        access_token: j.access_token,
        exp: Date.now() + (j.expires_in || 3600) * 1000,
        link: j.link,
        extra: !!saved.extra
      });
    })
    .catch(() => finish({ error: "Couldn't reach ScamSense. Please try again." }));
})();
