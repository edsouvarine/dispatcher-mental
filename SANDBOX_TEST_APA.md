# Test Mission APA — Dispatcher Mental Sandbox
Date : 2026-02-28
Dernière mise à jour : 2026-02-28
Statut global : **INFRASTRUCTURE DÉBLOQUÉE** — 3/7 blocages techniques résolus, 4 restants (données / permissions)

---

## Résumé exécutif

La mission a permis d'identifier 7 blocages initiaux. Deux corrections ont été
appliquées sur l'infrastructure du sandbox : les libs PDF (pypdf, reportlab, pdfrw)
sont maintenant disponibles dans le container Python, et notion_helpers.py est copié
dans le build context avec les NOTION_DB_* injectés comme variables d'environnement.
Gmail et Google Calendar sont pleinement opérationnels (compte nicolas.hervoche@gmail.com,
4 725 messages, Calendar accessible). Les 4 blocages restants relèvent exclusivement
de données manquantes côté utilisateur (page_id Notion, template PDF APA) ou de
permissions non accordées (MS Graph, SMTP).

---

## Carte des blocages

| ID | Étape | Type | Niveau | Description | Statut | Contournement |
|----|-------|------|--------|-------------|--------|---------------|
| BLOCAGE_01 | Notion — Fetch data | [TECHNIQUE] | ~~[BLOQUANT]~~ | NOTION_API_KEY était déjà injecté (ligne 92, createContainer). NOTION_DB_* manquaient et notion_helpers.py n'était pas copié dans le build context | **RÉSOLU** — executor.ts corrigé : NOTION_DB_* ajoutés à Env[], notion_helpers.py copié dans runDir avant buildImage | — |
| BLOCAGE_02 | Notion — Fetch data | [DONNÉE MANQUANTE] | [BLOQUANT] | Aucun `page_id` Notion spécifié pour les données APA — les NOTION_DB_* sont des bases, pas des pages de formulaire | **OUVERT** | L'utilisateur doit fournir l'URL ou l'ID de la page contenant les données APA |
| BLOCAGE_03 | PDF — Remplissage | [OUTIL ABSENT] | ~~[BLOQUANT]~~ | Aucune librairie PDF dans le sandbox Python — Dockerfile installait uniquement requests, pandas, python-dateutil | **RÉSOLU** — python.Dockerfile mis à jour : pypdf, reportlab, pdfrw ajoutés + COPY notion_helpers.py | — |
| BLOCAGE_04 | PDF — Remplissage | [DONNÉE MANQUANTE] | [BLOQUANT] | Aucun template PDF APA dans le projet (data/, workspace/, exports/) — impossible de remplir un formulaire inexistant | **OUVERT** | Déposer le PDF APA vierge dans data/uploads/ ou le lier depuis Notion |
| BLOCAGE_05 | Mail — Brouillon Gmail | [PERMISSION] | ~~[BLOQUANT]~~ | GOOGLE_REFRESH_TOKEN était déjà présent dans .env — diagnostic initial basé sur une lecture incomplète. Token vérifié valide : Gmail (nicolas.hervoche@gmail.com, 4725 msgs) et Calendar (événements listés) opérationnels depuis le container | **RÉSOLU** — aucune action nécessaire |
| BLOCAGE_06 | Mail — Brouillon Outlook | [PERMISSION] | [BLOQUANT] | MS_GRAPH_CLIENT_ID et MS_GRAPH_TENANT_ID vides dans .env | **OUVERT** | Configurer l'app Azure AD et compléter le .env |
| BLOCAGE_07 | Mail — Fallback SMTP | [PERMISSION] | [CONTOURNABLE] | Aucun credential SMTP dans l'environnement | **OUVERT** | Ajouter SMTP_USER + SMTP_APP_PASSWORD dans .env |

---

## Étapes complétées avec succès

