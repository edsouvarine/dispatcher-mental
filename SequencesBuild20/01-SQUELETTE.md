# Séquence 01 — SQUELETTE EXPRESS

## Prérequis
- Séquence 00 terminée
- Le dossier `dispatcher-mental/` existe avec Docker et config.js

## Mission
Créer le serveur Express avec les endpoints de base. Le service doit démarrer, répondre, et logguer les messages reçus. Pas de LLM, pas de base de données — juste un echo pour valider la chaîne.

## Fichiers à créer

```
src/
├── index.js              # Point d'entrée Express
└── routes/
    └── dispatch.js       # POST /dispatch (mock echo)
```

## Specs

### src/index.js

- Importer Express et config
- Lancer le serveur sur `config.port` (défaut 3100)
- Monter les routes
- Logger au démarrage : `Dispatcher Mental running on port ${port}`

### src/routes/dispatch.js

Endpoint `POST /dispatch` :

**Entrée (body JSON) :**
```json
{
  "message": "Racheter du film alimentaire",
  "userId": "nico",
  "timestamp": "2025-06-15T10:30:00"
}
```

**Sortie (JSON) :**
```json
{
  "reply": "📨 Reçu : Racheter du film alimentaire",
  "actions": []
}
```

**Logique :**
1. Valider que `message` est présent (sinon 400)
2. Logger le message reçu en console
3. Retourner le message en echo avec préfixe 📨

Endpoint `GET /health` :

**Sortie :**
```json
{
  "status": "ok",
  "timestamp": "2025-06-15T10:30:00Z"
}
```

## Test de validation

```bash
# Rebuild et relancer
docker compose up -d --build

# Test health
curl http://localhost:3100/health
# → {"status":"ok","timestamp":"..."}

# Test dispatch
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Racheter du film alimentaire","userId":"nico","timestamp":"2025-06-15T10:30:00"}'
# → {"reply":"📨 Reçu : Racheter du film alimentaire","actions":[]}

# Test erreur
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"userId":"nico"}'
# → 400 + message d'erreur
```

## Ce que la séquence suivante attend
- `POST /dispatch` accepte un JSON avec `message`, `userId`, `timestamp`
- Retourne un JSON avec `reply` (string) et `actions` (array)
- Le service tourne dans Docker et répond sur le port 3100
