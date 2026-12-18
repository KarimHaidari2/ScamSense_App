# Builds whats-new.json automatically from git history.
#
# How it works: when a commit ships something a person should see, it carries a one-line trailer:
#
#   Whatsnew: <kind>|<icon>|<EN title>::<EN text>||<ES title>::<ES text>
#
#   kind : new | better | fixed
#   icon : a short word (shield, mail, phone, bell, lock, check, globe...)
#
# Example trailer line inside a commit message:
#   Whatsnew: better|mail|Disconnect now sticks::Turning off an email stays off, even after you reopen the app.||Desconectar ahora se queda::Apagar un correo permanece apagado, aun si reabre la app.
#
# This script reads every such trailer from git, merges them with the entries already in
# whats-new.json (so nothing hand-written is ever lost), sorts newest first, and writes the file.
# Run it before a release, or let build/deploy run it. Entries are de-duplicated by date + English title.

import json, subprocess, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "whats-new.json")

def load():
    with open(PATH) as f:
        return json.load(f)

def git_items():
    # date<TAB>full-body, one commit per record separated by \x00
    fmt = "%ad%x09%B%x00"
    out = subprocess.run(
        ["git", "log", "--no-merges", "--date=short", "--pretty=format:" + fmt],
        cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout
    items = []
    for rec in out.split("\x00"):
        rec = rec.strip()
        if not rec or "\t" not in rec:
            continue
        date, body = rec.split("\t", 1)
        date = date.strip()
        for line in body.splitlines():
            line = line.strip()
            if not line.lower().startswith("whatsnew:"):
                continue
            payload = line.split(":", 1)[1].strip()
            try:
                kind, icon, rest = payload.split("|", 2)
                en, es = rest.split("||", 1)
                en_title, en_text = en.split("::", 1)
                es_title, es_text = es.split("::", 1)
            except ValueError:
                print("Skipping a malformed Whatsnew line:", line, file=sys.stderr)
                continue
            items.append({
                "date": date,
                "kind": kind.strip(),
                "icon": icon.strip(),
                "en": {"title": en_title.strip(), "text": en_text.strip()},
                "es": {"title": es_title.strip(), "text": es_text.strip()},
            })
    return items

def key(it):
    return it["date"] + "|" + it["en"]["title"].strip().lower()

def main():
    data = load()
    seen = {}
    merged = []
    # Existing hand-written entries win (keep their exact wording); then add any new ones from git.
    for it in data.get("items", []) + git_items():
        k = key(it)
        if k in seen:
            continue
        seen[k] = True
        merged.append(it)
    merged.sort(key=lambda it: it["date"], reverse=True)
    data["items"] = merged
    with open(PATH, "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("whats-new.json: %d updates" % len(merged))

if __name__ == "__main__":
    main()
