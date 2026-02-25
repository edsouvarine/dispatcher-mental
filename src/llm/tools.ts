export const tools = [
  {
    name: "create_task",
    description: "Créer une tâche dans le Journal Airtable (pro). Pour les tâches perso, utiliser add_to_notion (base objectifs ou inbox).",
    input_schema: {
      type: "object",
      properties: {
        titre: { type: "string", description: "Titre de la tâche" },
        categorie: {
          type: "string",
          enum: ["Maintenant", "Prochaines commandes", "Administratif", "application", "Evenement", "Agents", "Commandes", "Materiel", "ST", "Véhicule", "Portage", "Recettes"],
          description: "Catégorie métier : Maintenant=urgent immédiat, Commandes=commandes en cours, Prochaines commandes=à venir, Agents=RH/personnel, Portage=service portage repas, Administratif=papiers/dossiers, Materiel=équipements, Véhicule=véhicule, ST=sous-traitant, Evenement=événement, application=logiciel/app, Recettes=menus/recettes"
        },
        priorite: {
          type: "string",
          enum: ["normal", "prioritaire", "top"],
          description: "normal → '0 A faire', prioritaire → 'PRIORITAIRE', top → 'Top 1'"
        },
        deadline: { type: "string", description: "Date d'échéance au format YYYY-MM-DDTHH:MM:SS ou YYYY-MM-DD" },
        contenu: { type: "string", description: "Détails, description ou notes sur la tâche" },
        contact_name: { type: "string", description: "Nom d'un contact lié (cherché dans le Carnet d'adresses)" },
        perso: { type: "boolean", description: "true si la tâche est perso (maison, famille, santé) — coche le champ Perso dans Airtable" }
      },
      required: ["titre"]
    }
  },
  {
    name: "create_event",
    description: "Créer un RDV/événement. Pro → enregistrement Airtable Journal + événement Outlook (double entrée, confirmation requise). Perso → Google Calendar directement.",
    input_schema: {
      type: "object",
      properties: {
        titre: { type: "string", description: "Titre du RDV ou événement" },
        rdv_start: { type: "string", description: "Date et heure de début au format YYYY-MM-DDTHH:MM:SS" },
        rdv_end: { type: "string", description: "Date et heure de fin (défaut : +1h)" },
        domain: { type: "string", enum: ["pro", "perso"], description: "pro → Airtable+Outlook (avec confirmation), perso → Google Calendar" },
        contact_name: { type: "string", description: "Nom du contact invité (optionnel, cherché dans le Carnet d'adresses)" },
        contenu: { type: "string", description: "Détails ou ordre du jour" }
      },
      required: ["titre", "rdv_start", "domain"]
    }
  },
  {
    name: "draft_email",
    description: "Rédiger un brouillon de mail et le soumettre à validation sur Telegram avant envoi. Le brouillon est créé dans Airtable Journal, puis présenté avec boutons Envoyer/Annuler. L'envoi via Outlook se fait uniquement après confirmation.",
    input_schema: {
      type: "object",
      properties: {
        sujet: { type: "string", description: "Objet du mail" },
        contenu: { type: "string", description: "Corps complet du mail rédigé" },
        contact_name: { type: "string", description: "Nom du destinataire (cherché dans le Carnet d'adresses)" },
        urgence: { type: "string", enum: ["urgent", "normal"], description: "Niveau d'urgence" }
      },
      required: ["sujet", "contenu", "contact_name"]
    }
  },
  {
    name: "save_note",
    description: "Sauvegarder une note ou idée. Pro → Notion inbox. Perso → Notion (inbox/idees/journal selon la nature).",
    input_schema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Contenu de la note" },
        category: { type: "string", enum: ["idee", "reflexion", "reference", "projet"], description: "Catégorie" },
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
    name: "get_project_brief",
    description: "Lire le brief d'un projet depuis Notion. Retourne le contexte, les notes et l'historique. Utiliser avant de travailler sur un projet, ou quand le message mentionne un projet et qu'on a besoin de contexte.",
    input_schema: {
      type: "object",
      properties: {
        project_name: {
          type: "string",
          description: "Nom du projet (ex: 'Mutualia', 'Maison', 'Portage repas'). Recherche par correspondance de nom."
        }
      },
      required: ["project_name"]
    }
  },
  {
    name: "update_project_page",
    description: "Ajouter une note, action ou information dans la page Notion d'un projet. Utiliser pour tracer une décision, enregistrer un résultat, noter une info importante liée à un projet.",
    input_schema: {
      type: "object",
      properties: {
        project_name: {
          type: "string",
          description: "Nom du projet cible"
        },
        content: {
          type: "string",
          description: "Contenu à ajouter (note, action effectuée, information)"
        },
        type: {
          type: "string",
          enum: ["note", "action", "info"],
          description: "Type d'entrée : note = note générale, action = action effectuée, info = information clé"
        }
      },
      required: ["project_name", "content"]
    }
  },
  {
    name: "find_related",
    description: "Retrouver des messages passés sémantiquement similaires à une requête. Utiliser quand le contexte actuel évoque un sujet récurrent, pour détecter des patterns ou retrouver une information mentionnée il y a plusieurs jours.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Texte de recherche (question, sujet, description de ce qu'on cherche)"
        },
        limit: {
          type: "integer",
          description: "Nombre max de résultats (défaut 3, max 5)"
        }
      },
      required: ["query"]
    }
  },
  {
    name: "read_tasks",
    description: "Lire les tâches du Journal Airtable (pro). Utiliser pour : voir ce qui est en cours, vérifier les retards, faire un point par catégorie, préparer un briefing.",
    input_schema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["pending", "overdue", "today", "categorie", "all"],
          description: "pending = non terminées, overdue = deadline dépassée, today = deadline aujourd'hui, categorie = filtrer par catégorie, all = toutes"
        },
        categorie: {
          type: "string",
          description: "Catégorie à filtrer (nécessaire si filter=categorie). Ex: Commandes, Portage, Agents"
        },
        limit: {
          type: "integer",
          description: "Nombre max de tâches (défaut 15)"
        }
      },
      required: ["filter"]
    }
  },
  {
    name: "update_task",
    description: "Mettre à jour une tâche du Journal. Utiliser quand Nico dit 'c'est fait', 'reporte à...', 'c'est devenu urgent'. Fournir task_id OU title_search.",
    input_schema: {
      type: "object",
      properties: {
        task_id: {
          type: "string",
          description: "ID Airtable de la tâche (récupéré via read_tasks)"
        },
        title_search: {
          type: "string",
          description: "Si pas d'ID, recherche par titre (match partiel)"
        },
        updates: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["0 A faire", "1 Suivi", "3 Fait", "PRIORITAIRE", "Top 1"],
              description: "Nouveau statut. '3 Fait' + realise=true pour marquer terminé."
            },
            categorie: {
              type: "string",
              enum: ["Maintenant", "Prochaines commandes", "Administratif", "application", "Evenement", "Agents", "Commandes", "Materiel", "ST", "Véhicule", "Portage", "Recettes"]
            },
            deadline: { type: "string", description: "Nouvelle deadline YYYY-MM-DDTHH:MM:SS" },
            contenu:  { type: "string", description: "Mise à jour du contenu/notes" },
            realise:  { type: "boolean", description: "true pour cocher 'réalisé'" }
          }
        }
      },
      required: ["updates"]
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
  },
  {
    name: "read_emails",
    description: "Lire les mails récents ou non lus. Pro → Outlook, Perso → Gmail. Utiliser pour trier la boîte, vérifier ce qui attend une réponse, ou faire un point sur les mails.",
    input_schema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          enum: ["pro", "perso"],
          description: "pro → Outlook, perso → Gmail"
        },
        filter: {
          type: "string",
          enum: ["unread", "recent", "flagged", "from_contact"],
          description: "unread = non lus, recent = dernières 24h, flagged = marqués importants, from_contact = d'un expéditeur précis"
        },
        from: {
          type: "string",
          description: "Filtrer par expéditeur (nécessaire si filter=from_contact)"
        },
        limit: {
          type: "integer",
          description: "Nombre max de mails à récupérer (défaut 10, max 20)"
        }
      },
      required: ["domain", "filter"]
    }
  },
  {
    name: "search_emails",
    description: "Chercher un mail spécifique par mots-clés dans le sujet, le contenu ou l'expéditeur. Utiliser quand le message fait référence à un mail précis ('le mail de Pomona', 'la facture de...').",
    input_schema: {
      type: "object",
      properties: {
        domain: {
          type: "string",
          enum: ["pro", "perso"],
          description: "pro → Outlook, perso → Gmail"
        },
        query: {
          type: "string",
          description: "Termes de recherche (sujet, contenu, expéditeur)"
        },
        limit: {
          type: "integer",
          description: "Nombre max de résultats (défaut 5)"
        }
      },
      required: ["domain", "query"]
    }
  },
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
];

