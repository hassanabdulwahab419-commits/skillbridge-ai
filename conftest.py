"""Shared test setup. Environment is configured before the app is imported."""
import os
import re
import sqlite3
import sys
import tempfile
from pathlib import Path

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_PATH"] = str(Path(_tmp) / "test.db")
os.environ["JWT_SECRET"] = "test-secret-that-is-at-least-32-bytes-long"
os.environ["RATE_LIMIT"] = "1000"
os.environ["AI_RATE_LIMIT"] = "1000"
os.environ.pop("ANTHROPIC_API_KEY", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402
from werkzeug.security import generate_password_hash  # noqa: E402

from skillbridge import create_app  # noqa: E402
from skillbridge.common import reset_rate_limits  # noqa: E402

_app = create_app()
PW = "Passw0rdX"


def sql(query, args=()):
    c = sqlite3.connect(os.environ["DATABASE_PATH"])
    c.row_factory = sqlite3.Row
    try:
        rows = c.execute(query, args).fetchall()
        c.commit()
        return rows
    finally:
        c.close()


class Api:
    def __init__(self, client):
        self.c = client
        self.tokens = {}

    def call(self, method, path, who=None, **kw):
        headers = {"Authorization": f"Bearer {self.tokens[who]}"} if who else {}
        return getattr(self.c, method)("/api/v1" + path, headers=headers, **kw)

    def get(self, path, who=None, **kw): return self.call("get", path, who, **kw)
    def post(self, path, who=None, json=None, **kw): return self.call("post", path, who, json=json or {}, **kw)
    def patch(self, path, who=None, json=None): return self.call("patch", path, who, json=json or {})
    def delete(self, path, who=None): return self.call("delete", path, who)

    def signup(self, name, role, verified=True):
        email = f"{name}@example.com"
        r = self.post("/auth/register", json={"full_name": name.title() + " Tester", "email": email, "password": PW, "role": role})
        assert r.status_code == 201, r.get_json()
        d = r.get_json()
        self.tokens[name] = d["token"]
        if verified:
            token = re.search(r"token=([\w-]+)", d["dev_verification_url"]).group(1)
            assert self.post("/auth/verify-email", json={"token": token}).status_code == 200
        return d["user"]["id"]

    def make_admin(self, name="boss"):
        sql("INSERT OR IGNORE INTO users (email, password_hash, role, full_name, email_verified) VALUES (?,?,?,?,1)",
            (f"{name}@example.com", generate_password_hash(PW), "admin", "Admin Boss"))
        r = self.post("/auth/login", json={"email": f"{name}@example.com", "password": PW})
        self.tokens[name] = r.get_json()["token"]
        return r.get_json()["user"]["id"]


@pytest.fixture(scope="session")
def app():
    return _app


@pytest.fixture()
def api(app):
    reset_rate_limits()
    return Api(app.test_client())


JOB = {"title": "Build a landing page", "description": "Create a responsive landing page for our bakery with an order form and a gallery.",
       "department": "programming", "experience_level": "intermediate", "budget_amount": 200, "estimated_duration_days": 7,
       "deliverables": ["Responsive landing page code", "Order form that emails us"], "skills": ["Web Development", "JavaScript"],
       "acceptance_criteria": "Works on phones and the form sends emails."}


def make_worker_ready(api, name):
    """Sign up a verified worker with a complete profile."""
    api.signup(name, "worker")
    skills = {s["name"]: s["id"] for s in api.get("/skills").get_json()["skills"]}
    r = api.patch("/workers/me", name, {"headline": "Web developer", "bio": "I build fast websites.", "experience_level": "intermediate",
                                         "skills": [{"skill_id": skills["Web Development"], "level": "expert"}, {"skill_id": skills["JavaScript"]}]})
    assert r.status_code == 200, r.get_json()


def funded_job(api, customer, **over):
    jid = api.post("/jobs", customer, {**JOB, **over}).get_json()["job"]["id"]
    assert api.post("/payments/fund-project", customer, {"job_id": jid}).status_code == 200
    return jid
