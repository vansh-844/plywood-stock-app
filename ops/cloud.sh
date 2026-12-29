#!/usr/bin/env bash
# Puts the app on Google Cloud. Needs only gcloud and git. Every step can be run again safely.
#   PROJECT=my-project ACCOUNT=me@gmail.com ./ops/cloud.sh check|setup|secrets|release|admin|backup|owner|password|alerts
#   … ./ops/cloud.sh domain|addresses SHOP-NAME ADMIN-NAME      our own domain. Only `domain` also needs Node and a Cloudflare sign-in
# `secrets`, `admin`, `owner` and `password` ask for passwords: a person runs them in their own terminal window.
# Written for the old bash that Macs have (3.2). The order and the reasons are in docs/DEPLOY.md.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PROJECT:?Set PROJECT to the Google Cloud project ID}" "${ACCOUNT:?Set ACCOUNT to the Google account that owns the project}"
# Only for this script. The computer's own gcloud settings stay as they are
export CLOUDSDK_CORE_PROJECT="$PROJECT" CLOUDSDK_CORE_ACCOUNT="$ACCOUNT" CLOUDSDK_CORE_DISABLE_PROMPTS=1
REGION=asia-south1
REPO="$REGION-docker.pkg.dev/$PROJECT/shop"
BACKUPS="gs://$PROJECT-shop-backups"
SOURCE="gs://$PROJECT-shop-build"
account() { echo "$1@$PROJECT.iam.gserviceaccount.com"; }
say() { printf '\n== %s\n' "$*"; }
stop() { echo "$*" >&2; exit 1; }
quiet() { "$@" > /dev/null 2>&1; }
# Google takes up to a minute to notice a new account or right
retry() { local _; for _ in 1 2 3 4 5 6; do if "$@" > /dev/null; then return 0; fi; sleep 10; done; stop "Still failing: $*"; }

check() {
  command -v gcloud > /dev/null || stop "gcloud is not installed"
  grep -qxF "$ACCOUNT" <<< "$(gcloud auth list --format='value(account)' 2> /dev/null)" || stop "Not signed in. Run: gcloud auth login $ACCOUNT"
  local parent billing
  parent="$(gcloud projects describe "$PROJECT" --format='value(parent.type)')" || stop "$ACCOUNT cannot open the project $PROJECT"
  # A shop's data must not end up in someone's employer's account by mistake
  [ -z "$parent" ] || [ "${ALLOW_ORGANIZATION:-}" = yes ] || stop "$PROJECT belongs to an organization. Use a personal project, or set ALLOW_ORGANIZATION=yes if that is right"
  billing="$(gcloud billing projects describe "$PROJECT" --format='value(billingEnabled)')" || stop "Could not see if billing is on"
  [ "$billing" = True ] || stop "Billing is off for $PROJECT"
  echo "Ready: $PROJECT, as $ACCOUNT"
}

setup() {
  check
  say "Services"
  gcloud services enable run.googleapis.com secretmanager.googleapis.com \
    artifactregistry.googleapis.com cloudbuild.googleapis.com monitoring.googleapis.com logging.googleapis.com storage.googleapis.com
  say "Accounts for the app, the jobs and the builds"
  local a s
  for a in shop-app shop-tools shop-build; do
    quiet gcloud iam service-accounts describe "$(account $a)" || gcloud iam service-accounts create $a
  done
  say "Image store, source bucket, backup bucket"
  quiet gcloud artifacts repositories describe shop --location $REGION || gcloud artifacts repositories create shop --repository-format=docker --location=$REGION
  quiet gcloud storage buckets describe "$SOURCE" || gcloud storage buckets create "$SOURCE" --location=$REGION --uniform-bucket-level-access --public-access-prevention
  # Nobody can delete a backup in its first 7 days. None is ever deleted by itself: they are few, because they are made by hand
  quiet gcloud storage buckets describe "$BACKUPS" || gcloud storage buckets create "$BACKUPS" --location=$REGION --uniform-bucket-level-access --public-access-prevention --retention-period=7d
  say "Rights, only what each one needs"
  retry gcloud storage buckets add-iam-policy-binding "$SOURCE" --member="serviceAccount:$(account shop-build)" --role=roles/storage.objectViewer
  retry gcloud artifacts repositories add-iam-policy-binding shop --location $REGION --member="serviceAccount:$(account shop-build)" --role=roles/artifactregistry.writer
  retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$(account shop-build)" --role=roles/logging.logWriter --condition=None
  retry gcloud storage buckets add-iam-policy-binding "$BACKUPS" --member="serviceAccount:$(account shop-tools)" --role=roles/storage.objectCreator
  retry gcloud storage buckets add-iam-policy-binding "$BACKUPS" --member="serviceAccount:$(account shop-tools)" --role=roles/storage.objectViewer
  for s in DATABASE_URL DATABASE_ADMIN_URL DATABASE_CA; do
    quiet gcloud secrets describe $s || gcloud secrets create $s --replication-policy=user-managed --locations=$REGION
    retry gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$(account shop-tools)" --role=roles/secretmanager.secretAccessor
  done
  # The app never gets the admin address
  for s in DATABASE_URL DATABASE_CA; do
    retry gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$(account shop-app)" --role=roles/secretmanager.secretAccessor
  done
  say "Setup is done"
}

