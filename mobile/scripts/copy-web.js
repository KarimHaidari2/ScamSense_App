// The app shows the live ScamOwl site (https://scamowl.app), so it's always up to date.
// www/ only holds the page shown when there's no internet.
const fs = require("fs");
const path = require("path");
const www = path.join(__dirname, "..", "www");
fs.mkdirSync(www, { recursive: true });
for (const f of ["offline.html", "index.html"]) {
  if (!fs.existsSync(path.join(www, f))) throw new Error("missing www/" + f);
}
console.log("www/ ready");
