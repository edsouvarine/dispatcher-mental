#!/usr/bin/env python3
import sqlite3
import json
import uuid
from datetime import datetime

# Connexion à la base
db_path = '/home/node/.n8n/database.sqlite'
conn = sqlite3.connect(db_path)
cursor = conn.cursor()

# ID du workflow
workflow_id = str(uuid.uuid4())
now = datetime.utcnow().isoformat() + 'Z'

# Créer le workflow
workflow_data = {
    "name": "🤖 Telegram Bot - Dispatcher",
    "active": True,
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
            "webhookId": "telegram-dispatcher-webhook-v2"
        },
        {
            "parameters": {
                "chatId": "8339818254",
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

# Insérer dans workflow_entity
cursor.execute("""
    INSERT INTO workflow_entity (id, name, active, createdAt, updatedAt, nodes, connections, settings, staticData, pinData)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
""", (
    workflow_id,
    workflow_data["name"],
    1 if workflow_data["active"] else 0,
    now,
    now,
    json.dumps(workflow_data["nodes"]),
    json.dumps(workflow_data["connections"]),
    json.dumps(workflow_data["settings"]),
    None,
    None
))

# Partager le workflow avec l'utilisateur owner
share_id = str(uuid.uuid4())
cursor.execute("""
    INSERT INTO shared_workflow (createdAt, updatedAt, roleId, workflowId, projectId)
    VALUES (?, ?, ?, ?, ?)
""", (now, now, 'workflow:owner', workflow_id, 'UOx8O54VQrmBrb4qL'))

conn.commit()
conn.close()

print(f"✅ Workflow créé avec ID: {workflow_id}")
print(f"   Nom: {workflow_data['name']}")
print(f"   Actif: {workflow_data['active']}")
