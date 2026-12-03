/*
 * ScamSense · Shield front door
 * Every request to the Mahi Server goes through ScamSense's own front door on Google App Engine
 * (see door/server.js). The door adds where the visitor is (signed, so it can't be faked), stops
 * blocked connections and floods, and is the only way in: the server's real address is private
 * and known only to the door. If the door has a hiccup, the app quietly tries again.
 */
"use strict";
(function () {
  const DOOR = "https://scamsense-514006.appspot.com/";
  const SERVER_ID = "AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg"; // requests for the server
  const original = window.fetch.bind(window);
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  window.fetch = async function (url, opts) {
    const u = typeof url === "string" ? url : (url && url.url) || "";
    const viaDoor =
      u.indexOf(SERVER_ID) > 0 &&
      opts &&
      String(opts.method || "GET").toUpperCase() === "POST" &&
      typeof opts.body === "string";
    if (!viaDoor) return original(url, opts);
    // Up to 3 tries: a short network hiccup or a door that's just waking up shouldn't stop anyone.
    let last = null;
    for (const pause of [0, 900, 2500]) {
      if (pause) await wait(pause);
      try {
        const r = await original(DOOR, opts);
        // 500/503: the door is starting up or briefly busy. Shield's own answers (403, 429) count as answers.
        if (r.status === 500 || r.status === 503) {
          last = r;
          continue;
        }
        return r;
      } catch (e) {
        last = e;
      }
    }
    if (last instanceof Error) throw last;
    return last;
  };
})();
