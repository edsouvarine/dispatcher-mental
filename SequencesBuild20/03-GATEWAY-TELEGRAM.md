# Séquence 03 — GATEWAY TELEGRAM

## Prérequis
- Séquence 02 terminée
- `POST /dispatch` appelle le LLM et retourne `{ reply, actions }`
- n8n déployé et accessible sur le VPS
- Bot Telegram créé via @BotFather (token disponible)

## Mission
Connecter Telegram au Dispatcher via un workflow n8n. Quand Nico envoie un message sur Telegram, le bot répond avec le résultat du Dispatcher.

## Étape préalable manuelle

Créer le bot Telegram :
1. Ouvrir @BotFather sur Telegram
2. `/newbot` → choisir un nom (ex: "Dispatcher Mental")
3. Récupérer le token → mettre dans `.env` comme `TELEGRAM_BOT_TOKEN`
4. Envoyer un message au bot, puis aller sur `https://api.telegram.org/bot<TOKEN>/getUpdates` pour récupérer le `chat_id` → mettre dans `.env` comme `TELEGRAM_CHAT_ID`

## Livrable

Un workflow n8n exporté en JSON + documentation.

## Workflow n8n (3 nœuds)

### Nœud 1 : Telegram Trigger
```
Type : Telegram Trigger
Event : message
Bot Token : {{ $env.TELEGRAM_BOT_TOKEN }}
```

### Nœud 2 : Filtre sécurité
```
Type : IF
Condition : {{ $json.message.from.id }} === TELEGRAM_CHAT_ID
→ Si OUI : continuer vers nœud 3
→ Si NON : Stop (ignorer les messages d'inconnus)
```

### Nœud 3 : HTTP Request vers Dispatcher
```
Type : HTTP Request
Method : POST
URL : http://dispatcher-core:3100/dispatch
  (ou http://localhost:3100 si n8n n'est pas dans le même réseau Docker)
Headers : Content-Type: application/json
Body :
{
  "message": "{{ $json.message.text }}",
  "userId": "{{ $json.message.from.id }}",
  "timestamp": "{{ $json.message.date }}"
}
```

### Nœud 4 : Telegram Send Message
```
Type : Telegram
Action : Send Message
Chat ID : {{ $node["Telegram Trigger"].json.message.chat.id }}
Text : {{ $json.reply }}
Parse Mode : Markdown (pour supporter les emojis et le formatage)
```

## Réseau Docker

Si n8n est dans le même docker-compose :
- URL = `http://dispatcher-core:3100/dispatch`

Si n8n est un container séparé, deux options :
- Même réseau Docker : créer un network partagé
- Sinon : utiliser l'IP du host ou `http://host.docker.internal:3100/dispatch`

## Test de validation

1. Ouvrir Telegram, aller sur le bot
2. Envoyer : `test`
   → Recevoir une réponse du Dispatcher
3. Envoyer : `Racheter du papier essuie-tout`
   → Recevoir : `✅ Tâche créée : Racheter papier essuie-tout` (ou similaire)
4. Envoyer : `Appeler Pomona vendredi`
   → Recevoir une réponse avec un événement proposé
5. Depuis un AUTRE compte Telegram, envoyer un message
   → Le bot ne doit PAS répondre (filtre sécurité)

## Ce que la séquence suivante attend
- Le bot Telegram est opérationnel
- Les messages de Nico arrivent au Dispatcher et la réponse revient sur Telegram
- Seul l'ID Telegram de Nico est autorisé
- Le workflow n8n est exporté en JSON pour reproductibilité
