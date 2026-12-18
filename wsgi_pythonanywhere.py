"""Template for the PythonAnywhere WSGI file.

In the PythonAnywhere "Web" tab, open the WSGI configuration file, delete what is in it,
paste THIS file's contents, then change the three CHANGE-ME values. Save and press Reload.
(Do not keep real secrets in files you share or upload to GitHub.)
"""
import os
import sys

USERNAME = "CHANGE-ME-your-pythonanywhere-username"
PROJECT = f"/home/{USERNAME}/skillbridge-ai"

sys.path.insert(0, f"{PROJECT}/backend")

os.environ["APP_ENV"] = "development"                        # see docs/DEPLOY_PHONE.md, section "Development or production mode"
os.environ["JWT_SECRET"] = "CHANGE-ME-paste-40-random-characters"
os.environ["DATABASE_PATH"] = f"/home/{USERNAME}/skillbridge-data/skillbridge.db"   # outside the project folder so updates never touch it
os.environ["SITE_URL"] = f"https://{USERNAME}.pythonanywhere.com"
os.environ["ALLOW_SANDBOX_PAYMENTS"] = "1"
# os.environ["CONTACT_EMAIL"] = "you@example.com"
# os.environ["ANTHROPIC_API_KEY"] = "..."                    # optional, see the guide (free accounts may block it)

os.makedirs(os.path.dirname(os.environ["DATABASE_PATH"]), exist_ok=True)

from app import app as application  # noqa: E402  (PythonAnywhere looks for the name "application")