// ==================== TOOLS COWORK (Mode avancé) ====================

/**
 * Tools filesystem — disponibles uniquement en mode cowork
 * Permettent la lecture/écriture de fichiers dans des répertoires sandboxés
 */
export const filesystemTools = [
  {
    name: "list_files",
    description: "Lister les fichiers dans un répertoire de travail autorisé (workspace, exports, uploads). Affiche nom, type, taille et date de modification.",
    input_schema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Chemin du répertoire. Ex: /app/data/workspace ou /app/data/workspace/projets"
        }
      },
      required: ["path"]
    }
  },
  {
    name: "read_file",
    description: "Lire le contenu d'un fichier texte dans la zone de travail. Max 500Ko. Pour les fichiers trop grands, le contenu sera tronqué avec un avertissement.",
    input_schema: {
      type: "object",
      properties: {
        path: { 
          type: "string", 
          description: "Chemin complet du fichier à lire (ex: /app/data/workspace/mon-fichier.txt)" 
        }
      },
      required: ["path"]
    }
  },
  {
    name: "write_file",
    description: "Écrire ou modifier un fichier dans workspace ou exports. Utiliser pour créer des rapports, résumés, exports. Mode append permet d'ajouter à la fin.",
    input_schema: {
      type: "object",
      properties: {
        path: { 
          type: "string", 
          description: "Chemin du fichier (dans /app/data/workspace/ ou /app/data/exports/)" 
        },
        content: { 
          type: "string", 
          description: "Contenu à écrire dans le fichier" 
        },
        mode: { 
          type: "string", 
          enum: ["overwrite", "append"], 
          description: "overwrite = remplace tout, append = ajoute à la fin" 
        }
      },
      required: ["path", "content"]
    }
  }
];

