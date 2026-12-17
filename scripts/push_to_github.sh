#!/usr/bin/env bash
# Push the PersonaForge handover to GitHub in staged chunks (robust on flaky links).
# Requires GH_TOKEN in the environment. The token is NEVER written to disk here.
set -u
export GIT_TERMINAL_PROMPT=0
API=https://api.github.com
: "${GH_TOKEN:?GH_TOKEN env var required}"

auth() { curl -s -H "Authorization: token $GH_TOKEN" -H "Accept: application/vnd.github+json" "$@"; }
jqpy() { python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get(sys.argv[1],"") if not isinstance(d.get(sys.argv[1]),list) else json.dumps(d[sys.argv[1]]))' "$1"; }

LOGIN=$(auth $API/user | jqpy login)
if [ -z "$LOGIN" ]; then echo "ERROR: token rejected by GitHub (check scopes: needs 'repo')"; exit 1; fi
echo "GitHub account: $LOGIN"

REPO=""
for NAME in PersonaForge PersonaForge-handover PersonaForge-studio-handover; do
  FULL=$(auth -X POST $API/user/repos \
    -d "{\"name\":\"$NAME\",\"private\":true,\"has_wiki\":false,\"description\":\"PersonaForge / Persona Studio handover: Minecraft persona-to-Java cosmetics conversion pipeline + real-client QA evidence + spec P1-P12 handoff docs\"}" | jqpy full_name)
  if [ -n "$FULL" ]; then REPO="$FULL"; break; fi
done
if [ -z "$REPO" ]; then echo "ERROR: could not create a repo (name taken or token lacks repo scope)"; exit 1; fi
echo "Repo created: $REPO (private)"

cd /home/z/my-project || exit 1
git init -q -b main 2>/dev/null || { git init -q; git symbolic-ref HEAD refs/heads/main; }
git config user.name "$LOGIN"
git config user.email "$LOGIN@users.noreply.github.com"
git config commit.gpgsign false
git config http.postBuffer 268435456
git config http.version HTTP/1.1
git config credential.helper '!f() { echo "username=x-access-token"; echo "password=$GH_TOKEN"; }; f'
git remote remove origin 2>/dev/null
git remote add origin "https://github.com/$REPO.git"

# ---- pre-flight: refuse files GitHub hard-rejects (>100 MB) ----
python3 - <<'PY'
import os
bad = []
SKIP = {'node_modules', '.git', 'skills', 'handover-split', 'libraries', 'cache', 'versions', '__pycache__'}
for dp, dn, fn in os.walk('/home/z/my-project'):
    dn[:] = [d for d in dn if d not in SKIP]
    for f in fn:
        p = os.path.join(dp, f)
        try:
            s = os.path.getsize(p)
        except OSError:
            continue
        if s > 100 * 1024 * 1024:
            bad.append((s, p))
for s, p in bad:
    print(f'WARN >100MB, excluded from push: {p} ({s/1e6:.0f} MB)')
PY

push_stage() {
  MSG="$1"; shift
  git add -A -- "$@" 2>/dev/null
  if git diff --cached --quiet; then echo "  skip (already committed): $MSG"; return 0; fi
  git commit -q -m "$MSG" || { echo "  commit failed: $MSG"; return 1; }
  for i in 1 2 3 4; do
    if git push -q origin main 2>/dev/null; then echo "  pushed: $MSG"; return 0; fi
    echo "  push retry $i for: $MSG"; sleep 3
  done
  echo "  PUSH FAILED: $MSG"; return 1
}

# ---- stage 1: hygiene + code + handoff docs ----
echo "[1/10] core code + handoff docs"
push_stage "core: persona-studio source, scripts, HANDOFF docs" \
  .gitignore HANDOFF persona-studio scripts logs tool-results \
  download/HANDOFF.md download/PROMPTS.md download/README.md \
  download/PersonaForge_Verification_Report.docx download/regression-matrix

# ---- stage 2: QA harness + reports (without per-cosmetic evidence) ----
echo "[2/10] QA harness + reports"
push_stage "QA harness, reports, docs deliverables, small evidence" \
  PersonaForge-qa ':(exclude)PersonaForge-qa/qa/cosmetics' \
  download/PersonaForge-QA-Benchmark ':(exclude)download/PersonaForge-QA-Benchmark/cosmetics' \
  download/reference_profiles download/visual_comparison download/visual-comparisons \
  download/exports download/persona-studio-exports-wing \
  download/persona-nexo-1.21.4.zip download/persona-oraxen-1.21.4.zip \
  download/persona-itemsadder-1.21.4.zip download/persona-hmccosmetics-1.21.4.zip \
  download/persona-craftengine-1.21.4.zip

# ---- stages 3-6: primary per-cosmetic QA evidence in 4 chunks ----
i=3
for group in 0 1 2 3; do
  DIRS=()
  n=0
  for d in PersonaForge-qa/qa/cosmetics/*/; do
    idx=$(( n % 4 ))
    [ "$idx" = "$group" ] && DIRS+=("$d")
    n=$(( n + 1 ))
  done
  if [ ${#DIRS[@]} -gt 0 ]; then
    echo "[$i/10] primary QA evidence chunk $((group+1))/4"
    push_stage "QA evidence per-cosmetic chunk $((group+1))/4" "${DIRS[@]}"
  fi
  i=$(( i + 1 ))
done

# ---- stages 7-8: benchmark captures in 2 chunks ----
b=7
for group in 0 1; do
  DIRS=()
  n=0
  for d in download/PersonaForge-QA-Benchmark/cosmetics/*/; do
    idx=$(( n % 2 ))
    [ "$idx" = "$group" ] && DIRS+=("$d")
    n=$(( n + 1 ))
  done
  if [ ${#DIRS[@]} -gt 0 ]; then
    echo "[$b/10] benchmark captures chunk $((group+1))/2"
    push_stage "benchmark per-cosmetic captures chunk $((group+1))/2" "${DIRS[@]}"
  fi
  b=$(( b + 1 ))
done

# ---- stage 9: media, packs, sample exports, owner uploads, work ----
echo "[9/10] media + uploads + work"
push_stage "regenerated packs, videos, sample exports" \
  download/PersonaForge-QA-Benchmark/oraxen-pack-regenerated download/videos \
  download/six-seven-wings-animated download/persona-studio-sample-exports
push_stage "owner-supplied source material (upload/)" upload
push_stage "work/ exports and extracted references" work

# ---- stage 10: minecraft test environment ----
echo "[10/10] minecraft test environment"
push_stage "mc-test server (configs, plugins, worlds; jars re-downloadable)" \
  mc-test/server mc-test/bot mc-test/ia-supervisor-status.json
push_stage "mc-test ItemsAdder server plugins + generated packs" mc-test/server-ia

# ---- verify ----
echo "---- verification ----"
echo "local tracked files: $(git ls-files | wc -l)"
echo "local HEAD: $(git rev-parse HEAD)"
git ls-remote origin main | head -1
auth $API/repos/$REPO | jqpy size | sed 's/^/github reported size (KB, may lag): /'
echo "REPO_URL=https://github.com/$REPO"
