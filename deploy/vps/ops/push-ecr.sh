#!/usr/bin/env bash
# Dorong image api/web yang baru dideploy ke ECR (salinan untuk pemulihan DR, runbook-dr.md).
#   push-ecr.sh <image-api> <image-web> <tag>
# Butuh ECR_REGISTRY (mis. <akun>.dkr.ecr.ap-southeast-1.amazonaws.com) dan kunci user ops di
# /etc/elgos/ops.env. Tanpa ECR_REGISTRY skrip selesai tanpa melakukan apa pun.
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/vps/ops/common.sh
. "$HERE/common.sh"
API="${1:?image api wajib}" WEB="${2:?image web wajib}" TAG="${3:?tag wajib}"
[ -n "${ECR_REGISTRY:-}" ] || { echo "ECR_REGISTRY kosong: lewati dorong ECR"; exit 0; }
REGION="${ECR_REGISTRY#*.dkr.ecr.}"; REGION="${REGION%%.*}"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
for pair in "$API:elgos-api" "$WEB:elgos-web"; do
  src="${pair%:elgos-*}" repo="${pair##*:}"
  dst="$ECR_REGISTRY/$repo:$TAG"
  # Tag ECR tidak bisa ditimpa (IMMUTABLE): tag yang sudah ada dilewati.
  if aws ecr describe-images --region "$REGION" --repository-name "$repo" --image-ids imageTag="$TAG" >/dev/null 2>&1; then
    echo "Sudah ada: $dst"; continue
  fi
  docker tag "$src" "$dst"
  docker push --quiet "$dst" >/dev/null
  echo "Didorong: $dst"
done
docker logout "$ECR_REGISTRY" >/dev/null 2>&1 || true
