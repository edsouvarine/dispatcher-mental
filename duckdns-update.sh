#!/bin/bash
# Mise à jour automatique DuckDNS
# Ce script met à jour l'IP de nicolascarlatine.duckdns.org

DOMAIN="nicolascarlatine"
TOKEN="e5abc3ac-ccd9-4374-9fe2-9320b43580b0"
LOG_FILE="/home/dev/projets/workflow2.0/data/duckdns.log"

# Récupérer l'IP publique actuelle
CURRENT_IP=$(curl -s https://api.ipify.org)

# Mettre à jour DuckDNS
RESULT=$(curl -s "https://www.duckdns.org/update?domains=${DOMAIN}&token=${TOKEN}&ip=${CURRENT_IP}")

# Logger le résultat
echo "$(date '+%Y-%m-%d %H:%M:%S') - IP: ${CURRENT_IP} - Result: ${RESULT}" >> ${LOG_FILE}

# Afficher le résultat si exécuté manuellement
if [ -t 1 ]; then
    echo "IP actuelle: ${CURRENT_IP}"
    echo "Résultat: ${RESULT}"
fi
