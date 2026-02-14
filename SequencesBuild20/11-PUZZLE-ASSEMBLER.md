# Séquence 11 — PUZZLE ASSEMBLER

## Prérequis
- Phase 2 complète (tous les connecteurs opérationnels, y compris Notion)
- Context Store SQLite fonctionnel (séquence 04)

## Mission
Enrichir le contexte et le prompt pour que le LLM détecte automatiquement les liens entre messages et propose des assemblages intelligents. Ajouter des boutons inline Telegram pour valider les propositions.

## Fichiers à modifier

```
src/llm/context-builder.js   # Contexte enrichi avec plus de détail
src/llm/system-prompt.js     # Instructions de détection de liens
src/routes/dispatch.js        # Gestion des callbacks boutons
```

## Fichier à créer

```
src/telegram/inline-buttons.js  # Envoi de messages avec boutons
```

## Specs détaillées

### Enrichir src/llm/context-builder.js

Ajouter au contexte :
- Les **actions récentes** (pas juste les messages, mais ce qui a été fait)
- Les **projets mentionnés** dans les derniers fragments
- Un résumé des **dernières interactions** pour aider le LLM à comprendre "ça", "le truc", etc.

```javascript
export function buildContext(userId) {
  const fragments = getRecentFragments(userId, 15);
  const projects = getActiveProjects();
  const reminders = getPendingReminders();

  // Extraire les projets mentionnés récemment
  const recentProjects = [...new Set(
    fragments
      .filter(f => f.linked_project)
      .map(f => f.linked_project)
  )];

  return `
## Contexte actuel
Date et heure : ${new Date().toISOString()}

### Dernières interactions (chronologique)
${fragments.map(f => {
  const actions = f.actions_taken ? JSON.parse(f.actions_taken) : [];
  const actionSummary = actions.map(a => `${a.tool}(${JSON.stringify(a.params).substring(0, 80)})`).join(', ');
  return `- [${f.created_at}] "${f.message_text}" → ${actionSummary || 'aucune action'}${f.linked_project ? ` [Projet: ${f.linked_project}]` : ''}`;
}).join('\n') || 'Aucune interaction récente.'}

### Projets actifs
${projects.map(p => `- ${p.name} (${p.domain}) : ${p.description}`).join('\n')}

### Projets mentionnés récemment
${recentProjects.join(', ') || 'Aucun'}

### Rappels en attente
${reminders.map(r => `- ${r.message} (prévu : ${r.trigger_at})`).join('\n') || 'Aucun'}

### Bases Notion disponibles (perso)
inbox, journal, idees, lectures, objectifs, courses, sante
→ Utilise search_notion si le message fait référence à du contenu perso passé
`;
}
```

**Note :** En séquence 14 (mémoire persistante), ce context-builder sera encore enrichi avec les résumés hebdomadaires et mensuels.

### Enrichir src/llm/system-prompt.js

Ajouter ces instructions au prompt système existant :

```
DÉTECTION DE LIENS :
- Quand un nouveau message semble lié à un fragment récent, SIGNALE-LE
  dans ta réponse avec 🔗 et utilise link_to_project si un projet est concerné
- Si le message utilise "ça", "le truc", "ce dont on a parlé" →
  regarde les fragments récents et identifie la référence
- Si 2+ messages en 30 min concernent le même sujet → propose de les
  regrouper sous un projet (via ask_clarification + create_project)
- Si un projet existant correspond au message → propose le lien

ASSEMBLAGE :
Quand tu détectes un lien, tu peux :
1. Exécuter l'action ET signaler le lien (cas simple)
2. Proposer un assemblage avec une question (cas ambigu) :
   "🔗 Je vois que ça pourrait être lié à [Projet]. Je propose :
    1. [Action A]
    2. [Action B]
    Tu confirmes ?"

NOTION & MÉMOIRE :
- Si un message perso fait référence à quelque chose de passé ("le truc que j'avais noté",
  "ma liste de courses", "mon objectif de..."), utilise search_notion AVANT d'agir
- Grâce à la boucle agentic, tu peux chercher puis créer/modifier en chaîne
- Exemple : "Ajoute des tomates à ma liste de courses" → search_notion(courses) pour voir
  l'état actuel → add_to_notion(courses, "Tomates") ou mise à jour
```

### src/telegram/inline-buttons.js

Envoyer des messages avec boutons de validation :

```javascript
import { config } from '../config.js';

export async function sendWithButtons(text, buttons) {
  const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;

  const keyboard = {
    inline_keyboard: buttons.map(row =>
      row.map(btn => ({
        text: btn.text,
        callback_data: btn.data
      }))
    )
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: config.telegramChatId,
      text: text,
      parse_mode: 'Markdown',
      reply_markup: keyboard
    })
  });

  return response.json();
}

// Exemple d'utilisation :
// sendWithButtons(
//   "🔗 Lier au projet Fête école ?",
//   [[
//     { text: "✅ Oui", data: "confirm_link:fete-ecole" },
//     { text: "❌ Non", data: "cancel_link" }
//   ]]
// );
```

### Gestion des callbacks

Dans n8n ou dans le service Node.js, ajouter un handler pour les callback_query Telegram (quand Nico clique un bouton) :
- Parser le `callback_data`
- Exécuter l'action correspondante
- Répondre avec un message de confirmation

## Test de validation

```bash
docker compose up -d --build

# Test assemblage pro :
# Message 1 sur Telegram : "Vérifier les quantités pour la fête de l'école"
# → ✅ Tâche créée, 🔗 Projet : Restauration scolaire

# Message 2 (10 min après) : "Et appeler Pomona pour ça"
# → Le bot doit :
#   - Comprendre que "ça" = fête de l'école
#   - Proposer : "✅ Tâche : Appeler Pomona 🔗 Lié à : Restauration scolaire"

# Test assemblage perso avec Notion :
# Message 1 : "J'ai vu un super article sur le minimalisme"
# → add_to_notion database=lectures
# Message 2 : "D'ailleurs ça rejoint mon objectif de simplifier"
# → Le bot doit lier à l'objectif via search_notion

# Test référence implicite :
# Message 1 : "Il faut revoir le menu de lundi"
# Message 2 : "Le truc dont je parlais, c'est urgent"
# → Le bot doit identifier "le truc" = "revoir le menu de lundi"
```

## Ce que la séquence suivante attend
- Le contexte injecté dans le LLM est riche (fragments + actions + projets)
- Le LLM détecte les liens et les signale dans sa réponse
- Le LLM utilise search_notion pour retrouver du contexte perso avant d'agir
- Les boutons inline Telegram fonctionnent
- Les références implicites sont résolues grâce au contexte
