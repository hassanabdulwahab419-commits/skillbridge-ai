#!/usr/bin/env bash
# One-command setup for PythonAnywhere. Run it from a Bash console, inside the unzipped project folder:
#
#     bash deploy/pythonanywhere_setup.sh
#
# It creates a virtualenv, installs the two packages the app needs, makes a data folder outside the
# project (so updating the code never touches your database), makes a random secret once, creates the
# database, and writes a ready-to-use WSGI file for the Web tab.
#
# Options (put them before "bash"):  PYV=3.12  APP_ENV=production  PA_DOMAIN=eu.pythonanywhere.com
set -euo pipefail

PYV="${PYV:-3.13}"                                  # must match the Python version you pick on the Web tab
APP_ENV="${APP_ENV:-development}"
PA_DOMAIN="${PA_DOMAIN:-pythonanywhere.com}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USERNAME="${USER:-$(whoami)}"
DATA="$HOME/skillbridge-data"
VENV="$HOME/.virtualenvs/skillbridge"

say() { printf '\n== %s\n' "$*"; }

say "1/5 Checking Python $PYV"
PY="$(command -v "python$PYV" || true)"
if [ -z "$PY" ]; then
  echo "python$PYV was not found. Python versions here:"; ls /usr/bin/python3.* 2>/dev/null | grep -v config || true
  echo "Run again with one of them, for example:  PYV=3.12 bash deploy/pythonanywhere_setup.sh"; exit 1
fi

say "2/5 Creating the virtualenv and installing packages (about a minute)"
if [ ! -x "$VENV/bin/python" ]; then "$PY" -m venv "$VENV"; fi
if [ "${SKIP_PIP:-0}" != "1" ]; then
  "$VENV/bin/pip" install --quiet --upgrade pip
  "$VENV/bin/pip" install --quiet -r "$HERE/backend/requirements.txt"
fi

say "3/5 Making the data folder and the secret"
mkdir -p "$DATA"; chmod 700 "$DATA"
if [ ! -s "$DATA/jwt_secret" ]; then
  "$PY" -c "import secrets; print(secrets.token_hex(32))" > "$DATA/jwt_secret"; chmod 600 "$DATA/jwt_secret"
  echo "Created a new random secret (kept in $DATA/jwt_secret)."
else
  echo "Keeping the existing secret, so people stay logged in."
fi
SECRET="$(cat "$DATA/jwt_secret")"
DB="$DATA/skillbridge.db"

say "4/5 Writing the WSGI file for the Web tab"
OUT="$DATA/wsgi_for_web_tab.py"
cat > "$OUT" <<PYEOF
import os
import sys

sys.path.insert(0, "$HERE/backend")

os.environ["APP_ENV"] = "$APP_ENV"
os.environ["JWT_SECRET"] = "$SECRET"
os.environ["DATABASE_PATH"] = "$DB"
os.environ["SITE_URL"] = "https://$USERNAME.$PA_DOMAIN"
os.environ["ALLOW_SANDBOX_PAYMENTS"] = "1"
# os.environ["CONTACT_EMAIL"] = "you@example.com"
# os.environ["ANTHROPIC_API_KEY"] = "..."

from app import app as application  # noqa: E402
PYEOF
chmod 600 "$OUT"
TARGET=""
for f in /var/www/"${USERNAME}"*_wsgi.py; do [ -e "$f" ] && TARGET="$f" && break; done
if [ -n "$TARGET" ] && [ -w "$TARGET" ]; then
  cp "$TARGET" "$TARGET.bak" && cp "$OUT" "$TARGET"
  echo "Updated $TARGET (a backup is next to it). Just press Reload on the Web tab."
else
  echo "Web app not created yet, or its file is not writable. After you create it, open the WSGI file link on the Web tab,"
  echo "delete everything in it, and paste the content of:  $OUT"
fi

say "5/5 Creating the database"
APP_ENV="$APP_ENV" JWT_SECRET="$SECRET" DATABASE_PATH="$DB" "$VENV/bin/python" -c \
  "import sys; sys.path.insert(0, '$HERE/backend'); from skillbridge.db import init_db; init_db(); print('Database ready.')"

cat <<MSG

All set. Fill these in on the Web tab:
  Python version : $PYV
  Source code    : $HERE
  Virtualenv     : $VENV

Next, make your administrator login (it asks for a password; typing is hidden):
  cd $HERE/backend
  DATABASE_PATH=$DB $VENV/bin/python manage.py create-admin you@example.com "Your Name"

Optional, to try every screen with test accounts:
  APP_ENV=development ALLOW_SANDBOX_PAYMENTS=1 DATABASE_PATH=$DB $VENV/bin/python manage.py demo-data
MSG
