# Adds/updates ?v=<version> on local scripts and stylesheets so browsers load fresh code after each update.
import re, sys, time
v = time.strftime("%Y%m%d%H%M")
for f in ["index.html", "owner.html", "shield-live.html", "privacy.html", "terms.html", "ms-link.html", "whats-new.html"]:
    try: s = open(f).read()
    except FileNotFoundError: continue
    n = re.sub(r'((?:src|href)="(?:js|css)/[^"?]+\.(?:js|css))(?:\?v=\d+)?"', r'\1?v=' + v + '"', s)
    if n != s: open(f, "w").write(n); print("bumped", f)
