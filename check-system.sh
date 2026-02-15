#!/usr/bin/env bash
# ============================================================
# check-system.sh — Vérification complète du système
# Usage : ./check-system.sh
# ============================================================
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
BOLD='\033[1m'

ok()   { echo -e "  ${GREEN}✅ $1${NC}"; }
fail() { echo -e "  ${RED}❌ $1${NC}"; FAILURES=$((FAILURES+1)); }
warn() { echo -e "  ${YELLOW}⚠️  $1${NC}"; }
sep()  { echo -e "\n${BOLD}── $1 ──${NC}"; }

FAILURES=0

DISP_TOKEN="8534898131:AAFIP1EHZb4hlod8w5gqiDwgnU15oZljRiQ"
KIMI_TOKEN="8344860419:AAFYL82RXWz34u78eHIkBqvv1VeK2yDc5wA"
N8N_API_KEY="n8n_api_8133020547f99ee53b5ad1907dcc2177"
N8N="http://172.20.0.10:5678"

echo ""
echo -e "${BOLD}╔══════════════════════════════════════╗${NC}"
echo -e "${BOLD}║   🛡  SYSTEM HEALTH CHECK             ║${NC}"
echo -e "${BOLD}╚══════════════════════════════════════╝${NC}"

# ── 1. CONTENEURS ────────────────────────────────────────────
sep "Conteneurs Docker"

for container in dispatcher-mental dispatcher-n8n dispatcher-caddy remote-kimi; do
  STATUS=$(docker inspect --format='{{.State.Status}}' "$container" 2>/dev/null || echo "absent")
  HEALTH=$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$container" 2>/dev/null || echo "absent")
  if [ "$STATUS" = "running" ]; then
    if [ "$HEALTH" = "healthy" ] || [ "$HEALTH" = "no-healthcheck" ]; then
      ok "$container ($STATUS, $HEALTH)"
    else
      warn "$container ($STATUS, $HEALTH)"
    fi
  else
    fail "$container (status: $STATUS)"
  fi
done

# ── 2. SERVICES HTTP ─────────────────────────────────────────
sep "Endpoints HTTP"

check_http() {
  local name="$1" url="$2" expected="$3"
  local resp
  resp=$(curl -s --max-time 5 "$url" 2>/dev/null || echo "TIMEOUT")
  if echo "$resp" | grep -q "$expected"; then
    ok "$name → $url"
  else
    fail "$name → $url (réponse: ${resp:0:60})"
  fi
}

check_http "dispatcher-core /health"  "http://localhost:3100/health"        '"ok"'
check_http "remote-kimi /health"      "http://localhost:3200/health"         '"ok"'
check_http "Caddy HTTPS"              "https://nicolascarlatine.duckdns.org" "n8n"

# ── 3. WORKFLOWS N8N ─────────────────────────────────────────
sep "Workflows n8n"

WF_JSON=$(curl -s --max-time 5 "$N8N/api/v1/workflows" -H "X-N8N-API-KEY: $N8N_API_KEY" 2>/dev/null || echo "{}")
if echo "$WF_JSON" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('data') else 1)" 2>/dev/null; then
  python3 - "$WF_JSON" <<'PYEOF'
import sys, json
data = json.loads(sys.argv[1])
RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'
for wf in data.get('data', []):
    status = f"{GREEN}✅{NC}" if wf.get('active') else f"{RED}❌{NC}"
    print(f"  {status} {wf['name'][:45]:<45} (ID: {wf['id']})")
PYEOF
else
  fail "API n8n inaccessible"
fi

# ── 4. WEBHOOKS TELEGRAM ─────────────────────────────────────
sep "Webhooks Telegram"

check_webhook() {
  local name="$1" token="$2"
  local info
  info=$(curl -s --max-time 5 "https://api.telegram.org/bot${token}/getWebhookInfo" 2>/dev/null || echo "{}")
  local url pending error
  url=$(echo "$info" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('result',{}).get('url',''))" 2>/dev/null)
  pending=$(echo "$info" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('result',{}).get('pending_update_count',0))" 2>/dev/null)
  error=$(echo "$info" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('result',{}).get('last_error_message','none'))" 2>/dev/null)

  if [ -n "$url" ] && [ "$url" != "" ]; then
    if [ "$pending" -gt "10" ] 2>/dev/null; then
      warn "$name → pending: $pending messages en attente !"
    else
      ok "$name → ${url##*/webhook/} (pending: $pending)"
    fi
    if [ "$error" != "none" ] && [ -n "$error" ]; then
      warn "  Dernière erreur : $error"
    fi
  else
    fail "$name → webhook NON enregistré !"
  fi
}

check_webhook "@Dispatchflow_bot" "$DISP_TOKEN"
check_webhook "@Kimi_monitor_bot"  "$KIMI_TOKEN"

# ── 5. DUCKDNS ───────────────────────────────────────────────
sep "DNS / DuckDNS"

CURRENT_IP=$(curl -s --max-time 5 "https://api.ipify.org" 2>/dev/null || echo "INCONNU")
DNS_IP=$(dig +short nicolascarlatine.duckdns.org 2>/dev/null | tail -1 || echo "ERREUR")
if [ "$CURRENT_IP" = "$DNS_IP" ]; then
  ok "DNS synchronisé → $DNS_IP"
else
  warn "IP machine: $CURRENT_IP | IP DNS: $DNS_IP (peut être normal derrière NAT)"
fi

# ── RÉSUMÉ ───────────────────────────────────────────────────
echo ""
echo -e "${BOLD}─────────────────────────────────────────${NC}"
if [ "$FAILURES" -eq 0 ]; then
  echo -e "${GREEN}${BOLD}  ✅ Système sain — 0 erreur critique${NC}"
else
  echo -e "${RED}${BOLD}  ❌ $FAILURES erreur(s) critique(s) détectée(s)${NC}"
  echo -e "  Consulter : ./docs/INFRASTRUCTURE.md"
fi
echo -e "${BOLD}─────────────────────────────────────────${NC}"
echo ""

exit $FAILURES
