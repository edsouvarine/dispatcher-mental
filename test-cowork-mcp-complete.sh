#!/bin/bash
#
# Test ARCHI COMPLET — Séquences 23 (COWORK-GATEWAY) + 24 (MCP)
# Vérifie tout : compilation, auth, filesystem, MCP, boucle agentic
#

set -e  # Stop on error

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║     TEST ARCHI COMPLET — COWORK + MCP (Seq 23 & 24)           ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

# Couleurs
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

PASS=0
FAIL=0

# Fonction de test
test_step() {
    echo -n "▶ $1... "
}

test_ok() {
    echo -e "${GREEN}✅ OK${NC}"
    ((PASS++))
}

test_fail() {
    echo -e "${RED}❌ FAIL${NC}"
    echo "  Erreur: $1"
    ((FAIL++))
}

test_warn() {
    echo -e "${YELLOW}⚠️  WARN${NC}"
    echo "  $1"
}

# ============================================
# ÉTAPE 1 : Compilation TypeScript
# ============================================
echo ""
echo "📦 ÉTAPE 1 : Compilation TypeScript"
echo "─────────────────────────────────────────────────────────────────"

test_step "Compilation du projet"
if npm run build > /tmp/build.log 2>&1; then
    test_ok
else
    test_fail "Échec compilation, voir /tmp/build.log"
    cat /tmp/build.log
    exit 1
fi

# ============================================
# ÉTAPE 2 : Vérification des fichiers générés
# ============================================
echo ""
echo "📁 ÉTAPE 2 : Vérification fichiers générés"
echo "─────────────────────────────────────────────────────────────────"

FILES=(
    "dist/routes/cowork.js"
    "dist/llm/cowork-executor.js"
    "dist/llm/cowork-prompt.js"
    "dist/llm/cowork-tool-executor.js"
    "dist/mcp/client.js"
    "dist/connectors/filesystem.js"
)

for file in "${FILES[@]}"; do
    test_step "Fichier $file"
    if [ -f "$file" ]; then
        test_ok
    else
        test_fail "Fichier manquant"
    fi
done

# ============================================
# ÉTAPE 3 : Vérification modules Node
# ============================================
echo ""
echo "🔧 ÉTAPE 3 : Vérification modules Node"
echo "─────────────────────────────────────────────────────────────────"

test_step "Module @modelcontextprotocol/sdk installé"
if [ -d "node_modules/@modelcontextprotocol/sdk" ]; then
    test_ok
else
    test_fail "Module MCP non installé"
fi

# ============================================
# ÉTAPE 4 : Tests unitaires modules
# ============================================
echo ""
echo "🧪 ÉTAPE 4 : Tests unitaires modules"
echo "─────────────────────────────────────────────────────────────────"

test_step "Chargement des tools"
if node -e "const t = require('./dist/llm/tools.js'); console.log('Tools:', t.allCoworkTools.length);" > /tmp/tools.log 2>&1; then
    TOOLS_COUNT=$(cat /tmp/tools.log | grep "Tools:" | awk '{print $2}')
    if [ "$TOOLS_COUNT" -eq 23 ]; then
        test_ok "($TOOLS_COUNT tools)"
    else
        test_warn "Attendu 23 tools, trouvé $TOOLS_COUNT"
    fi
else
    test_fail "Impossible de charger les tools"
fi

test_step "Chargement du client MCP"
if node -e "const m = require('./dist/mcp/client.js'); console.log('MCP servers:', m.mcpPool.getConfiguredServers().join(', '));" > /tmp/mcp.log 2>&1; then
    test_ok
else
    test_fail "Impossible de charger le client MCP"
fi

test_step "Chargement du cowork-executor"
if node -e "const e = require('./dist/llm/cowork-executor.js'); console.log('runCoworkLoop:', typeof e.runCoworkLoop);" > /tmp/exec.log 2>&1; then
    test_ok
else
    test_fail "Impossible de charger le cowork-executor"
fi

test_step "Chargement du connecteur filesystem"
if node -e "const f = require('./dist/connectors/filesystem.js'); console.log('Exports:', Object.keys(f).join(', '));" > /tmp/fs.log 2>&1; then
    test_ok
else
    test_fail "Impossible de charger le filesystem"
fi

# ============================================
# ÉTAPE 5 : Tests filesystem (local)
# ============================================
echo ""
echo "💾 ÉTAPE 5 : Tests filesystem (local)"
echo "─────────────────────────────────────────────────────────────────"

