#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: ./scripts/setup-linux.sh [--web]

Install LeetAnki from this checkout, initialize PostgreSQL, and add a
per-user Linux application launcher. Use --web to skip the desktop launcher.
Requires Node.js 24+ and pnpm 10. A fresh setup also needs a running Docker
daemon to create a loopback-only PostgreSQL 16 database, unless you supply
DATABASE_URL in .env. For --web, a shell DATABASE_URL also works.
USAGE
}

desktop=true
for arg in "$@"; do
  case "$arg" in
    --web) desktop=false ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done

fail() { printf '%s\n' "$1" >&2; exit 1; }

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ $(uname -s) == Linux ]] || fail 'This setup script supports Linux. See the browser setup in README.md.'
command -v node >/dev/null || fail 'Install Node.js 24 or newer and rerun setup.'
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' ||
  fail 'Install Node.js 24 or newer and rerun setup.'
command -v pnpm >/dev/null || fail 'Install pnpm 10 and rerun setup.'
pnpm_version=$(pnpm --version)
[[ $pnpm_version == 10.* ]] || fail 'Use pnpm 10 for this checkout.'

if [[ ! -e .env && -z ${DATABASE_URL:-} ]]; then
  command -v docker >/dev/null || fail 'Install Docker or configure DATABASE_URL in .env, then rerun setup.'
  docker info --format '{{.ServerVersion}}' >/dev/null || fail 'Start Docker and make its daemon accessible to your user.'
  container=leet-anki-db
  volume=leet-anki-postgres
  if docker container inspect "$container" >/dev/null 2>&1 || docker volume inspect "$volume" >/dev/null 2>&1; then
    fail 'LeetAnki Docker data already exists. Configure DATABASE_URL in .env to use it, then rerun setup.'
  fi

  password=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')
  POSTGRES_PASSWORD="$password" docker run --detach --name "$container" --restart unless-stopped \
    --publish 127.0.0.1:5433:5432 --volume "$volume:/var/lib/postgresql/data" \
    --env POSTGRES_USER=leet --env POSTGRES_DB=leet_anki --env POSTGRES_PASSWORD postgres:16 >/dev/null
  (umask 077; set -o noclobber; printf 'DATABASE_URL="postgres://leet:%s@127.0.0.1:5433/leet_anki"\n' "$password" > .env)
  unset password

  printf 'Waiting for PostgreSQL…\n'
  for ((attempt=0; attempt<30; attempt++)); do
    if docker exec "$container" pg_isready -h 127.0.0.1 -U leet -d leet_anki >/dev/null 2>&1; then break; fi
    sleep 2
  done
  ((attempt < 30)) || fail 'PostgreSQL did not become ready. Check docker logs leet-anki-db and rerun setup.'
else
  if "$desktop"; then
    node -e '
      const fs = require("node:fs");
      const { parseEnv } = require("node:util");
      const url = fs.existsSync(".env") ? parseEnv(fs.readFileSync(".env", "utf8")).DATABASE_URL?.trim() : undefined;
      process.exit(url && (process.env.DATABASE_URL === undefined || process.env.DATABASE_URL === url) ? 0 : 1);
    ' || fail 'Set DATABASE_URL in .env for the desktop launcher and remove any conflicting shell override.'
  else
    node -e 'if (require("node:fs").existsSync(".env")) process.loadEnvFile(".env"); process.exit(process.env.DATABASE_URL?.trim() ? 0 : 1)' ||
      fail 'Set DATABASE_URL in .env or in the shell, then rerun setup.'
  fi
fi

pnpm install --frozen-lockfile
pnpm db:migrate
pnpm seed

if "$desktop"; then
  pnpm desktop:install
  printf 'Open LeetAnki from your applications menu.\n'
else
  printf 'Run pnpm dev --hostname 127.0.0.1 and open http://localhost:3000.\n'
fi
