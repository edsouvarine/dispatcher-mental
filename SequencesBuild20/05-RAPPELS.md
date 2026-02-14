# Séquence 05 — SYSTÈME DE RAPPELS

## Prérequis
- Séquence 04 terminée
- SQLite opérationnel avec table `reminders`
- `TELEGRAM_BOT_TOKEN` et `TELEGRAM_CHAT_ID` dans .env

## Mission
Créer un cron job qui vérifie les rappels en attente toutes les 5 minutes et les envoie sur Telegram. Connecter le tool `set_reminder` du LLM à la table `reminders`.

## Fichiers à créer

```
src/
├── cron/
│   └── reminder-checker.js   # Boucle de vérification
└── telegram/
    └── sender.js             # Envoi direct via Telegram Bot API
```

## Fichier à modifier

```
src/llm/executor.js    # Connecter set_reminder à la DB
src/index.js           # Lancer le cron au démarrage
```

## Specs détaillées

### src/telegram/sender.js

Envoyer un message Telegram directement via l'API HTTP du bot (sans passer par n8n) :

```javascript
import { config } from '../config.js';

export async function sendTelegramMessage(text) {
  const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: config.telegramChatId,
      text: text,
      parse_mode: 'Markdown'
    })
  });
  if (!response.ok) {
    throw new Error(`Telegram send failed: ${response.status}`);
  }
  return response.json();
}
```

### src/cron/reminder-checker.js

Toutes les 5 minutes :
1. Récupérer les rappels dont `trigger_at <= maintenant` et `sent = FALSE`
2. Pour chaque rappel :
   - Envoyer sur Telegram : `⏰ Rappel : {message}`
   - Si contexte disponible, ajouter : `📋 Contexte : {context}`
   - Marquer comme envoyé dans la DB
3. En cas d'erreur d'envoi : logger l'erreur, ne PAS marquer comme envoyé (retry au prochain cycle)

```javascript
import { getPendingReminders, markReminderSent } from '../db/reminders.js';
import { sendTelegramMessage } from '../telegram/sender.js';

export function startReminderChecker() {
  console.log('[CRON] Reminder checker started (every 5 min)');

  setInterval(async () => {
    const reminders = getPendingReminders();
    for (const reminder of reminders) {
      try {
        let text = `⏰ *Rappel :* ${reminder.message}`;
        if (reminder.context) {
          text += `\n📋 _${reminder.context}_`;
        }
        await sendTelegramMessage(text);
        markReminderSent(reminder.id);
        console.log(`[CRON] Reminder #${reminder.id} sent`);
      } catch (err) {
        console.error(`[CRON] Failed to send reminder #${reminder.id}:`, err.message);
      }
    }
  }, 5 * 60 * 1000); // 5 minutes
}
```

### Modification de src/llm/executor.js

Connecter le tool `set_reminder` à la vraie DB :

```javascript
// Dans le switch/if des tools :
case 'set_reminder':
  // Résoudre l'expression temporelle en datetime
  const triggerAt = resolveDate(params.when);
  addReminder({
    userId: currentUserId,
    message: params.message,
    triggerAt: triggerAt,
    context: params.context || null,
    fragmentId: null  // sera lié au fragment en cours
  });
  return { success: true, triggerAt };
```

**Note :** La fonction `resolveDate()` doit transformer des expressions comme "demain 9h", "lundi", "dans 2 heures" en datetime ISO. Utiliser `dayjs` ou `date-fns` pour ça. Créer cette fonction dans `src/utils/dates.js`.

### Dépendance npm à ajouter

```bash
npm install dayjs
```

### src/utils/dates.js

```javascript
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import relativeTime from 'dayjs/plugin/relativeTime.js';
import 'dayjs/locale/fr.js';

dayjs.extend(customParseFormat);
dayjs.extend(relativeTime);
dayjs.locale('fr');

export function resolveDate(expression, now = dayjs()) {
  // Si déjà au format ISO
  if (/^\d{4}-\d{2}-\d{2}/.test(expression)) {
    return dayjs(expression).toISOString();
  }

  // Expressions relatives basiques
  // Le LLM devrait idéalement retourner un format ISO,
  // mais cette fonction sert de filet de sécurité
  // Ajouter des patterns selon les besoins

  return dayjs(expression).toISOString();
}
```

### Modification de src/index.js

Ajouter après l'init de la DB :
```javascript
import { startReminderChecker } from './cron/reminder-checker.js';
startReminderChecker();
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Créer un rappel via le Dispatcher
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Me rappeler de relancer Transgourmet dans 1 minute","userId":"nico","timestamp":"2025-06-15T10:00:00"}'
# → actions contient set_reminder

# Vérifier dans la DB
sqlite3 data/dispatcher.db "SELECT * FROM reminders WHERE sent = FALSE;"
# → 1 ligne

# Attendre 5 min max → recevoir sur Telegram :
# ⏰ Rappel : Relancer Transgourmet

# Vérifier dans la DB
sqlite3 data/dispatcher.db "SELECT * FROM reminders;"
# → sent = TRUE

# Test 2 : Insérer un rappel manuellement pour test rapide
sqlite3 data/dispatcher.db \
  "INSERT INTO reminders (user_id, message, trigger_at, context) VALUES ('nico', 'Test manuel', datetime('now', '+1 minute'), 'test depuis sqlite');"
# → Recevoir le message sur Telegram dans les 5 min
```

## Ce que la séquence suivante attend
- Le tool `set_reminder` écrit dans SQLite
- Le cron vérifie toutes les 5 min et envoie sur Telegram
- `src/telegram/sender.js` peut envoyer des messages directement
- `src/utils/dates.js` existe avec `resolveDate()`
- **La Phase 1 est COMPLÈTE** — le Dispatcher fonctionne de bout en bout
