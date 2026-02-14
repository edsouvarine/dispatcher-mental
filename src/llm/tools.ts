export const tools = [
  {
    name: "create_task",
    description: "Créer une tâche/todo",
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
    description: "Créer un événement dans le calendrier",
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
    description: "Créer un brouillon de mail",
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
    description: "Sauvegarder une note ou idée",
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
    description: "Demander une clarification quand le message est trop ambigu",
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
    description: "Programmer un rappel futur",
    input_schema: {
      type: "object",
      properties: {
        message: { type: "string", description: "Message du rappel" },
        when: { type: "string", description: "Quand envoyer (format YYYY-MM-DDTHH:MM ou expression relative)" },
        context: { type: "string", description: "Contexte du rappel" }
      },
      required: ["message", "when"]
    }
  }
];