# Asks without showing what is typed, twice. The answer is in $answer
ask_hidden() {
  local again
  [ -t 0 ] || stop "Run this one yourself, in a terminal window. It asks for a password"
  while :; do
    printf '%s: ' "$1" >&2; IFS= read -rs answer; echo >&2
    printf 'The same again: ' >&2; IFS= read -rs again; echo >&2
    [ "$answer" = "$again" ] && [ -n "$answer" ] && return 0
    echo "Those two were not the same. Try again." >&2
  done
}
url_encode() {
  local LC_ALL=C s="$1" i c
  for ((i = 0; i < ${#s}; i++)); do
    c="${s:i:1}"
    case "$c" in [a-zA-Z0-9._~-]) printf '%s' "$c" ;; *) printf '%%%02X' "'$c" ;; esac
  done
}
# From standard input, so the value is never in the list of running programs
put_secret() { gcloud secrets versions add "$1" --data-file=- > /dev/null; echo "saved $1"; }

secrets() {
  local pooler="${1:-}" cert="${2:-}" ref host pass app_pass
  local shape='^postgres(ql)?://postgres\.([a-z0-9]+):[^@]*@([a-z0-9.-]+\.pooler\.supabase\.com):[0-9]+/postgres'
  # The address as Supabase shows it, with [YOUR-PASSWORD] still in it
  if [[ ! "$pooler" =~ $shape ]]; then
    stop "Give the Session pooler address from Supabase, in quotes, with [YOUR-PASSWORD] left as it is"
  fi
  ref="${BASH_REMATCH[2]}" host="${BASH_REMATCH[3]}"
  grep -q "BEGIN CERTIFICATE" "$cert" 2> /dev/null || stop "Give the certificate file downloaded from Supabase as the second value"
  ask_hidden "Database password from Supabase"
  pass="$answer"
  LC_ALL=C; case "$pass" in *[!\ -~]*) stop "Use a database password with only English letters, digits and signs" ;; esac
  # The app's own login. Nobody needs to know it
  app_pass="$(openssl rand -hex 24)"
  printf 'postgresql://postgres.%s:%s@%s:5432/postgres' "$ref" "$(url_encode "$pass")" "$host" | put_secret DATABASE_ADMIN_URL
  printf 'postgresql://shop_app.%s:%s@%s:6543/postgres' "$ref" "$app_pass" "$host" | put_secret DATABASE_URL
  put_secret DATABASE_CA < "$cert"
  echo "Done. The next release starts using them."
}

job_logs() { sleep 8; gcloud logging read "resource.type=cloud_run_job AND resource.labels.job_name=$1" --freshness=20m --limit=40 --order=desc --format='value(textPayload)' | { tac 2> /dev/null || tail -r; } || true; }
run_job() { gcloud run jobs execute "$1" --region $REGION --wait || { job_logs "$1"; stop "$1 failed"; }; }
# job NAME IMAGE SECRETS [more options]
job() {
  local name="$1" image="$2" set="$3"; shift 3
  gcloud run jobs deploy "$name" --image "$image" --region $REGION --service-account "$(account shop-tools)" --set-secrets "$set" --task-timeout 15m "$@"
}
# There is no timer: the owner of this repository did not want one. Run this at least once a week
backup() {
  run_job shop-backup
  run_job shop-books
  echo "Backup saved in $BACKUPS, and the books match"
}

