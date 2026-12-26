#!/usr/bin/env bash
# Send Markdown deployment status notifications to a DingTalk custom group robot.
# Supports optional HMAC-SHA256 signing (SEC...) and safely no-ops when webhook is unset.
#
# Usage:
#   DINGTALK_DEPLOY_WEBHOOK="https://oapi.dingtalk.com/robot/send?access_token=..." \
#   DINGTALK_DEPLOY_SECRET="SEC..." \
#   scripts/notify-dingtalk.sh "<title>" "<markdown_body>"
set -euo pipefail

WEBHOOK="${DINGTALK_DEPLOY_WEBHOOK:-}"
SECRET="${DINGTALK_DEPLOY_SECRET:-}"
TITLE="${1:-AlphaLoop 部署通知}"
BODY="${2:-}"

if [[ -z "$WEBHOOK" ]]; then
  echo "[notify-dingtalk] DINGTALK_DEPLOY_WEBHOOK is not set; skipping notification."
  exit 0
fi

python3 - "$WEBHOOK" "$SECRET" "$TITLE" "$BODY" <<'PY'
import base64
import hashlib
import hmac
import json
import sys
import time
import urllib.parse
import urllib.request

webhook, secret, title, body = sys.argv[1:5]
url = webhook.strip()

if secret.strip():
    ts = str(int(time.time() * 1000))
    string_to_sign = f"{ts}\n{secret.strip()}".encode("utf-8")
    digest = hmac.new(secret.strip().encode("utf-8"), string_to_sign, hashlib.sha256).digest()
    sign = urllib.parse.quote_plus(base64.b64encode(digest).decode("utf-8"))
    sep = "&" if "?" in url else "?"
    url = f"{url}{sep}timestamp={ts}&sign={sign}"

payload = json.dumps(
    {
        "msgtype": "markdown",
        "markdown": {
            "title": title,
            "text": body or title,
        },
    },
    ensure_ascii=False,
).encode("utf-8")

req = urllib.request.Request(
    url,
    data=payload,
    headers={"Content-Type": "application/json; charset=utf-8"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=8) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        print(f"[notify-dingtalk] HTTP {resp.status}: {raw[:200]}")
except Exception as exc:
    # Never fail a deployment just because the notification webhook timed out
    print(f"[notify-dingtalk] warning: failed to send notification: {exc}", file=sys.stderr)
PY
