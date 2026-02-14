# Séquence 18 — LECTURE CALENDRIER (Outlook + Google)

## Prérequis
- Séquence 07 terminée (Outlook Calendar en écriture)
- Séquence 09 terminée (Google Calendar en écriture)
- Boucle agentic opérationnelle (séquence 02b)

## Mission
Ajouter un tool `read_calendar` pour que le bot puisse consulter l'agenda de Nico avant de planifier. Pro → Outlook, Perso → Google Calendar, "all" → les deux fusionnés. Indispensable pour le briefing du matin (séquence 20) et pour la planification intelligente.

## Fichiers à modifier

```
src/llm/tools.js                    # Ajouter read_calendar
src/llm/system-prompt.js            # Instructions de lecture agenda
src/llm/executor.js                 # Router vers Outlook ou Google
src/connectors/msgraph-calendar.js  # Ajouter lecture Outlook
src/connectors/google-calendar.js   # Ajouter lecture Google
```

## Specs détaillées

### Ajout dans src/llm/tools.js

```javascript
{
  name: "read_calendar",
  description: "Consulter le calendrier. Pro → Outlook, Perso → Google Calendar, all → les deux fusionnés. Utiliser pour : voir le programme du jour/semaine, vérifier la disponibilité avant de planifier, préparer un briefing.",
  input_schema: {
    type: "object",
    properties: {
      domain: {
        type: "string",
        enum: ["pro", "perso", "all"],
        description: "pro → Outlook, perso → Google Calendar, all → les deux"
      },
      range: {
        type: "string",
        enum: ["today", "tomorrow", "week", "custom"],
        description: "Plage temporelle. today = aujourd'hui, tomorrow = demain, week = 7 prochains jours, custom = dates personnalisées"
      },
      start_date: {
        type: "string",
        description: "Date de début si range=custom (YYYY-MM-DD)"
      },
      end_date: {
        type: "string",
        description: "Date de fin si range=custom (YYYY-MM-DD)"
      }
    },
    required: ["domain", "range"]
  }
}
```

### Ajout dans src/llm/system-prompt.js

```
LECTURE CALENDRIER :
- "Qu'est-ce que j'ai aujourd'hui ?" → read_calendar(domain=all, range=today)
- "Je suis libre quand cette semaine ?" → read_calendar(domain=all, range=week)
  → Analyser les créneaux libres et les présenter
- "J'ai quoi demain matin ?" → read_calendar(domain=all, range=tomorrow)

PLANIFICATION INTELLIGENTE :
- Quand tu dois créer un événement et qu'aucune heure n'est précisée :
  1. D'abord read_calendar pour voir les créneaux dispo
  2. Puis propose un créneau libre
  3. Puis create_event après validation
  Exemple : "Place un appel Pomona cette semaine"
  → read_calendar(week) → "Tu es libre mardi 10h-12h et jeudi 14h-16h.
     Je propose mardi 10h ?" → create_event si validé
- Quand une heure EST précisée → créer directement (pas besoin de vérifier)
  sauf si tu détectes un conflit évident dans le contexte récent

AFFICHAGE :
- Séparer clairement les événements pro (📎 Outlook) et perso (📎 Google)
- Indiquer les plages libres quand on te demande la disponibilité
- Format : "🕐 HH:MM - HH:MM : Titre [📎 service]"
```

### Ajout dans src/connectors/msgraph-calendar.js

```javascript
/**
 * Lire les événements Outlook Calendar sur une plage
 */
export async function getOutlookEvents({ startDate, endDate }) {
  const token = await getAccessToken();

  const start = new Date(startDate).toISOString();
  const end = new Date(endDate).toISOString();

  const url = `${GRAPH_BASE}/me/calendarView?startDateTime=${start}&endDateTime=${end}&$orderby=start/dateTime&$select=id,subject,start,end,location,isAllDay,isCancelled,organizer,showAs&$top=50`;

  const response = await fetch(url, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Prefer': 'outlook.timezone="Europe/Paris"'
    }
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Outlook Calendar read error: ${error.error?.message || response.status}`);
  }

  const data = await response.json();

  return data.value
    .filter(e => !e.isCancelled)
    .map(e => ({
      id: e.id,
      title: e.subject,
      start: e.start.dateTime,
      end: e.end.dateTime,
      allDay: e.isAllDay,
      location: e.location?.displayName || null,
      organizer: e.organizer?.emailAddress?.name || null,
      showAs: e.showAs, // free, tentative, busy, oof, workingElsewhere
      source: 'outlook'
    }));
}
```

### Ajout dans src/connectors/google-calendar.js

```javascript
/**
 * Lire les événements Google Calendar sur une plage
 */
export async function getGoogleEvents({ startDate, endDate }) {
  const result = await calendar.events.list({
    calendarId: 'primary',
    timeMin: new Date(startDate).toISOString(),
    timeMax: new Date(endDate).toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 50,
    timeZone: 'Europe/Paris'
  });

  return (result.data.items || [])
    .filter(e => e.status !== 'cancelled')
    .map(e => ({
      id: e.id,
      title: e.summary || 'Sans titre',
      start: e.start.dateTime || e.start.date,
      end: e.end.dateTime || e.end.date,
      allDay: !!e.start.date,
      location: e.location || null,
      organizer: e.organizer?.displayName || null,
      description: e.description?.substring(0, 100) || null,
      source: 'google'
    }));
}
```

### Modification de src/llm/executor.js

```javascript
import { getOutlookEvents } from '../connectors/msgraph-calendar.js';
import { getGoogleEvents } from '../connectors/google-calendar.js';
import dayjs from 'dayjs';