- **Étape 4 — Documentation Markdown** : génération du présent rapport, écriture dans
  `dispatcher-mental/SANDBOX_TEST_APA.md`. Aucune dépendance externe, accès filesystem
  direct. Complétée à 100%.

---

## Étapes non complétées

- **Étape 1 — Fetch Notion** : infrastructure OK, bloquée par BLOCAGE_02
  ~~BLOCAGE_01 résolu~~ : NOTION_API_KEY, NOTION_DB_* injectés, notion_helpers.py
  disponible dans le container. Bloquant restant : aucun `page_id` fourni pour
  la page de données APA. Dès que l'utilisateur transmet l'ID, l'étape est
  exécutable sans autre modification.

- **Étape 2 — Remplissage PDF** : infrastructure OK, bloquée par BLOCAGE_04
  ~~BLOCAGE_03 résolu~~ : pypdf, reportlab, pdfrw disponibles dans le sandbox.
  Bloquant restant : aucun template PDF APA dans le workspace. L'outil est prêt,
  le formulaire manque.

- **Étape 3 — Brouillon mail** : partiellement débloquée (~~BLOCAGE_05~~ résolu, BLOCAGE_06 + BLOCAGE_07 ouverts)
  ~~Gmail OAuth non complété~~ → Gmail et Calendar sont opérationnels depuis le container.
  `createGmailDraft()` est implémenté et fonctionnel. BLOCAGE_06 (MS Graph) et
  BLOCAGE_07 (SMTP) restent ouverts mais Gmail seul suffit pour la mission APA.

---

## Recommandations pour le dispatcher mental

### Priorité 1 — Critiques (mission impossible sans elles)

1. ~~**Injection d'env vars dans le sandbox Docker**~~ **✅ FAIT**
   NOTION_API_KEY était déjà présent. NOTION_DB_* ajoutés dans `executor.ts`
   (`createContainer` Env[], lignes 106–112).

2. ~~**Copie de notion_helpers.py dans le runDir**~~ **✅ FAIT**
   `executor.ts` copie désormais tous les `.py` de `src/sandbox/templates/`
   dans le runDir avant le build Docker (lignes 47–58).
   `python.Dockerfile` ajoute `COPY notion_helpers.py .`.

3. ~~**Compléter le flow OAuth Google une seule fois**~~ **✅ DÉJÀ FAIT**
   GOOGLE_REFRESH_TOKEN valide dans .env depuis 2026-02-15.
   Gmail (nicolas.hervoche@gmail.com) et Calendar opérationnels dans le container.
   Diagnostic initial erroné : le token existait mais n'avait pas été détecté
   lors de la première lecture du .env (variables sensibles masquées).

4. ~~**Ajouter les librairies PDF au Dockerfile Python sandbox**~~ **✅ FAIT**
   `python.Dockerfile` installe désormais pypdf, reportlab, pdfrw.

### Priorité 2 — Importantes (qualité de mission)

5. **Convention de passage du page_id**
   La mission doit inclure le lien ou l'ID de la page Notion source.
   Standardiser : le dispatcher attend un champ `notion_page` dans le contexte
   de mission, ou le détecte via les NOTION_DB_* s'il s'agit d'une database.

6. **Emplacement standard pour les templates PDF**
   Créer `data/templates/` comme dossier conventionnel pour les formulaires
   administratifs réutilisables (CERFA, APA, CAF…).

7. **Fallback SMTP**
   Ajouter `SMTP_USER` et `SMTP_APP_PASSWORD` dans `.env.example` et implémenter
   un envoi SMTP basique comme dernier recours quand OAuth échoue.

---

## Valeur comme exemple pour le bac à sable

### Ce que cette mission révèle sur le dispatcher

**Forces confirmées :**
- L'architecture sandbox Docker est solide et sécurisée (isolation, read-only SQLite)
- L'infrastructure Notion est bien pensée (notion_helpers.py, NOTION_DB_* configurés)
- La chaîne de traçabilité (logs, exports, workspace) est en place
- Le dispatcher peut gérer des missions à étapes multiples et hétérogènes

