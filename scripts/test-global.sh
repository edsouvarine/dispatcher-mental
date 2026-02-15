#!/bin/bash
# Script de test global - Dispatcher Mental v2.0
# Usage: ./scripts/test-global.sh

set -e

echo "╔════════════════════════════════════════════════════════════════╗"
echo "║     TEST GLOBAL - DISPATCHER MENTAL v2.0                      ║"
echo "╚════════════════════════════════════════════════════════════════╝"
echo ""

FAILED=0
PASSED=0

# Couleurs
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

run_test() {
    local name="$1"
    local command="$2"
    
    echo -n "Testing: $name ... "
    if eval "$command" > /tmp/test_output.log 2>&1; then
        echo -e "${GREEN}✅ PASS${NC}"
        ((PASSED++))
        return 0
    else
        echo -e "${RED}❌ FAIL${NC}"
        echo "   Output: $(cat /tmp/test_output.log | head -1)"
        ((FAILED++))
        return 1
    fi
}

# Test 1: TypeScript
run_test "TypeScript Build" "cd /home/dev/projets/workflow2.0 && npm run typecheck"

# Test 2: Base de données
echo -n "Testing: Base de données ... "
node -e "
const db = require('./dist/db/init.js');
db.initDatabase();
const database = db.getDb();
const tables = database.prepare(\"SELECT name FROM sqlite_master WHERE type='table'\").all();
if (tables.length >= 4) {
  process.exit(0);
} else {
  process.exit(1);
}
" > /tmp/test_output.log 2>&1 && echo -e "${GREEN}✅ PASS${NC}" || echo -e "${RED}❌ FAIL${NC}"

# Test 3: Tools
echo -n "Testing: Tools LLM (11) ... "
node -e "
const { tools } = require('./dist/llm/tools.js');
if (tools.length === 11) {
  console.log('Found ' + tools.length + ' tools');
  process.exit(0);
} else {
  console.log('Expected 11 tools, found ' + tools.length);
  process.exit(1);
}
" > /tmp/test_output.log 2>&1 && echo -e "${GREEN}✅ PASS${NC}" || echo -e "${RED}❌ FAIL${NC}"

# Test 4: Docker
echo -n "Testing: Docker disponible ... "
if docker ps > /dev/null 2>&1; then
    echo -e "${GREEN}✅ PASS${NC}"
else
    echo -e "${YELLOW}⚠️  SKIP (Docker indisponible)${NC}"
fi

# Test 5: Health endpoint
echo -n "Testing: Health endpoint ... "
if curl -s http://localhost:3100/health | grep -q "ok"; then
    echo -e "${GREEN}✅ PASS${NC}"
else
    echo -e "${RED}❌ FAIL${NC}"
fi

# Test 6: Sandbox JavaScript (léger)
echo -n "Testing: Sandbox JS ... "
timeout 60 node -e "
const { executeInSandbox } = require('./dist/sandbox/executor.js');
executeInSandbox({
  language: 'javascript',
  code: 'console.log(\"test\")',
  timeout: 10
}).then(r => {
  if (r.success) process.exit(0);
  else process.exit(1);
}).catch(() => process.exit(1));
" > /tmp/test_output.log 2>&1 && echo -e "${GREEN}✅ PASS${NC}" || echo -e "${RED}❌ FAIL${NC}"

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "RÉSULTATS:"
echo "  ✅ Passés: $PASSED"
echo "  ❌ Échoués: $FAILED"
echo ""

if [ $FAILED -eq 0 ]; then
    echo -e "${GREEN}🎉 TOUS LES TESTS SONT PASSÉS !${NC}"
    exit 0
else
    echo -e "${RED}⚠️  Certains tests ont échoué${NC}"
    exit 1
fi
