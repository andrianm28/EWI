#!/usr/bin/env bash
# Gerbang rilis per SHA (keputusan user 10 Des; tests/regresi/README.md).
#   staging: SHA punya run deploy.yml dari push ke main yang lulus "ci / regresi" (suite regresi penuh)
#   prod:    run yang sama juga lulus "deploy" (staging) dan "cek-lingkungan" (cek baca-saja staging)
# Nama job "ci / regresi" = <id job pemanggil> / <id job di ci.yml>; mengganti salah satunya membuat gerbang menolak.
# Pakai di Actions: GH_TOKEN=... tests/regresi/gerbang-sha.sh <staging|prod> <SHA 40 karakter>
set -euo pipefail
MODE=${1:?mode wajib: staging atau prod}
TAG=${2:?SHA wajib}
REPO=${GITHUB_REPOSITORY:?GITHUB_REPOSITORY wajib}
[[ "$TAG" =~ ^[0-9a-f]{40}$ ]] || { echo "::error::SHA harus 40 karakter heksadesimal"; exit 1; }
ringkas() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$1" >> "$GITHUB_STEP_SUMMARY" || true; }

case "$MODE" in
  staging) WAJIB=("ci / regresi") ;;
  prod) WAJIB=("ci / regresi" "deploy" "cek-lingkungan") ;;
  *) echo "::error::mode tidak dikenal: $MODE"; exit 1 ;;
esac
# Galat gh (izin, 404) tetap tercetak di log; gerbang lalu menolak.
# Hanya run push ke main dari berkas deploy.yml (run dari branch lain bisa memakai deploy.yml yang diubah)
runs=$(gh api "repos/$REPO/actions/workflows/deploy.yml/runs?head_sha=$TAG&branch=main&event=push&status=success&per_page=20" \
  --jq '.workflow_runs[] | select(.head_branch == "main" and .path == ".github/workflows/deploy.yml" and .event == "push") | .id' || true)
for run in $(grep -E '^[0-9]+$' <<<"$runs" || true); do
  jobs=$(gh api "repos/$REPO/actions/runs/$run/jobs?per_page=100" --jq '.jobs[] | select(.conclusion=="success") | .name') || continue
  ok=1
  for j in "${WAJIB[@]}"; do grep -qxF "$j" <<<"$jobs" || ok=0; done
  if [ $ok = 1 ]; then
    echo "Gerbang $MODE lulus: https://github.com/$REPO/actions/runs/$run"
    ringkas "- Gerbang $MODE lulus untuk \`$TAG\`: https://github.com/$REPO/actions/runs/$run"
    exit 0
  fi
done
echo "::error::$TAG belum lulus syarat $MODE (${WAJIB[*]}) di run deploy.yml dari push ke main. Deploy ditolak."
exit 1
