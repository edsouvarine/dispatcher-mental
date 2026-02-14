#!/usr/bin/env python3
"""
Script pour créer automatiquement un workflow Telegram fonctionnel dans n8n
"""

import requests
import json
import sys

# Configuration
N8N_URL = "https://nicolascarlatine.duckdns.org"
N8N_USER = "admin"
N8N_PASS = "dispatcher123"

def get_auth_cookie():
    """Authentification et récupération du cookie de session"""
    login_url = f"{N8N_URL}/rest/login"
    response = requests.post(login_url, json={
        "email": N8N_USER,
        "password": N8N_PASS
    })
    if response.status_code == 200:
        return response.cookies
    else:
        print(f"❌ Échec de l'authentification: {response.status_code}")
        print(response.text)
        sys.exit(1)

def create_credential(cookies, bot_token):
    """Créer les credentials Telegram"""
    url = f"{N8N_URL}/rest/credentials"
    
    credential_data = {
        "name": "Telegram Bot",
        "type": "telegramApi",
        "data": {
            "accessToken": bot_token
        }
    }
    
    response = requests.post(url, json=credential_data, cookies=cookies)
    if response.status_code in [200, 201]:
        cred_id = response.json().get("data", {}).get("id")
        print(f"✅ Credentials créés avec ID: {cred_id}")
        return cred_id
    else:
        print(f"❌ Échec création credentials: {response.status_code}")
        print(response.text)
        return None

def create_workflow(cookies, credential_id):
    """Créer le workflow Telegram"""
    url = f"{N8N_URL}/rest/workflows"
    
    workflow_data = {
        "name": "🤖 Telegram Bot - Dispatcher",
        "active": False,
        "nodes": [
            {
                "parameters": {
                    "updates": ["message"],
                    "additionalFields": {}
                },
                "type": "n8n-nodes-base.telegramTrigger",
                "typeVersion": 1.1,
                "position": [250, 300],
                "id": "telegram-trigger-1",
                "name": "Telegram Trigger",
                "webhookId": "telegram-dispatcher-webhook",
                "credentials": {
                    "telegramApi": {
                        "id": credential_id,
                        "name": "Telegram Bot"
                    }
                }
            },
            {
                "parameters": {
                    "chatId": "={{ $json.message.chat.id }}",
                    "text": "👋 Bonjour {{ $json.message.from.first_name }} !\n\n✅ Message bien reçu :\n\"{{ $json.message.text }}\"\n\n🥐 Je transmets à l'équipe !",
                    "additionalFields": {}
                },
                "type": "n8n-nodes-base.telegram",
                "typeVersion": 1.2,
                "position": [550, 300],
                "id": "send-response-1",
                "name": "Send Response"
            }
        ],
        "connections": {
            "Telegram Trigger": {
                "main": [
                    [
                        {
                            "node": "Send Response",
                            "type": "main",
                            "index": 0
                        }
                    ]
                ]
            }
        },
        "settings": {
            "executionOrder": "v1"
        }
    }
    
    response = requests.post(url, json=workflow_data, cookies=cookies)
    if response.status_code in [200, 201]:
        workflow_id = response.json().get("data", {}).get("id")
        print(f"✅ Workflow créé avec ID: {workflow_id}")
        return workflow_id
    else:
        print(f"❌ Échec création workflow: {response.status_code}")
        print(response.text)
        return None

def activate_workflow(cookies, workflow_id):
    """Activer le workflow"""
    url = f"{N8N_URL}/rest/workflows/{workflow_id}/activate"
    
    response = requests.post(url, cookies=cookies)
    if response.status_code == 200:
        print(f"✅ Workflow activé avec succès!")
        return True
    else:
        print(f"⚠️  Impossible d'activer le workflow: {response.status_code}")
        print(response.text)
        return False

def main():
    print("🔧 Configuration du bot Telegram dans n8n")
    print("=" * 50)
    
    # Récupérer le token du bot
    bot_token = input("\n🤖 Entrez votre token de bot Telegram : ").strip()
    
    if not bot_token or len(bot_token) < 30:
        print("❌ Token invalide!")
        sys.exit(1)
    
    print("\n🔐 Connexion à n8n...")
    cookies = get_auth_cookie()
    
    print("\n📋 Création des credentials...")
    credential_id = create_credential(cookies, bot_token)
    
    if not credential_id:
        print("❌ Impossible de continuer sans credentials")
        sys.exit(1)
    
    print("\n📁 Création du workflow...")
    workflow_id = create_workflow(cookies, credential_id)
    
    if not workflow_id:
        print("❌ Impossible de créer le workflow")
        sys.exit(1)
    
    print("\n🚀 Activation du workflow...")
    activate_workflow(cookies, workflow_id)
    
    print("\n" + "=" * 50)
    print("🎉 CONFIGURATION TERMINÉE!")
    print("=" * 50)
    print(f"\n🔗 URL du workflow : {N8N_URL}/workflow/{workflow_id}")
    print("\n📱 Pour tester :")
    print("   1. Envoyez un message à votre bot Telegram")
    print("   2. Le bot doit répondre automatiquement")
    print("\n⚠️  Si ça ne marche pas :")
    print("   - Vérifiez que le bot est bien créé avec @BotFather")
    print("   - Assurez-vous d'avoir envoyé /start au bot")
    print(f"   - Vérifiez les logs : docker logs dispatcher-n8n -f")

if __name__ == "__main__":
    main()