**Limites révélées (mises à jour) :**
- ~~Le sandbox est configuré pour des scripts de traitement de données légères,
  pas pour des manipulations de fichiers binaires (PDF)~~ — résolu, pypdf/reportlab
  disponibles
- ~~La couche "sortie vers le monde extérieur" est architecturée mais pas encore activée~~
  — Gmail et Calendar sont opérationnels depuis le container
- Les missions nécessitent un contexte plus riche que prévu : un `page_id` Notion
  spécifique, un template PDF, un destinataire mail → le dispatcher doit demander
  ces éléments en amont ou les résoudre depuis l'historique de conversation

**Pattern de blocage dominant :**
Les blocages ne sont pas techniques (le code existe) mais de configuration et
de données manquantes. C'est un signal que le dispatcher est prêt pour une phase
de "mise en production des connecteurs" : OAuth, templates, conventions de contexte.

**Recommandation pour le bac à sable :**
Créer une mission de test plus simple d'abord — par exemple "Lire une page Notion
et l'écrire dans un fichier texte" — pour valider la chaîne complète Notion → sandbox
→ filesystem avant de composer des missions à 4 étapes.

---

## Trace d'exécution (observateur interne)

```
[PHASE 1] Analyse prérequis — 2026-02-28
  ✓ python3 trouvé (/home/dev/.pyenv/shims/python3)
  ✓ node trouvé (/usr/bin/node)
  ✗ pypdf absent (ModuleNotFoundError)          → ✅ CORRIGÉ
  ✗ reportlab absent (ModuleNotFoundError)      → ✅ CORRIGÉ
  ✗ pdfrw absent (ModuleNotFoundError)          → ✅ CORRIGÉ
  ✗ notion_client absent — mais notion_helpers.py (stdlib only) disponible
  ✓ Docker opérationnel (v29.2.1, container dispatcher-mental UP)
  ✓ NOTION_API_KEY présent dans .env (valeur masquée)
  ✓ NOTION_DB_INBOX / TODO / IDEES / LECTURES configurés
  ✓ GOOGLE_CLIENT_ID présent, MS_GRAPH_* vides
  ✓ GOOGLE_REFRESH_TOKEN présent (non détecté initialement — valeur masquée)  → ✅ CORRIGÉ
  ✗ Aucun template PDF dans data/

[PHASE 2] Simulation
  ÉTAPE 1 → ~~BLOCAGE_01~~ résolu + BLOCAGE_02 (page_id absent, toujours ouvert)
  ÉTAPE 2 → ~~BLOCAGE_03~~ résolu + BLOCAGE_04 (template absent, toujours ouvert)
  ÉTAPE 3 → ~~BLOCAGE_05~~ résolu + BLOCAGE_06 + BLOCAGE_07 (Gmail opérationnel)
  ÉTAPE 4 → SUCCÈS (écriture fichier filesystem direct)

[CORRECTIONS] 2026-02-28
  ✅ executor.ts — NOTION_DB_* ajoutés à Env[] (7 variables)
  ✅ executor.ts — notion_helpers.py copié dans runDir avant buildImage
  ✅ python.Dockerfile — pypdf + reportlab + pdfrw ajoutés au pip install
  ✅ python.Dockerfile — COPY notion_helpers.py .
  ✅ Container dispatcher-mental rebuild + restart sur workflow20_dispatcher-network
  ✅ BLOCAGE_05 clôturé — GOOGLE_REFRESH_TOKEN valide, Gmail + Calendar confirmés
     depuis le container (nicolas.hervoche@gmail.com, 4725 msgs, Calendar OK)

[PHASE 3] Rapport mis à jour → SANDBOX_TEST_APA.md
```

---

*Généré par Claude Code (claude-sonnet-4-6) — Mission sandbox test — 2026-02-28*
