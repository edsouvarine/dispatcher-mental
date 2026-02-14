#!/usr/bin/env python3
"""
Bot Telegram autonome - Fonctionne indépendamment de n8n
Vérifie les messages toutes les 30 secondes et répond automatiquement
"""

import requests
import time
import json
import os

# Configuration
BOT_TOKEN = "8534898131:AAFIP1EHZb4hlod8w5gqiDwgnU15oZljRiQ"
CHAT_ID = "8339818254"
LAST_UPDATE_FILE = "/home/dev/projets/workflow2.0/.last_update_id"

log_file = "/home/dev/projets/workflow2.0/bot.log"

def log(msg):
    timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{timestamp}] {msg}"
    print(line)
    with open(log_file, "a") as f:
        f.write(line + "\n")

def get_last_update_id():
    if os.path.exists(LAST_UPDATE_FILE):
        with open(LAST_UPDATE_FILE, "r") as f:
            return int(f.read().strip())
    return 0

def save_last_update_id(update_id):
    with open(LAST_UPDATE_FILE, "w") as f:
        f.write(str(update_id))

def get_updates(offset=0):
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/getUpdates"
    params = {"offset": offset, "limit": 10}
    try:
        r = requests.get(url, params=params, timeout=10)
        return r.json()
    except Exception as e:
        log(f"❌ Erreur getUpdates: {e}")
        return {"ok": False, "result": []}

def send_message(chat_id, text):
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    data = {"chat_id": chat_id, "text": text}
    try:
        r = requests.post(url, data=data, timeout=10)
        return r.json()
    except Exception as e:
        log(f"❌ Erreur sendMessage: {e}")
        return {"ok": False}

def process_message(message):
    chat_id = message["chat"]["id"]
    first_name = message["from"].get("first_name", "Utilisateur")
    text = message.get("text", "(média)")
    
    response = f"""👋 Bonjour {first_name} !

✅ J'ai bien reçu votre message :
"{text}"

🥐 Je transmets ça à l'équipe !"""
    
    result = send_message(chat_id, response)
    if result.get("ok"):
        log(f"✅ Réponse envoyée à {first_name}")
    else:
        log(f"❌ Échec envoi réponse: {result}")

def main():
    log("🤖 Bot Telegram démarré !")
    log(f"   Token: {BOT_TOKEN[:20]}...")
    log(f"   Vérification toutes les 30 secondes")
    
    last_update_id = get_last_update_id()
    
    while True:
        try:
            # Récupérer les nouveaux messages
            updates = get_updates(last_update_id + 1)
            
            if not updates.get("ok"):
                log(f"⚠️  Erreur API: {updates}")
                time.sleep(30)
                continue
            
            messages = updates.get("result", [])
            
            if messages:
                log(f"📨 {len(messages)} message(s) reçu(s)")
                
                for update in messages:
                    last_update_id = update["update_id"]
                    
                    if "message" in update:
                        message = update["message"]
                        chat_id = message["chat"]["id"]
                        first_name = message["from"].get("first_name", "?")
                        text = message.get("text", "?")
                        
                        log(f"   De: {first_name} | Message: {text[:30]}...")
                        process_message(message)
                
                # Sauvegarder le dernier ID traité
                save_last_update_id(last_update_id)
            
        except Exception as e:
            log(f"❌ Erreur: {e}")
        
        # Attendre 30 secondes
        time.sleep(30)

if __name__ == "__main__":
    main()
