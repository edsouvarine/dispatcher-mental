export const tools = [
  {
    name: "create_task",
    description: "Créer une tâche personnelle dans la Todo list Notion.",
    input_schema: {
      type: "object",
      properties: {
        titre: { type: "string", description: "Titre de la tâche" },
        priorite: {
          type: "string",
          enum: ["normal", "prioritaire", "top"],
          description: "normal → 'À faire', prioritaire → 'Prioritaire', top → 'Top 1'"
        },
        deadline: { type: "string", description: "Date d'échéance au format YYYY-MM-DD" },
        contenu: { type: "string", description: "Détails ou notes sur la tâche" },
        categorie: { type: "string", description: "Catégorie libre (ex: maison, santé, finances, admin)" }
      },
      required: ["titre"]
    }
  },
  {
    name: "create_event",
    description: "Créer un RDV ou événement dans Google Calendar.",
    input_schema: {
      type: "object",
      properties: {
        titre: { type: "string", description: "Titre du RDV ou événement" },
        rdv_start: { type: "string", description: "Date et heure de début au format YYYY-MM-DDTHH:MM:SS" },
        rdv_end: { type: "string", description: "Date et heure de fin (défaut : +1h)" },
        contenu: { type: "string", description: "Détails ou ordre du jour" }
      },
      required: ["titre", "rdv_start"]
    }
  },
  {
    name: "draft_email",
    description: "Créer un brouillon de mail dans Gmail. Une confirmation est envoyée sur Telegram.",
    input_schema: {
      type: "object",
      properties: {
        sujet: { type: "string", description: "Objet du mail" },
        contenu: { type: "string", description: "Corps complet du mail rédigé" },
        destinataire: { type: "string", description: "Adresse email ou nom du destinataire" },
        urgence: { type: "string", enum: ["urgent", "normal"], description: "Niveau d'urgence" }
      },
      required: ["sujet", "contenu"]
    }
  },
  {
    name: "save_note",
    description: "Sauvegarder une note ou idée dans Notion (inbox par défaut, idees pour les idées).",
    input_schema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Contenu de la note" },
        category: { type: "string", enum: ["idee", "reflexion", "reference", "projet"], description: "Catégorie" },
        linked_project: { type: "string", description: "Projet lié si pertinent" }
      },
      required: ["content"]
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
    description: "Ajouter du contenu dans Notion (second cerveau perso) : idée, réflexion, élément de liste, fiche de connaissance. Utiliser pour tout contenu qui mérite d'être structuré et retrouvé plus tard.",
    input_schema: {
      type: "object",
      properties: {
        database: {
          type: "string",
          enum: ["inbox", "idees", "lectures", "objectifs", "courses", "sante"],
          description: "Base Notion cible. inbox = captures rapides, idees = idées à explorer, lectures = articles/livres/podcasts, objectifs = objectifs et suivi, courses = liste de courses, sante = rdv et notes santé"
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
          enum: ["inbox", "idees", "lectures", "objectifs", "courses", "sante", "all"],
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
    description: "Lire les tâches de la Todo Notion personnelle. Utiliser pour : voir ce qui est en cours, vérifier les retards, faire un bilan.",
    input_schema: {
      type: "object",
      properties: {
        filter: {
          type: "string",
          enum: ["pending", "overdue", "today", "all"],
          description: "pending = non terminées, overdue = deadline dépassée, today = deadline aujourd'hui, all = toutes"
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
    description: "Mettre à jour une tâche de la Todo Notion. Fournir task_id (ID Notion) OU title_search.",
    input_schema: {
      type: "object",
      properties: {
        task_id: {
          type: "string",
          description: "ID Notion de la tâche (récupéré via read_tasks)"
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
              enum: ["À faire", "Prioritaire", "Top 1", "Suivi", "Archivé"],
              description: "Nouveau statut. 'Archivé' pour marquer terminé."
            },
            deadline: { type: "string", description: "Nouvelle deadline YYYY-MM-DD" },
            contenu:  { type: "string", description: "Mise à jour du contenu/notes" },
            categorie: { type: "string", description: "Nouvelle catégorie" }
          }
        }
      },
      required: ["updates"]
    }
  },
  {
    name: "execute_script",
    description: "Créer et exécuter un script Python ou JavaScript dans un environnement sécurisé (sandbox Docker). Utilise ce tool pour : analyses de données complexes, exports personnalisés, croisements d'informations, rapports sur mesure, statistiques, web scraping. Le script a accès en lecture seule à Airtable et SQLite. Pour du web scraping sur des sites JavaScript (ex: Airbnb), utiliser Playwright Python : 'from playwright.sync_api import sync_playwright' — Chromium est disponible automatiquement, aucune installation requise. Timeout max 120s.",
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
          description: "Timeout en secondes (défaut 60, max 120)"
        },
        background: {
          type: "boolean",
          description: "Si true, le script tourne en arrière-plan sans bloquer le dispatcher. Le résultat est envoyé dans le groupe sandbox Telegram quand c'est fini. Utiliser pour les missions longues (scraping, exports lourds, Playwright). Ne pas utiliser si tu as besoin du résultat pour la suite du raisonnement."
        }
      },
      required: ["language", "code", "description"]
    }
  },
  {
    name: "check_sandbox_requirements",
    description: "Analyser les prérequis d'une mission sandbox AVANT de la lancer. Vérifie que les packages Python, sources de données et variables d'environnement nécessaires sont disponibles. Si quelque chose manque, envoie un message Telegram à l'utilisateur pour demander les éléments manquants et bloque la mission. À utiliser systématiquement avant execute_script pour toute mission non triviale.",
    input_schema: {
      type: "object",
      properties: {
        mission: {
          type: "string",
          description: "Description claire de la mission à accomplir"
        },
        required_packages: {
          type: "array",
          items: { type: "string" },
          description: "Packages Python/Node nécessaires. Ex: ['playwright', 'pandas', 'opencv-python', 'pillow']"
        },
        required_data: {
          type: "array",
          items: { type: "string" },
          description: "Sources de données nécessaires. Valeurs possibles: 'airtable', 'sqlite', 'notion_todo', 'notion_inbox', 'notion_idees'"
        },
        required_secrets: {
          type: "array",
          items: { type: "string" },
          description: "Variables d'environnement / API keys nécessaires. Ex: ['GOOGLE_MAPS_API_KEY', 'OPENAI_API_KEY', 'AWS_ACCESS_KEY']"
        }
      },
      required: ["mission"]
    }
  },
  {
    name: "read_emails",
    description: "Lire les mails Gmail récents ou non lus.",
    input_schema: {
      type: "object",
      properties: {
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
      required: ["filter"]
    }
  },
  {
    name: "search_emails",
    description: "Chercher un mail dans Gmail par mots-clés (sujet, contenu, expéditeur).",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Termes de recherche (sujet, contenu, expéditeur)"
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
    name: "read_calendar",
    description: "Consulter Google Calendar. Voir le programme du jour/semaine, vérifier les disponibilités.",
    input_schema: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "tomorrow", "week", "custom"],
          description: "today = aujourd'hui, tomorrow = demain, week = 7 prochains jours, custom = dates personnalisées"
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
      required: ["range"]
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
    name: "fill_pdf_form",
    description: "Remplir un formulaire PDF (CERFA ou autre) avec des données Notion. Télécharge le PDF depuis Notion, mappe intelligemment les données sur les champs, génère le PDF rempli. Outil optimisé pour les CERFA administratifs français.",
    input_schema: {
      type: "object",
      properties: {
        pdf_notion_block_id: {
          type: "string",
          description: "ID du block Notion contenant le fichier PDF source"
        },
        data_notion_page_id: {
          type: "string",
          description: "ID de la page Notion contenant les données à injecter"
        },
        output_path: {
          type: "string",
          description: "Chemin de sortie du PDF rempli (ex: /tmp/cerfa_rempli.pdf)"
        },
        context: {
          type: "string",
          description: "Contexte supplémentaire pour guider le remplissage (ex: 'demande APA pour personne âgée dépendante')"
        }
      },
      required: ["pdf_notion_block_id", "data_notion_page_id", "output_path"]
    }
  },
  {
    name: "list_scripts",
    description: "Lister les scripts Python/JS sauvegardés dans la bibliothèque sandbox (via save_as). Permet de réutiliser des scripts existants sans les réécrire.",
    input_schema: {
      type: "object",
      properties: {},
      required: []
    }
  },
  {
    name: "run_script",
    description: "Exécuter un script sauvegardé dans la bibliothèque sandbox par son nom. Économise des tokens en réutilisant un script existant plutôt que de le réécrire.",
    input_schema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Nom du script à exécuter (tel que sauvegardé avec save_as)"
        },
        env_overrides: {
          type: "object",
          description: "Variables d'environnement supplémentaires à passer au script (optionnel)"
        }
      },
      required: ["name"]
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