release() {
  check
  [ -z "$(git status --porcelain)" ] || stop "Commit your changes first, so the version online can be found again"
  local version url admin="DATABASE_ADMIN_URL=DATABASE_ADMIN_URL:latest,DATABASE_CA=DATABASE_CA:latest"
  version="$(git rev-parse --short=10 HEAD)"
  if quiet gcloud artifacts docker images describe "$REPO/app:$version" && quiet gcloud artifacts docker images describe "$REPO/tools:$version"; then
    say "Version $version is already built"
  else
    say "Building version $version (some minutes)"
    gcloud builds submit . --config=cloudbuild.yaml --substitutions="_REPO=$REPO,_VERSION=$version" --gcs-source-staging-dir="$SOURCE/source" \
      --service-account="projects/$PROJECT/serviceAccounts/$(account shop-build)"
  fi
  say "Database tables"
  job shop-migrate "$REPO/tools:$version" "$admin,DATABASE_URL=DATABASE_URL:latest" --command=npm --args=run,db:migrate --max-retries=0
  run_job shop-migrate
  say "The app"
  gcloud run deploy shop-app --image "$REPO/app:$version" --region $REGION --service-account "$(account shop-app)" \
    --set-secrets DATABASE_URL=DATABASE_URL:latest,DATABASE_CA=DATABASE_CA:latest --allow-unauthenticated \
    --min-instances "${MIN_INSTANCES:-0}" --max-instances 3 --memory 512Mi --cpu-boost
  say "A backup, and a check of the books"
  job shop-backup "$REPO/tools:$version" "$admin" --set-env-vars "BACKUP_TO=$BACKUPS" --max-retries=2
  job shop-books "$REPO/tools:$version" "$admin" --command=npm --args=run,books --max-retries=1
  backup
  url="$(gcloud run services describe shop-app --region $REGION --format='value(status.url)')"
  curl -fsSL -o /dev/null --retry 3 "$url/sign-in" || stop "The app is up but its sign-in page does not open: $url"
  say "Online: $url"
}

# Runs scripts/owner.ts in the cloud. What was typed is in a secret for that minute only
owner_job() {
  local version; version="$(gcloud run jobs describe shop-books --region $REGION --format='value(spec.template.spec.template.spec.containers[0].image)')" || stop "Run release first"
  quiet gcloud secrets delete OWNER_INPUT < /dev/null || true
  gcloud secrets create OWNER_INPUT --replication-policy=user-managed --locations=$REGION < /dev/null > /dev/null
  trap 'quiet gcloud run jobs delete shop-owner --region $REGION; quiet gcloud secrets delete OWNER_INPUT || echo "Delete the secret OWNER_INPUT by hand" >&2' EXIT
  put_secret OWNER_INPUT
  retry gcloud secrets add-iam-policy-binding OWNER_INPUT --member="serviceAccount:$(account shop-tools)" --role=roles/secretmanager.secretAccessor
  job shop-owner "$version" "DATABASE_ADMIN_URL=DATABASE_ADMIN_URL:latest,DATABASE_CA=DATABASE_CA:latest,OWNER_INPUT=OWNER_INPUT:latest" --command=npm --args=run,owner --max-retries=0
  run_job shop-owner
}
ask() { printf '%s: ' "$1" >&2; IFS= read -r answer; [ -n "$answer" ] || stop "Nothing was typed"; }
ask_password() { # at least this many letters
  ask_hidden "New password for signing in, at least $1 letters or digits"
  [ "${#answer}" -ge "$1" ] || stop "That is shorter than $1"
}

# The super admin opens shops and can work in all of them. The same phone number again sets a new password
admin() {
  [ -t 0 ] || stop "Run this one yourself, in a terminal window. It asks for a password"
  local name phone
  ask "Your name"; name="$answer"
  ask "Your phone number, 10 digits"; phone="$answer"
  echo "This password opens every shop. Use one that you use nowhere else." >&2
  ask_password 12
  printf '%s\n' admin "" "" "$name" "$phone" "$answer" "" | owner_job
  local at; at="$(gcloud run services describe shop-app --region $REGION --format=json | grep -A1 '"name": "ADMIN_HOST"' | sed -n 's/.*"value": "\(.*\)".*/https:\/\/\1/p')"
  echo "Ready. Sign in with $phone at ${at:-$(gcloud run services describe shop-app --region $REGION --format='value(status.url)')}/admin"
}

owner() {
  [ -t 0 ] || stop "Run this one yourself, in a terminal window. It asks for a password"
  local shop state name phone password
  ask "Shop name"; shop="$answer"
  ask "State code, the first two digits of the GST number (07 is Delhi)"; state="$answer"
  ask "Owner's name"; name="$answer"
  ask "Owner's phone number, 10 digits"; phone="$answer"
  ask_password 8; password="$answer"
  ask_hidden "PIN for quick sign-in and approvals, 4 to 6 digits"
  [[ "$answer" =~ ^[0-9]{4,6}$ ]] || stop "The PIN must be 4 to 6 digits"
  printf '%s\n' create "$shop" "$state" "$name" "$phone" "$password" "$answer" | owner_job
  echo "The shop is open. Sign in with $phone"
}
password() {
  [ -t 0 ] || stop "Run this one yourself, in a terminal window. It asks for a password"
  local phone
  ask "Owner's phone number, 10 digits"; phone="$answer"
  ask_password 8
  printf '%s\n' password "" "" "" "$phone" "$answer" "" | owner_job
  echo "The new password works now"
}

