const sqlite3 = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');

const db = new sqlite3('/home/node/.n8n/database.sqlite');

const workflowId = uuidv4();
const now = new Date().toISOString();

const workflowData = {
    name: "🤖 Telegram Bot - Dispatcher",
    active: true,
    nodes: [
        {
            parameters: {
                updates: ["message"],
                additionalFields: {}
            },
            type: "n8n-nodes-base.telegramTrigger",
            typeVersion: 1.1,
            position: [250, 300],
            id: "telegram-trigger-1",
            name: "Telegram Trigger",
            webhookId: "telegram-dispatcher-webhook-v2"
        },
        {
            parameters: {
                chatId: "8339818254",
                text: "👋 Bonjour {{ $json.message.from.first_name }} !\n\n✅ Message bien reçu :\n\"{{ $json.message.text }}\"\n\n🥐 Je transmets à l'équipe !",
                additionalFields: {}
            },
            type: "n8n-nodes-base.telegram",
            typeVersion: 1.2,
            position: [550, 300],
            id: "send-response-1",
            name: "Send Response"
        }
    ],
    connections: {
        "Telegram Trigger": {
            main: [
                [
                    {
                        node: "Send Response",
                        type: "main",
                        index: 0
                    }
                ]
            ]
        }
    },
    settings: {
        executionOrder: "v1"
    }
};

try {
    // Insérer le workflow
    const insert = db.prepare(`
        INSERT INTO workflow_entity (id, name, active, createdAt, updatedAt, nodes, connections, settings, staticData, pinData)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    insert.run(
        workflowId,
        workflowData.name,
        workflowData.active ? 1 : 0,
        now,
        now,
        JSON.stringify(workflowData.nodes),
        JSON.stringify(workflowData.connections),
        JSON.stringify(workflowData.settings),
        null,
        null
    );
    
    // Partager avec l'utilisateur
    const shareId = uuidv4();
    const insertShare = db.prepare(`
        INSERT INTO shared_workflow (createdAt, updatedAt, roleId, workflowId, projectId)
        VALUES (?, ?, ?, ?, ?)
    `);
    
    insertShare.run(now, now, 'workflow:owner', workflowId, 'UOx8O54VQrmBrb4qL');
    
    console.log(`✅ Workflow créé avec ID: ${workflowId}`);
    console.log(`   Nom: ${workflowData.name}`);
    console.log(`   Actif: ${workflowData.active}`);
    
} catch (err) {
    console.error('❌ Erreur:', err.message);
    process.exit(1);
}

db.close();