/**
 * Tools MCP — disponibles uniquement en mode cowork
 * Nécessitent la configuration des serveurs MCP
 */
export const mcpTools = [
  {
    name: "mcp_search_web",
    description: "Rechercher sur le web via Brave Search (MCP). Utiliser pour des infos récentes, actualités, prix, réglementations, fournisseurs. Les résultats incluent titre, URL et description.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Requête de recherche. Être précis pour des résultats pertinents."
        },
        count: {
          type: "number",
          description: "Nombre de résultats (1-20, défaut 10)"
        }
      },
      required: ["query"]
    }
  },
  {
    name: "mcp_sequential_thinking",
    description: "Décomposer un problème complexe en étapes séquentielles (MCP). Utile pour les analyses multi-étapes, la planification, le raisonnement structuré. Penser à voix haute étape par étape.",
    input_schema: {
      type: "object",
      properties: {
        thought: {
          type: "string",
          description: "La pensée/étape actuelle dans le raisonnement"
        },
        nextThoughtNeeded: {
          type: "boolean",
          description: "true s'il faut continuer le raisonnement, false si c'est la dernière étape"
        },
        thoughtNumber: {
          type: "number",
          description: "Numéro de cette pensée (commence à 1)"
        },
        totalThoughts: {
          type: "number",
          description: "Nombre total de pensées estimé (peut être révisé)"
        }
      },
      required: ["thought", "nextThoughtNeeded", "thoughtNumber", "totalThoughts"]
    }
  }
];

/**
 * Tous les tools disponibles en mode cowork (tools telegram + filesystem + MCP)
 * Utilisé par le cowork-executor pour les tâches complexes
 */
export const allCoworkTools = [
  ...tools,
  ...filesystemTools,
  ...mcpTools
];
