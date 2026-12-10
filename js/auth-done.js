/*
 * ScamOwl · end of a sign-in in the iPhone app
 * Google can't sign in inside an app's web view, so the iPhone app opens Apple's secure sign-in window
 * (ScamOwlProtect.webAuth). Google sends that window here with a one-time code; this page hands the code
 * back to the app as scamowl://auth?… and Apple's window closes. Nothing is stored here.
 */
"use strict";
(function () {
  const q = location.search.slice(1);
  if (q) location.replace("scamowl://auth?" + q);
  // Opened some other way (not from the app): nothing to do.
  setTimeout(() => {
    document.getElementById("h").textContent = "You can close this page";
    document.getElementById("p").textContent = "Go back to the ScamOwl app to finish.";
  }, 2500);
})();
