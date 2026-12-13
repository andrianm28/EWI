#!/usr/bin/env bash
# Uji gerbang-sha.sh dengan gh palsu (tanpa jaringan). Dijalankan job infra di ci.yml.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
STUB=$(mktemp -d); trap 'rm -rf "$STUB"' EXIT
cat > "$STUB/gh" <<'GH'
#!/usr/bin/env bash
case "$2" in
  *workflows/deploy.yml/runs*head_sha=aaaa*) printf '111\n222\n' ;;
  *workflows/deploy.yml/runs*head_sha=bbbb*) echo '{"message":"Not Found"}'; exit 1 ;;
  *runs/111/jobs*) printf 'ci / regresi\ndeploy\n' ;;
  *runs/222/jobs*) printf 'ci / api\nci / regresi\ndeploy\ncek-lingkungan\n' ;;
esac
GH
chmod +x "$STUB/gh"
A=$(printf 'a%.0s' {1..40}); B=$(printf 'b%.0s' {1..40})
gagal=0
harap() { local kode=$1; shift; local nyata=0; PATH="$STUB:$PATH" GITHUB_REPOSITORY=x/y GITHUB_STEP_SUMMARY=/dev/null "$DIR/gerbang-sha.sh" "$@" >/dev/null 2>&1 || nyata=$?
  if [ "$nyata" = "$kode" ]; then echo "ok   $*"; else echo "GAGAL $* (harap $kode, dapat $nyata)"; gagal=1; fi; }
harap 0 staging "$A"          # run 111 sudah lulus ci / regresi
harap 0 prod "$A"             # run 222 lulus ketiga job
harap 1 prod "$B"             # deploy.yml tidak ada / 404: tolak
harap 1 staging "$B"
harap 1 prod "${A:0:39}"      # SHA bukan 40 karakter
harap 1 bogus "$A"            # mode tidak dikenal
exit $gagal
