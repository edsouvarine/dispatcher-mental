# Setup Airtable - Tables requises

## 1. Créer la base

Aller sur https://airtable.com et créer une nouvelle base (ou utiliser une existante)

Récupérer le **Base ID** dans l'URL : `https://airtable.com/appXXXXXX/...`
→ C'est `appXXXXXX`

## 2. Créer la table "Todo"

| Champ | Type | Options | Obligatoire |
|-------|------|---------|-------------|
| **Titre** | Single line text | - | ✅ Oui |
| **Projet** | Single line text | - | ❌ Non |
| **Priorité** | Single select | `haute`, `moyenne`, `basse` | ❌ Non |
| **Deadline** | Date | Format: ISO | ❌ Non |
| **Domaine** | Single select | `pro`, `perso` | ✅ Oui (défaut: pro) |
| **Statut** | Single select | `à faire`, `en cours`, `fait` | ✅ Oui (défaut: à faire) |
| **Source** | Single line text | - | ❌ Non |

**Captures d'écran attendues:**
```
Titre: "Acheter du film alimentaire"
Domaine: "pro"
Statut: "à faire"
Source: "dispatcher"
```

## 3. Créer la table "Notes"

| Champ | Type | Options | Obligatoire |
|-------|------|---------|-------------|
| **Contenu** | Long text | - | ✅ Oui |
| **Catégorie** | Single select | `idee`, `reflexion`, `reference`, `projet` | ❌ Non |
| **Domaine** | Single select | `pro`, `perso` | ✅ Oui (défaut: pro) |
| **Projet lié** | Single line text | - | ❌ Non |
| **Source** | Single line text | - | ❌ Non |

## 4. Créer la table "Projets" (optionnel mais recommandé)

| Champ | Type | Options | Obligatoire |
|-------|------|---------|-------------|
| **Nom** | Single line text | - | ✅ Oui |
| **Domaine** | Single select | `pro`, `perso` | ✅ Oui |
| **Description** | Long text | - | ❌ Non |
| **Mots-clés** | Single line text | - | ❌ Non |
| **Statut** | Single select | `actif`, `en pause`, `terminé` | ✅ Oui (défaut: actif) |

**Remplir avec les projets initiaux:**
- Portage repas (pro)
- Restauration scolaire (pro)  
- Mutualia (pro)

## 5. Générer la clé API

1. Aller sur https://airtable.com/create/tokens
2. "Create new token"
3. Nom: "Dispatcher Mental"
4. Scopes: `data.records:write`, `data.records:read`, `schema.bases:read`
5. Access: Sélectionner votre base
6. Copier le token (commence par `pat...`)

## 6. Tester

```bash
curl -X POST http://localhost:3100/dispatch \
  -H "Content-Type: application/json" \
  -d '{"message":"Tester la connexion Airtable","userId":"nico"}'
```

→ Doit créer une ligne dans la table Todo

## Erreurs courantes

**"Table Todo not found"**
→ Vérifier que la table s'appelle exactement "Todo" (avec T majuscule)

**"Field Titre not found"**  
→ Vérifier l'orthographe exacte des noms de champs (accents inclus)

**401 Unauthorized**
→ Regénérer le token avec les bons scopes