// Dans executeSingleTool() :

case 'read_calendar': {
  // Résoudre la plage temporelle
  let startDate, endDate;
  const today = dayjs().startOf('day');

  switch (params.range) {
    case 'today':
      startDate = today.toISOString();
      endDate = today.endOf('day').toISOString();
      break;
    case 'tomorrow':
      startDate = today.add(1, 'day').toISOString();
      endDate = today.add(1, 'day').endOf('day').toISOString();
      break;
    case 'week':
      startDate = today.toISOString();
      endDate = today.add(7, 'day').endOf('day').toISOString();
      break;
    case 'custom':
      startDate = params.start_date || today.toISOString();
      endDate = params.end_date || today.add(1, 'day').endOf('day').toISOString();
      break;
    default:
      startDate = today.toISOString();
      endDate = today.endOf('day').toISOString();
  }

  const allEvents = [];

  if (params.domain === 'pro' || params.domain === 'all') {
    try {
      const outlookEvents = await getOutlookEvents({ startDate, endDate });
      allEvents.push(...outlookEvents);
    } catch (err) {
      console.error('[CALENDAR] Outlook read error:', err.message);
    }
  }

  if (params.domain === 'perso' || params.domain === 'all') {
    try {
      const googleEvents = await getGoogleEvents({ startDate, endDate });
      allEvents.push(...googleEvents);
    } catch (err) {
      console.error('[CALENDAR] Google read error:', err.message);
    }
  }

  // Trier par date de début
  allEvents.sort((a, b) => new Date(a.start) - new Date(b.start));

  return {
    success: true,
    count: allEvents.length,
    range: { start: startDate, end: endDate },
    events: allEvents
  };
}
```

## Exemples de boucles agentic

### Consultation simple
```
Nico : "J'ai quoi aujourd'hui ?"

Tour 1 → read_calendar(domain=all, range=today)
Résultat : 4 événements

Réponse :
📅 *Programme du jour*

🕐 09:00 - 09:30 : Appel Pomona 📎 Outlook
🕐 11:00 - 12:00 : Réunion équipe cuisine 📎 Outlook
🕐 14:00 - 14:30 : RDV dentiste 📎 Google
🕐 16:00 - 16:30 : Appel Marie planning 📎 Outlook

⏰ Créneau libre : 09:30-11:00, 12:00-14:00, 14:30-16:00
```

### Planification intelligente (multi-tours)
```
Nico : "Place un appel avec Transgourmet cette semaine"

Tour 1 → read_calendar(domain=pro, range=week)
Résultat : agenda de la semaine avec créneaux occupés

Tour 2 → LLM analyse les créneaux libres :
"Tu es libre :
- Mardi 10h-12h
- Mercredi 9h-10h
- Jeudi 14h-17h
Je propose mardi 10h (30 min) ?"

Tour 3 (si Nico dit oui) → create_event(title="Appel Transgourmet", date=mardi, time=10:00, domain=pro)
```

### Vérification de conflit
```
Nico : "RDV kiné jeudi 15h"

Tour 1 → read_calendar(domain=all, range=custom, start=jeudi, end=jeudi)
Résultat : "Appel Marie planning 15:00-15:30" déjà prévu

Tour 2 → LLM détecte le conflit :
"⚠️ Tu as déjà 'Appel Marie planning' jeudi à 15h (Outlook).
Tu veux :
1. Décaler le kiné à 16h ?
2. Décaler l'appel Marie ?
3. Créer quand même ?"
```

## Test de validation

```bash
docker compose up -d --build

# Test 1 : Programme du jour
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Qu est-ce que j ai aujourd hui ?","userId":"nico","timestamp":"2025-06-15T08:00:00"}'
# → read_calendar(domain=all, range=today)
# → Liste des événements Outlook + Google fusionnés

# Test 2 : Disponibilité de la semaine
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Je suis libre quand cette semaine ?","userId":"nico","timestamp":"2025-06-15T08:00:00"}'
# → read_calendar(domain=all, range=week)
# → Créneaux libres identifiés

# Test 3 : Planification intelligente (boucle agentic)
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Place un appel Pomona quand je suis libre cette semaine","userId":"nico","timestamp":"2025-06-15T08:00:00"}'
# → Tour 1: read_calendar → Tour 2: proposition de créneau

# Test 4 : Agenda de demain
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"C est quoi le programme demain ?","userId":"nico","timestamp":"2025-06-15T18:00:00"}'
# → read_calendar(domain=all, range=tomorrow)
```

## Ce que la séquence suivante attend
- `read_calendar` lit depuis Outlook (pro) et Google Calendar (perso)
- Les événements sont fusionnés et triés chronologiquement
- Le LLM peut planifier intelligemment en vérifiant les disponibilités
- Les conflits sont détectés et signalés
- Le briefing du matin (séquence 20) pourra utiliser ce tool
