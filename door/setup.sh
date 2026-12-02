#!/bin/bash
# ScamSense Shield · sets up (or updates) the front door on Google App Engine.
# Run in Google Cloud Shell:  bash <(curl -fsSL https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/door/setup.sh)
set -e
PROJECT=scamsense-514006
MAHI="https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec"
RAW=https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/door
echo "== ScamSense Shield front door =="
mkdir -p ~/scamsense-door && cd ~/scamsense-door
curl -fsSL "$RAW/server.js" -o server.js
curl -fsSL "$RAW/package.json" -o package.json
# The secret is made here once and stays in your Cloud Shell and App Engine. It's never on GitHub.
[ -s .secret ] || openssl rand -hex 24 > .secret
chmod 600 .secret
SECRET=$(cat .secret)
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
echo
echo " Last step: in the Mahi Server, Project Settings > Script Properties,"
echo " add a property named DOOR_SECRET with this value:"
echo
echo "   $SECRET"
echo
echo " (Select it with your mouse. Cloud Shell copies it automatically.)"
echo "=============================================================="
