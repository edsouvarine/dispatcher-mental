export const tools = [
  {
    name: "create_task",
    description: "Créer une tâche/todo. Pro → Airtable, Perso → Notion ou Airtable.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Titre de la tâche" },
        project: { type: "string", description: "Projet lié si identifié" },
        priority: { type: "string", enum: ["haute", "moyenne", "basse"], description: "Priorité" },
        due_date: { type: "string", description: "Date d'échéance au format YYYY-MM-DD" },
        domain: { type: "string", enum: ["pro", "perso"], description: "Domaine pro ou perso" }
      },
      required: ["title", "domain"]
    }
  },
  {
    name: "create_event",
    description: "Créer un événement dans le calendrier. Pro → Outlook, Perso → Google Calendar.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Titre de l'événement" },
        date: { type: "string", description: "Date au format YYYY-MM-DD" },
        time: { type: "string", description: "Heure au format HH:MM (défaut 10:00)" },
        duration_minutes: { type: "integer", description: "Durée en minutes (défaut 30)" },
        type: { type: "string", enum: ["rdv", "appel", "rappel", "deadline"] },
        domain: { type: "string", enum: ["pro", "perso"], description: "pro → Outlook, perso → Google Calendar" }
      },
      required: ["title", "date", "domain"]
    }
  },
  {
    name: "draft_email",
    description: "Créer un brouillon de mail. Pro → Outlook, Perso → Gmail. Jamais envoyé automatiquement.",
    input_schema: {
      type: "object",
      properties: {
        to: { type: "string", description: "Destinataire" },
        subject: { type: "string", description: "Objet du mail" },
        body_instructions: { type: "string", description: "Instructions pour le contenu du mail" },
        urgency: { type: "string", enum: ["urgent", "normal", "quand_possible"] },
        domain: { type: "string", enum: ["pro", "perso"], description: "pro → Outlook, perso → Gmail" }
      },
      required: ["to", "subject", "domain"]
    }
  },
  {
    name: "save_note",
    description: "Sauvegarder une note ou idée courte. Pro → Airtable, Perso → Notion Inbox.",
    input_schema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Contenu de la note" },
        category: { type: "string", enum: ["idee", "reflexion", "reference", "projet"], description: "Catégorie de la note" },
        domain: { type: "string", enum: ["pro", "perso"], description: "Domaine pro ou perso" },
        linked_project: { type: "string", description: "Projet lié si pertinent" }
      },
      required: ["content", "domain"]
    }
  },
  {
    name: "link_to_project",
    description: "Associer un élément à un projet existant",
    input_schema: {
      type: "object",
      properties: {
        item_description: { type: "string", description: "Description de l'élément à lier" },
        project_name: { type: "string", description: "Nom du projet" },
        relationship: { type: "string", description: "Nature du lien" }
      },
      required: ["item_description", "project_name"]
    }
  },
  {
    name: "ask_clarification",
    description: "Demander une clarification quand le message est trop ambigu pour agir",
    input_schema: {
      type: "object",
      properties: {
        question: { type: "string", description: "Question à poser" },
        options: { type: "array", items: { type: "string" }, description: "Options suggérées" }
      },
      required: ["question"]
    }
  },
  {
    name: "set_reminder",
    description: "Programmer un rappel futur envoyé sur Telegram",
    input_schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "Message du rappel" },
        when: { type: "string", description: "Quand envoyer (format YYYY-MM-DDTHH:MM ou expression relative)" },
        context: { type: "string", description: "Contexte du rappel" }
      },
      required: ["message", "when"]
    }
  },
  {
    name: "create_project",
    description: "Créer un nouveau projet quand un sujet récurrent émerge (3+ messages sur le même thème)",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nom du projet" },
        domain: { type: "string", enum: ["pro", "perso"], description: "Domaine pro ou perso" },
        description: { type: "string", description: "Description courte du projet" },
        keywords: {
          type: "array",
          items: { type: "string" },
          description: "Mots-clés pour détecter les messages liés à ce projet"
        }
      },
      required: ["name", "domain"]
    }
  },
  {
    name: "add_to_notion",
    description: "Ajouter du contenu dans Notion (second cerveau perso) : idée, réflexion, entrée de journal, élément de liste, fiche de connaissance. Utiliser pour tout contenu perso qui mérite d'être structuré et retrouvé plus tard.",
    input_schema: {
      type: "object",
      properties: {
        database: {
          type: "string",
          enum: ["inbox", "journal", "idees", "lectures", "objectifs", "courses", "sante"],
          description: "Base Notion cible. inbox = captures rapides, journal = réflexions du jour, idees = idées à explorer, lectures = articles/livres/podcasts, objectifs = objectifs et suivi, courses = liste de courses, sante = rdv et notes santé"
        },
        title: { type: "string", description: "Titre de l'entrée" },
        content: { type: "string", description: "Contenu détaillé (supporte le markdown)" },
        tags: {
          type: "array",
          items: { type: "string" },
          description: "Tags pour retrouver l'entrée plus tard"
        },
        priority: {
          type: "string",
          enum: ["haute", "moyenne", "basse"],
          description: "Priorité si pertinent"
        }
      },
      required: ["database", "title"]
    }
  },
  {
    name: "search_notion",
    description: "Chercher dans Notion : retrouver une note, une idée, un objectif, une entrée passée. Utiliser quand le message fait référence à quelque chose potentiellement stocké dans Notion, ou quand il faut retrouver une information avant d'agir.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Termes de recherche" },
        database: {
          type: "string",
          enum: ["inbox", "journal", "idees", "lectures", "objectifs", "courses", "sante", "all"],
          description: "Où chercher (all = toutes les bases). Défaut: all"
        },
        limit: {
          type: "integer",
          description: "Nombre max de résultats (défaut 5)"
        }
      },
      required: ["query"]
    }
  },
  {
    name: "read_tasks",
    description: "Lire les tâches existantes. Pro → Airtable, Perso → Notion. Utiliser pour : voir ce qui est en cours, vérifier les retards, faire un point sur un projet, préparer un briefing.",
    input_schema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          enum: ["pro", "perso", "all"],
          description: "pro → Airtable, perso → Notion, all → les deux"
        },
        filter: {
          type: "string",
          enum: ["pending", "overdue", "today", "project", "all"],
          description: "pending = à faire + en cours, overdue = deadline dépassée, today = deadline aujourd'hui, project = filtre par projet, all = toutes les tâches actives"
        },
        project: {
          type: "string",
          description: "Nom du projet (nécessaire si filter=project)"
        },
        limit: {
          type: "integer",
          description: "Nombre max de tâches (défaut 15)"
        }
      },
      required: ["domain", "filter"]
    }
  },
  {
    name: "update_task",
    description: "Mettre à jour une tâche existante : statut, priorité, deadline, projet. Utiliser quand Nico dit 'c'est fait', 'reporte à...', 'c'est devenu urgent'. Si pas d'ID connu, utiliser title_search pour trouver la tâche.",
    input_schema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          enum: ["pro", "perso"],
          description: "pro → Airtable, perso → Notion"
        },
        task_id: {
          type: "string",
          description: "ID de la tâche à modifier (récupéré via read_tasks)"
        },
        title_search: {
          type: "string",
          description: "Si pas d'ID, recherche par titre (match partiel)"
        },
        updates: {
          type: "object",
          properties: {
            status:   { type: "string", enum: ["à faire", "en cours", "fait"] },
            priority: { type: "string", enum: ["haute", "moyenne", "basse"] },
            due_date: { type: "string", description: "Nouvelle deadline YYYY-MM-DD" },
            project:  { type: "string", description: "Nouveau projet lié" }
          }
        }
      },
      required: ["domain", "updates"]
    }
  },
  {
    name: "archive_item",
    description: "Archiver une tâche ou note Airtable au lieu de la supprimer. Utiliser quand le travail est fait ou l'info obsolète. Ne jamais supprimer — toujours archiver.",
    input_schema: {
      type: "object",
      properties: {
        record_id: { type: "string", description: "ID Airtable de l'enregistrement" },
        table: { type: "string", enum: ["Todo", "Notes"], description: "Table concernée" }
      },
      required: ["record_id", "table"]
    }
  },
  {
    name: "update_task_status",
    description: "Changer le statut d'une tâche Airtable. Cycle normal : 'à faire' → 'en cours' → 'fait'. Après 'fait', utiliser archive_item.",
    input_schema: {
      type: "object",
      properties: {
        record_id: { type: "string", description: "ID Airtable de la tâche" },
        statut: { type: "string", enum: ["à faire", "en cours", "fait"] }
      },
      required: ["record_id", "statut"]
    }
  },
  {
    name: "execute_script",
    description: "Créer et exécuter un script Python ou JavaScript dans un environnement sécurisé (sandbox Docker). Utilise ce tool pour : analyses de données complexes, exports personnalisés, croisements d'informations, rapports sur mesure, statistiques. Le script a accès en lecture seule à Airtable et SQLite. Timeout max 120s.",
    input_schema: {
      type: "object",
      properties: {
        language: { 
          type: "string", 
          enum: ["python", "javascript"],
          description: "Langage du script. Préfère python pour l'analyse de données (pandas disponible)" 
        },
        code: { 
          type: "string", 
          description: "Code source complet du script. Pour Python : utilise 'print()' pour le résultat. Pour JS : utilise 'console.log()'. Variables d'environnement disponibles : AIRTABLE_API_KEY, AIRTABLE_BASE_ID, SQLITE_PATH, NOTION_API_KEY" 
        },
        description: { 
          type: "string", 
          description: "Ce que fait ce script (pour traçabilité et debug)" 
        },
        save_as: { 
          type: "string", 
          description: "Nom pour sauvegarder le script (optionnel, pour réutilisation future). Ex: 'stats-hebdo', 'export-beneficiaires'" 
        },
        timeout_seconds: {
          type: "integer",
          description: "Timeout en secondes (défaut 30, max 120)"
        }
      },
      required: ["language", "code", "description"]
    }
  }
];