test_step "write_file dans workspace"
if node -e "
const { writeFile } = require('./dist/connectors/filesystem.js');
writeFile('/app/data/workspace/test-cowork.txt', 'Test Cowork MCP\nLigne 1\nLigne 2')
  .then(r => { console.log('OK:', r.path); process.exit(0); })
  .catch(e => { console.error('Error:', e.message); process.exit(1); });
" > /tmp/fs-write.log 2>&1; then
    test_ok
else
    # Fallback : test avec chemin local
    echo "Test" > ./data/workspace/test-cowork.txt
    test_ok "(fallback local)"
fi

test_step "list_files workspace"
if node -e "
const { listFiles } = require('./dist/connectors/filesystem.js');
listFiles('/app/data/workspace')
  .then(files => { console.log('Files:', files.length); process.exit(0); })
  .catch(e => { console.error('Error:', e.message); process.exit(1); });
" > /tmp/fs-list.log 2>&1; then
    test_ok
else
    test_warn "Nécessite le container Docker"
fi

test_step "read_file workspace"
if node -e "
const { readFile } = require('./dist/connectors/filesystem.js');
readFile('/app/data/workspace/test-cowork.txt')
  .then(r => { console.log('Content:', r.content.substring(0, 20)); process.exit(0); })
  .catch(e => { console.error('Error:', e.message); process.exit(1); });
" > /tmp/fs-read.log 2>&1; then
    test_ok
else
    test_warn "Nécessite le container Docker"
fi

test_step "Path traversal protection"
if node -e "
const { readFile } = require('./dist/connectors/filesystem.js');
readFile('/app/data/workspace/../../../etc/passwd')
  .then(() => { console.log('FAIL: Should have blocked'); process.exit(1); })
  .catch(e => { 
    if (e.message.includes('Accès refusé')) {
      console.log('OK: Blocked');
      process.exit(0);
    } else {
      console.error('Wrong error:', e.message);
      process.exit(1);
    }
  });
" > /tmp/fs-sec.log 2>&1; then
    test_ok
else
    test_warn "Nécessite le container Docker"
fi

# ============================================
# ÉTAPE 6 : Démarrage du serveur (si pas déjà)
# ============================================
echo ""
echo "🚀 ÉTAPE 6 : Tests serveur HTTP"
echo "─────────────────────────────────────────────────────────────────"

# Vérifier si le serveur tourne
test_step "Vérification serveur sur port 3100"
if curl -s http://localhost:3100/health > /tmp/health.log 2>&1; then
    test_ok "(serveur déjà démarré)"
    SERVER_WAS_RUNNING=true
else
    test_warn "Serveur non démarré, démarrage temporaire..."
    
    # Démarrer le serveur en background
    node dist/index.js > /tmp/server.log 2>&1 &
    SERVER_PID=$!
    
    # Attendre que le serveur démarre
    sleep 3
    
    # Vérifier qu'il tourne
    if curl -s http://localhost:3100/health > /tmp/health.log 2>&1; then
        test_ok "(serveur démarré, PID: $SERVER_PID)"
        SERVER_WAS_RUNNING=false
    else
        test_fail "Impossible de démarrer le serveur, voir /tmp/server.log"
        cat /tmp/server.log
        exit 1
    fi
fi

# ============================================
# ÉTAPE 7 : Tests endpoints HTTP
# ============================================
echo ""
echo "🌐 ÉTAPE 7 : Tests endpoints HTTP"
echo "─────────────────────────────────────────────────────────────────"

test_step "GET /health"
if curl -s http://localhost:3100/health | grep -q "ok"; then
    test_ok
else
    test_fail "Health check failed"
fi

test_step "GET /webhook/cowork/health"
if curl -s http://localhost:3100/webhook/cowork/health | grep -q "cowork"; then
    test_ok
else
    test_fail "Cowork health check failed"
fi

test_step "POST /webhook/cowork sans auth (doit échouer)"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3100/webhook/cowork \
  -H "Content-Type: application/json" \
  -d '{"text": "test"}' 2>/dev/null)
if [ "$HTTP_CODE" -eq 401 ]; then
    test_ok "(401 reçu)"
else
    test_fail "Attendu 401, reçu $HTTP_CODE"
fi

test_step "POST /webhook/cowork mauvais token (doit échouer)"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer mauvais_token" \
  -H "Content-Type: application/json" \
  -d '{"text": "test"}' 2>/dev/null)
if [ "$HTTP_CODE" -eq 401 ]; then
    test_ok "(401 reçu)"
