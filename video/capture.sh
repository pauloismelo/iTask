# Starts the built app on a new local database, fills it with made-up data and captures the screens.
# Needs: docker compose up -d, and a build of the app (pnpm build). Run as: pnpm capture
set -e
cd "$(dirname "$0")/.."
set -a; eval "$(grep -E '^(DATABASE_URL|AUTH_DATABASE_URL|MIGRATION_DATABASE_URL)=' .env)"; set +a
OWNER="$MIGRATION_DATABASE_URL"
# Refuses any database that is not on this machine.
node -e '
const {Client}=require("pg");(async()=>{const c=new Client({connectionString:process.argv[1]});if(!["localhost","127.0.0.1"].includes(c.host))throw new Error("The database is not local.");await c.connect();await c.query("DROP DATABASE IF EXISTS itask_demo WITH (FORCE)");await c.query("CREATE DATABASE itask_demo");await c.end()})().catch(e=>{console.error(e.message);process.exit(1)})' "$OWNER"
export DATABASE_URL="${DATABASE_URL%/*}/itask_demo" AUTH_DATABASE_URL="${AUTH_DATABASE_URL%/*}/itask_demo" MIGRATION_DATABASE_URL="${OWNER%/*}/itask_demo"
export BETTER_AUTH_URL=http://localhost:3100 FIRST_ADMIN_EMAIL=alex@example.com
mkdir -p video/.demo
pnpm prisma migrate deploy >/dev/null
pnpm prisma db seed | grep -o 'http\S*/invite/\S*' > video/.demo/invite
pnpm exec next start --port 3100 > video/.demo/server.log 2>&1 &
trap 'pkill -f "next start --port 3100" || true; pkill -f next-server || true' EXIT
until curl -sf -o /dev/null http://localhost:3100/sign-in; do sleep 1; done
pnpm exec tsx video/capture.ts
