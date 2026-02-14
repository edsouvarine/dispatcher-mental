# 🤖 PROMPT POUR KIMI - Mission de Correction

## CONTEXTE

Le projet `workflow2.0` fonctionne MAIS ne respecte pas les séquences 00-BOOTSTRAP et 01-SQUELETTE.

**Problèmes principaux :**
- ❌ Projet en JavaScript au lieu de TypeScript
- ❌ Fichiers vides : logger.ts, errorHandler.ts, types/index.ts
- ❌ Pas de tsconfig.json
- ❌ Pas de validation Zod dans la config
- ❌ Routes incorrectes (dispatch.js au lieu de webhook.ts)

---

## TA MISSION

**Migrer le projet JavaScript vers TypeScript en respectant STRICTEMENT les séquences 00 et 01.**

**⚠️ CONTRAINTE CRITIQUE : Ne RIEN casser des fonctionnalités existantes** (LLM, DB, crons, connecteurs)

---

## INSTRUCTIONS DÉTAILLÉES

**Lis le fichier `CORRECTIONS-SEQUENCES-00-01.md` qui contient :**
- ✅ Tous les problèmes détectés
- ✅ Le plan d'action étape par étape
- ✅ Le code complet de tous les fichiers à créer
- ✅ Les critères de validation
- ✅ L'ordre d'exécution recommandé

---

## ORDRE D'EXÉCUTION

### PHASE 1 : Setup TypeScript (prioritaire)
1. Installer : `npm install --save-dev typescript tsx @types/express @types/node` + `npm install zod`
2. Créer `tsconfig.json` (voir CORRECTIONS-SEQUENCES-00-01.md)
3. Créer `src/types/index.ts` avec tous les types (Domain, Tool, etc.)
4. Créer `src/config/index.ts` avec validation Zod
5. Mettre à jour `package.json` (version 2.0.0, scripts build/typecheck)

### PHASE 2 : Middlewares et Routes
1. Écrire `src/middleware/logger.ts` (63 lignes - voir fichier)
2. Écrire `src/middleware/errorHandler.ts` (96 lignes - voir fichier)
3. Créer `src/routes/webhook.ts` avec validation Zod
4. Modifier `src/index.ts` pour utiliser les nouveaux middlewares et routes

### PHASE 3 : Migration JS → TS
1. Renommer tous les `.js` en `.ts` : `find src/ -name "*.js" -exec bash -c 'mv "$0" "${0%.js}.ts"' {} \;`
2. Ajouter les types dans chaque fichier
3. Corriger les erreurs TypeScript

### PHASE 4 : Validation
1. `npm run typecheck` → 0 erreur
2. `npm run build` → dist/ créé
3. `curl http://localhost:3100/health` → OK
4. `docker-compose build` → succès

---

## CRITÈRES DE SUCCÈS

Tu auras réussi quand :
- [ ] `npm run typecheck` passe sans erreur
- [ ] `npm run build` crée le dossier dist/
- [ ] Le serveur démarre avec `npm run dev`
- [ ] Les endpoints /health et /webhook/telegram fonctionnent
- [ ] Docker build réussit
- [ ] Toutes les fonctionnalités existantes fonctionnent encore

---

## FICHIERS ANNEXES

- `CORRECTIONS-SEQUENCES-00-01.md` : Instructions complètes (LIS-LE EN ENTIER)
- `sequences/00-BOOTSTRAP.md` : Spécification originale séquence 00
- `sequences/01-SQUELETTE.md` : Spécification originale séquence 01

---

## ⚠️ ATTENTION

- **NE PAS** supprimer les fichiers .js avant que les .ts fonctionnent
- **NE PAS** casser la logique LLM, DB, crons, connecteurs
- **GARDER** l'endpoint `/dispatch` en legacy pour rétro-compatibilité
- **TESTER** après chaque phase avant de passer à la suivante

---

## 🚀 COMMENCE PAR

Lire `CORRECTIONS-SEQUENCES-00-01.md` puis exécuter la Phase 1 (Setup TypeScript).

Bonne chance ! 💪