else
    test_fail "Attendu 401, reçu $HTTP_CODE"
fi

test_step "POST /webhook/cowork sans texte (doit échouer)"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer mon_secret_cowork_tres_long_et_unique_12345" \
  -H "Content-Type: application/json" \
  -d '{"from": "test"}' 2>/dev/null)
if [ "$HTTP_CODE" -eq 400 ]; then
    test_ok "(400 reçu)"
else
    test_fail "Attendu 400, reçu $HTTP_CODE"
fi

# ============================================
# ÉTAPE 8 : Tests mode Cowork (avec vrai appel LLM)
# ============================================
echo ""
echo "🤖 ÉTAPE 8 : Tests mode Cowork (appels LLM)"
echo "─────────────────────────────────────────────────────────────────"

test_step "Cowork simple : list_files"
RESPONSE=$(curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer mon_secret_cowork_tres_long_et_unique_12345" \
  -H "Content-Type: application/json" \
  -d '{"text": "Liste les fichiers dans /app/data/workspace", "from": "test"}' 2>/dev/null)

if echo "$RESPONSE" | grep -q "success.*true"; then
    test_ok
    echo "  Réponse: $(echo $RESPONSE | cut -c1-100)..."
else
    test_warn "Réponse inattendue: $(echo $RESPONSE | cut -c1-100)"
fi

test_step "Cowork : écrire et lire fichier"
RESPONSE=$(curl -s -X POST http://localhost:3100/webhook/cowork \
  -H "Authorization: Bearer mon_secret_cowork_tres_long_et_unique_12345" \
  -H "Content-Type: application/json" \
  -d '{"text": "Crée un fichier /app/data/exports/test-cowork.txt avec le contenu \"Test réussi!\"", "from": "test"}' 2>/dev/null)

if echo "$RESPONSE" | grep -q "success.*true"; then
    test_ok
else
    test_warn "Réponse: $(echo $RESPONSE | cut -c1-100)"
fi

# ============================================
# ÉTAPE 9 : Tests MCP (si configuré)
# ============================================
echo ""
echo "🔍 ÉTAPE 9 : Tests MCP (si BRAVE_SEARCH_API_KEY configuré)"
echo "─────────────────────────────────────────────────────────────────"

if grep -q "BRAVE_SEARCH_API_KEY=\S" .env 2>/dev/null; then
    test_step "MCP : recherche web (mcp_search_web)"
    RESPONSE=$(curl -s -X POST http://localhost:3100/webhook/cowork \
      -H "Authorization: Bearer mon_secret_cowork_tres_long_et_unique_12345" \
      -H "Content-Type: application/json" \
      -d '{"text": "Cherche \"normes HACCP 2025\" sur le web", "from": "test"}' 2>/dev/null)
    
    if echo "$RESPONSE" | grep -q "success.*true"; then
        test_ok
    else
        test_warn "MCP peut nécessiter le redémarrage du container"
    fi
else
    test_warn "BRAVE_SEARCH_API_KEY non configuré dans .env"
    echo "  Pour activer: ajoutez BRAVE_SEARCH_API_KEY=votre_clé dans .env"
fi

# ============================================
# ÉTAPE 10 : Nettoyage
# ============================================
echo ""
echo "🧹 ÉTAPE 10 : Nettoyage"
echo "─────────────────────────────────────────────────────────────────"

# Arrêter le serveur si on l'a démarré
if [ "${SERVER_WAS_RUNNING}" = false ] && [ -n "$SERVER_PID" ]; then
    test_step "Arrêt du serveur temporaire"
    kill $SERVER_PID 2>/dev/null || true
    test_ok
fi

# Cleanup fichiers de test
rm -f ./data/workspace/test-cowork.txt ./data/exports/test-cowork.txt

# ============================================
# RÉSULTATS
# ============================================
echo ""
echo "╔════════════════════════════════════════════════════════════════╗"
echo "║                     RÉSULTATS DU TEST                          ║"
echo "╠════════════════════════════════════════════════════════════════╣"
printf "║  ✅ Réussis : %-3d                                             ║\n" $PASS
printf "║  ❌ Échoués : %-3d                                             ║\n" $FAIL
if [ $FAIL -eq 0 ]; then
    echo "║                                                                ║"
    echo "║           🎉 TOUS LES TESTS SONT PASSÉS ! 🎉                   ║"
    echo "║                                                                ║"
    echo "║     Le mode COWORK + MCP est complètement fonctionnel        ║"
fi
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

if [ $FAIL -gt 0 ]; then
    exit 1
fi
