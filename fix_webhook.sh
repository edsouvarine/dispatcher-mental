#!/bin/bash
# Script pour configurer le webhook quand le DNS sera prêt

BOT_TOKEN="8534898131:AAFIP1EHZb4hlod8w5gqiDwgnU15oZljRiQ"
WEBHOOK_URL="https://nicolascarlatine.duckdns.org/webhook/telegram-bot-trigger"
LOG_FILE="/home/dev/projets/workflow2.0/webhook_fix.log"

echo "$(date): Tentative de configuration webhook..." >> $LOG_FILE

RESULT=$(curl -s -X POST "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
  -d "url=${WEBHOOK_URL}" \
  -d "drop_pending_updates=true")

echo "$(date): Résultat: $RESULT" >> $LOG_FILE

if echo "$RESULT" | grep -q '"ok":true'; then
    echo "$(date): ✅ WEBHOOK CONFIGURÉ AVEC SUCCÈS!" >> $LOG_FILE
    # Envoyer une notification Telegram
    curl -s "https://api.telegram.org/bot${BOT_TOKEN}/sendMessage?chat_id=8339818254&text=✅ Bot opérationnel ! Le webhook est configuré." > /dev/null
    exit 0
else
    echo "$(date): ❌ Échec, nouvelle tentative dans 5 minutes..." >> $LOG_FILE
    exit 1
fi
