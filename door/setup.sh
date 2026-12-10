#!/bin/bash
# ScamOwl Shield · sets up (or updates) the front door on Google App Engine.
# Run in Google Cloud Shell:  bash <(curl -fsSL https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/door/setup.sh)
set -e
PROJECT=scamsense-514006
PUBLIC="https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec"
RAW=https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/door
echo "== ScamOwl Shield front door =="
mkdir -p ~/scamsense-door && cd ~/scamsense-door
curl -fsSL "$RAW/server.js" -o server.js
curl -fsSL "$RAW/package.json" -o package.json
curl -fsSL "$RAW/mail.js" -o mail.js
grep -q "mail.serverAsk" server.js && grep -q "serverAsk" mail.js || { echo "GitHub is still updating the newest door. Please wait 5 minutes and run this again."; exit 1; }
# The secret is made here once and stays in your Cloud Shell and App Engine. It's never on GitHub.
[ -s .secret ] || openssl rand -hex 24 > .secret
chmod 600 .secret
SECRET=$(cat .secret)
NEWSECRET=$([ -f .secret_shown ] && echo no || echo yes)

# The Mahi Server's private address: a second web app deployment that only the door knows.
# It stays in your Cloud Shell (.mahi) and App Engine, never on GitHub.
MAHI=$(cat .mahi 2>/dev/null || true)
if [ -z "$MAHI" ] || [ "$1" = "new" ]; then
  echo
  echo "Paste the NEW private server address (the Web app URL from Deploy > New deployment),"
  echo "then press Enter. Or just press Enter to keep using the old public address for now."
  read -r -p "> " ANSWER </dev/tty
  ANSWER=$(echo "$ANSWER" | tr -d '[:space:]')
  if [ -z "$ANSWER" ]; then
    MAHI=${MAHI:-$PUBLIC}
  elif [[ ! "$ANSWER" =~ ^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,}/exec$ ]]; then
    echo "That doesn't look like a web app address (it should start with https://script.google.com/macros/s/ and end with /exec). Nothing changed."
    exit 1
  elif [ "$ANSWER" = "$PUBLIC" ]; then
    echo "That's the old public address. Please make a NEW deployment and paste its address. Nothing changed."
    exit 1
  else
    echo "Checking that address..."
    if curl -fsSL "$ANSWER" | grep -q '"name":"Mahi"'; then echo "It answers. Good."
    else echo "That address didn't answer like the Mahi Server. Check the deployment (Who has access: Anyone). Nothing changed."; exit 1; fi
    MAHI=$ANSWER
  fi
  echo "$MAHI" > .mahi
  chmod 600 .mahi
fi
[ "$MAHI" = "$PUBLIC" ] && echo "Server address: the old public one (not hidden yet)." || echo "Server address: private (hidden). Only the door knows it."
gcloud config set project $PROJECT --quiet
gcloud services enable appengine.googleapis.com cloudbuild.googleapis.com --quiet
gcloud app describe >/dev/null 2>&1 || gcloud app create --region=us-central --quiet
# The newest Node.js that Google currently fully supports on App Engine (falls back to nodejs22).
RUNTIME=$(gcloud app runtimes list --environment=standard 2>/dev/null | awk '$1 ~ /^nodejs[0-9]+$/ && $2 == "GA" {print $1}' | sort -V | tail -1)
RUNTIME=${RUNTIME:-nodejs22}
echo "Using $RUNTIME"
cat > app.yaml <<YAML
runtime: $RUNTIME
instance_class: F1
automatic_scaling:
  min_instances: 0
  max_instances: 1
env_variables:
  MAHI_URL: "$MAHI"
  DOOR_SECRET: "$SECRET"
YAML
gcloud app deploy app.yaml --quiet
URL=$(gcloud app describe --format='value(defaultHostname)')
echo
echo "Checking the door..."
curl -fsS "https://$URL" && echo
curl -fsS "https://$PROJECT.appspot.com" >/dev/null && echo "Short address works too: https://$PROJECT.appspot.com"
echo
echo "=============================================================="
echo " Done. The front door is at: https://$URL"
if [ "$NEWSECRET" = "yes" ]; then
  echo
  echo " Last step: in the Mahi Server, Project Settings > Script Properties,"
  echo " add (or check) a property named DOOR_SECRET with this value:"
  echo
  echo "   $SECRET"
  echo
  echo " (Select it with your mouse. Cloud Shell copies it automatically.)"
  touch .secret_shown
else
  echo " DOOR_SECRET didn't change, so there's nothing to do in Script Properties."
fi
echo "=============================================================="
