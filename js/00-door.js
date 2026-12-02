/*
 * ScamSense · Shield front door
 * Requests to the Mahi Server go through ScamSense's own front door on Google App Engine first
 * (see door/server.js). The door adds where the visitor is (signed, so it can't be faked) and stops
 * blocked connections and floods before they reach the server.
 * If the door can't be reached, the app talks to the Mahi Server directly, so ScamSense always works.
 */
"use strict";
(function () {
  const DOOR = "https://scamsense-514006.appspot.com/";
  const SERVER_ID = "AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg"; // the server the door forwards to
  const KEY = "ss_doordown";
  const original = window.fetch.bind(window);
  let downUntil = 0;
  try {
    downUntil = +sessionStorage.getItem(KEY) || 0;
  } catch (e) {}
  const markDown = () => {
    downUntil = Date.now() + 10 * 60000; // try the door again in 10 minutes
    try {
      sessionStorage.setItem(KEY, String(downUntil));
    } catch (e) {}
  };
  window.fetch = async function (url, opts) {
    const u = typeof url === "string" ? url : (url && url.url) || "";
    const viaDoor =
      u.indexOf(SERVER_ID) > 0 &&
      opts &&
      String(opts.method || "GET").toUpperCase() === "POST" &&
      typeof opts.body === "string" &&
      Date.now() > downUntil;
    if (!viaDoor) return original(url, opts);
    let r;
    try {
      r = await original(DOOR, opts);
    } catch (e) {
      // One quick retry first: a short network hiccup shouldn't send anyone around the door.
      try {
        await new Promise(ok => setTimeout(ok, 900));
        r = await original(DOOR, opts);
      } catch (e2) {
        markDown(); // the door really isn't reachable: go straight to the server
        return original(url, opts);
      }
    }
    // Not set up (404/503) or switched off: go straight to the server. Shield's answers (403, 429) stay.
    if (r.status === 404 || r.status === 503 || r.status === 500) {
      markDown();
      return original(url, opts);
    }
    return r;
  };
})();