two_names() {
  local n
  for n in "${1:-}" "${2:-}"; do [[ "$n" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || stop "Give two names: the shops' address, then the super admin's. For example portal.example.org super.example.org"; done
  [ "$1" != "$2" ] || stop "The two names must be different"
}
opens() { local n; for n in "$@"; do curl -fsSL -o /dev/null --retry 20 --retry-delay 10 --retry-all-errors "https://$n/sign-in" || stop "https://$n does not open yet. Run this again in a few minutes"; done; }
# Puts ops/cloudflare/worker.js in front of the app at both names. Cloudflare makes the DNS records and certificates
domain() {
  two_names "$@"; check
  local host dir; host="$(gcloud run services describe shop-app --region $REGION --format='value(status.url)')"; host="${host#https://}"
  dir="$(mktemp -d)"
  cat > "$dir/wrangler.json" <<J
{"name":"shop-app","main":"$PWD/ops/cloudflare/worker.js","compatibility_date":"2026-12-01","workers_dev":false,"preview_urls":false,
 "vars":{"APP_HOST":"$host"},"routes":[{"pattern":"$1","custom_domain":true},{"pattern":"$2","custom_domain":true}]}
J
  npx --yes wrangler@4.177.0 deploy --config "$dir/wrangler.json"
  rm -r "$dir"
  say "Waiting until both open"
  opens "$1" "$2"
  echo "Both open. Everything still works at the old address too, until: ./ops/cloud.sh addresses $1 $2"
}
# From now on each name shows its own pages, and the old address sends people to them. Everyone signs in again
addresses() {
  if [ "${1:-}" = off ]; then
    gcloud run services update shop-app --region $REGION --remove-env-vars SHOP_HOST,ADMIN_HOST
    echo "Every address shows everything again"; return 0
  fi
  two_names "$@"; check
  opens "$1" "$2"
  gcloud run services update shop-app --region $REGION --update-env-vars "SHOP_HOST=$1,ADMIN_HOST=$2"
  opens "$1" "$2"
  echo "Shops: https://$1   Super admin: https://$2"
}

api() { printf 'Authorization: Bearer %s' "$(gcloud auth print-access-token)" | curl -fsS -H @- -H 'Content-Type: application/json' "$@"; }
policy() { # NAME FILTER ALIGNER REDUCER COMPARISON VALUE
  local file channel="$7"
  [ -z "$(gcloud monitoring policies list --filter="displayName=\"$1\"" --format='value(name)')" ] || { echo "already there: $1"; return 0; }
  file="$(mktemp)"
  cat > "$file" <<J
{"displayName":"$1","combiner":"OR","conditions":[{"displayName":"$1","conditionThreshold":{"filter":"$2",
 "aggregations":[{"alignmentPeriod":"1800s","perSeriesAligner":"$3","crossSeriesReducer":"$4"}],"comparison":"$5","thresholdValue":$6,"duration":"0s"}}]}
J
  gcloud monitoring policies create --policy-from-file="$file" --notification-channels="$channel" > /dev/null; rm -f "$file"; echo "added: $1"
}
alerts() {
  local email="${1:-$ACCOUNT}" base="https://monitoring.googleapis.com/v3/projects/$PROJECT" channel host id
  channel="$(api "$base/notificationChannels" | grep -o '"name": "projects/[^"]*"' | head -1 | cut -d'"' -f4 || true)"
  [ -n "$channel" ] || channel="$(api "$base/notificationChannels" -d "{\"type\":\"email\",\"displayName\":\"Shop app\",\"labels\":{\"email_address\":\"$email\"}}" | grep -o '"name": "projects/[^"]*"' | cut -d'"' -f4)"
  host="$(gcloud run services describe shop-app --region $REGION --format='value(status.url)')"; host="${host#https://}"
  id="$(gcloud monitoring uptime list-configs --filter='displayName="Shop app opens"' --format='value(name)')"
  [ -n "$id" ] || id="$(gcloud monitoring uptime create "Shop app opens" --resource-type=uptime-url --resource-labels="host=$host,project_id=$PROJECT" --protocol=https --path=/sign-in --period=15 --format='value(name)')"
  policy "Shop app: does not open" 'resource.type=\"uptime_url\" AND metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.labels.check_id=\"'"${id##*/}"'\"' ALIGN_NEXT_OLDER REDUCE_COUNT_FALSE COMPARISON_GT 1 "$channel"
  echo "Alerts go to $email"
}

case "${1:-}" in
  check | setup | secrets | release | admin | backup | owner | password | alerts | domain | addresses) "$@" ;;
  *) stop "Use check, setup, secrets, release, admin, backup, owner, password, alerts, domain or addresses" ;;
esac
