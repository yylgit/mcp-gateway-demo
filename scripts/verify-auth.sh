#!/usr/bin/env bash
# Optional: verify MCP server authorization flow (run with server already up on port 3000)
set -e
BASE="${BASE_URL:-http://localhost:3000}"

echo "1. GET Protected Resource Metadata"
curl -sS "${BASE}/.well-known/oauth-protected-resource" | head -1
echo ""

echo "2. GET Authorization Server Metadata"
curl -sS "${BASE}/.well-known/oauth-authorization-server" | head -1
echo ""

echo "3. Unauthenticated MCP request -> 401"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "${BASE}/mcp" -H "Content-Type: application/json" -d '{}')
test "$STATUS" = "401" && echo "   Got 401 as expected" || { echo "   Expected 401, got $STATUS"; exit 1; }

echo "4. PKCE: generate verifier and challenge"
CODE_VERIFIER=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")
CODE_CHALLENGE=$(node -e "const c=require('crypto'); console.log(c.createHash('sha256').update('$CODE_VERIFIER').digest('base64url'))")
echo "   code_verifier=$CODE_VERIFIER"
echo "   code_challenge=$CODE_CHALLENGE"

echo "5. Authorize (with approve=yes)"
REDIRECT=$(curl -s -D - -o /dev/null "${BASE}/oauth/authorize?response_type=code&client_id=test&redirect_uri=${BASE}/callback&scope=mcp:read%20mcp:write&state=1&code_challenge=${CODE_CHALLENGE}&code_challenge_method=S256&resource=${BASE}&approve=yes" | grep -i "^Location:" | tr -d '\r' | cut -d' ' -f2)
CODE=$(node -e "console.log(new URL('$REDIRECT').searchParams.get('code')||'')")
echo "   code=$CODE"

echo "6. Token exchange"
TOKEN_JSON=$(curl -sS -X POST "${BASE}/oauth/token" -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code&code=${CODE}&redirect_uri=${BASE}/callback&client_id=test&code_verifier=${CODE_VERIFIER}&resource=${BASE}")
ACCESS_TOKEN=$(node -e "console.log(JSON.parse(process.argv[1]).access_token)" "$TOKEN_JSON")
echo "   access_token length: ${#ACCESS_TOKEN}"

echo "7. MCP request with Bearer token"
RESP=$(curl -s -X POST "${BASE}/mcp" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer ${ACCESS_TOKEN}" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}')
if echo "$RESP" | grep -q "serverInfo"; then
  echo "   MCP initialize OK (serverInfo present)"
else
  echo "   Response: $RESP"
  exit 1
fi

echo "Done."
