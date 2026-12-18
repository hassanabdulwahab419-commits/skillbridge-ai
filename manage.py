"""Admin tasks (run where the app's DATABASE_PATH is set).

  python manage.py create-admin you@example.com "Your Name"
      Administrators cannot sign up on the website, so the first one is made here.
      The password is asked for without showing it.

  python manage.py demo-data
      Makes one demo customer, one demo worker and three funded TEST jobs so you can
      try every screen from a single phone. Not allowed when APP_ENV=production.
      The passwords are random and printed once.
"""
import getpass
import re
import secrets
import sys

from werkzeug.security import generate_password_hash

from skillbridge.auth import validate_password
from skillbridge.common import EMAIL_RE
from skillbridge.db import init_db
from skillbridge.config import settings
import sqlite3


def create_admin(email, name):
    email = email.strip().lower()
    if not EMAIL_RE.match(email):
        sys.exit("That is not a valid email address.")
    pw = getpass.getpass("Password: ")
    if pw != getpass.getpass("Repeat password: "):
        sys.exit("Passwords do not match.")
    problem = validate_password(pw)
    if problem:
        sys.exit(problem)
    init_db()
    conn = sqlite3.connect(settings.DB_PATH)
    try:
        conn.execute("INSERT INTO users (email, password_hash, role, full_name, email_verified) VALUES (?,?, 'admin', ?, 1)",
                     (email, generate_password_hash(pw), name))
        conn.commit()
    except sqlite3.IntegrityError:
        sys.exit("An account with that email already exists.")
    print(f"Administrator {email} created. Log in at /login.html")


DEMO_JOBS = [
    {"title": "Landing page for a small bakery", "department": "programming", "experience_level": "intermediate", "budget_amount": 120,
     "description": "Build a one-page website for a neighbourhood bakery with opening hours, a photo gallery and a simple order enquiry form. It must look good on phones.",
     "deliverables": ["Responsive one-page site", "Contact/order form", "Short setup notes"], "skills": ["Web Development"],
     "acceptance_criteria": "Works on a phone and a laptop, and the form sends an email or saves the enquiry."},
    {"title": "Logo and brand sheet for a coffee shop", "department": "graphic-design", "experience_level": "beginner", "budget_amount": 60,
     "description": "Design a simple logo in two colours for a new coffee shop, with a one-page brand sheet showing colours and fonts.",
     "deliverables": ["Logo in PNG and SVG", "One-page brand sheet"], "skills": ["Logo Design"],
     "acceptance_criteria": "Logo is readable at small sizes and the files open without special software."},
    {"title": "Automate weekly sales report", "department": "ai-automation", "experience_level": "expert", "budget_amount": 250,
     "description": "Write a script that reads our weekly sales spreadsheet, builds a short summary and emails it to the team every Monday morning.",
     "deliverables": ["Working script", "Scheduling instructions", "Handover notes"], "skills": [],
     "acceptance_criteria": "A test run on our sample spreadsheet produces a correct summary."},
]


def demo_data():
    if settings.is_production:
        sys.exit("demo-data is for testing only and is blocked when APP_ENV=production.")
    if not settings.ALLOW_SANDBOX_PAYMENTS:
        sys.exit("Set ALLOW_SANDBOX_PAYMENTS=1 so the demo jobs can be funded in test mode.")
    from skillbridge import create_app
    from skillbridge.common import reset_rate_limits
    init_db()
    c = create_app().test_client()
    api = lambda method, path, token=None, **kw: getattr(c, method)(
        "/api/v1" + path, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
    out = {}
    for role, name in (("customer", "Demo Customer"), ("worker", "Demo Worker")):
        reset_rate_limits()
        email = f"demo.{role}@demo.skillbridge.test"
        pw = "Demo" + secrets.token_urlsafe(9).replace("-", "x").replace("_", "y") + "7"
        r = api("post", "/auth/register", json={"full_name": name, "email": email, "password": pw, "role": role, "country": "Nigeria"})
        if r.status_code == 409 or (r.status_code == 400 and "already" in str(r.get_json())):
            sys.exit("Demo accounts already exist. Nothing changed.")
        if r.status_code != 201:
            sys.exit(f"Could not create the {role}: {r.get_json()}")
        d = r.get_json()
        api("post", "/auth/verify-email", json={"token": re.search(r"token=([\w-]+)", d["dev_verification_url"]).group(1)})
        out[role] = {"email": email, "password": pw, "token": d["token"]}
    skills = api("get", "/skills").get_json()["skills"]
    pick = [s for s in skills if s["name"] in ("Web Development", "Logo Design", "API Development")]
    r = api("patch", "/workers/me", out["worker"]["token"], json={
        "headline": "Web developer and designer", "experience_level": "intermediate", "availability": "available", "languages": "English, Hausa",
        "bio": "Demo account. Builds simple websites and brand graphics for small businesses.",
        "skills": [{"skill_id": s["id"], "level": "intermediate"} for s in pick]})
    if r.status_code != 200:
        sys.exit(f"Could not fill in the demo worker profile: {r.get_json()}")
    for job in DEMO_JOBS:
        r = api("post", "/jobs", out["customer"]["token"], json={**job, "positions_available": 1, "estimated_duration_days": 7})
        if r.status_code != 201:
            sys.exit(f"Could not create a demo job: {r.get_json()}")
        r = api("post", "/payments/fund-project", out["customer"]["token"], json={"job_id": r.get_json()["job"]["id"]})
        if r.status_code != 200:
            sys.exit(f"Could not fund a demo job: {r.get_json()}")
    print("Demo data created (TEST MODE, no real money).\n")
    for role in ("customer", "worker"):
        print(f"  {role:9} {out[role]['email']}   password: {out[role]['password']}")
    print("\nSave these now; the passwords are not shown again. Log in as each in a separate browser tab or private window.")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "create-admin":
        create_admin(sys.argv[2], " ".join(sys.argv[3:]) or "Administrator")
    elif len(sys.argv) == 2 and sys.argv[1] == "demo-data":
        demo_data()
    else:
        sys.exit(__doc__)
