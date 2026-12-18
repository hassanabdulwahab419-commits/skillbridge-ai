"""Authentication, verification, password recovery, account data."""
import re

import pytest

from conftest import PW, sql


def test_register_creates_profile_and_audit(api):
    uid = api.signup("w1", "worker", verified=False)
    cid = api.signup("c1", "customer", verified=False)
    assert sql("SELECT 1 FROM worker_profiles WHERE user_id=?", (uid,))
    assert not sql("SELECT 1 FROM customer_profiles WHERE user_id=?", (uid,))
    assert sql("SELECT 1 FROM customer_profiles WHERE user_id=?", (cid,))
    assert sql("SELECT 1 FROM audit_logs WHERE user_id=? AND action='auth.register'", (uid,))


def test_duplicate_email_case_insensitive(api):
    api.signup("dup", "worker")
    r = api.post("/auth/register", json={"full_name": "Dup Two", "email": "DUP@example.com", "password": PW, "role": "customer"})
    assert r.status_code == 409 and r.get_json()["field"] == "email"


@pytest.mark.parametrize("override,field", [
    ({"role": "admin"}, "role"), ({"role": "freelancer"}, "role"), ({"password": "short1"}, "password"),
    ({"password": "onlyletters"}, "password"), ({"email": "nope"}, "email"), ({"full_name": "A"}, "full_name")])
def test_register_validation(api, override, field):
    body = {"full_name": "Valid Name", "email": "val@example.com", "password": PW, "role": "worker", **override}
    r = api.post("/auth/register", json=body)
    assert r.status_code == 400 and r.get_json()["field"] == field


def test_password_hashed_and_login(api):
    api.signup("log", "worker")
    assert sql("SELECT password_hash FROM users WHERE email='log@example.com'")[0][0].startswith("scrypt:")
    ok = api.post("/auth/login", json={"email": "LOG@example.com", "password": PW})
    bad = api.post("/auth/login", json={"email": "log@example.com", "password": "wrongpass1"})
    ghost = api.post("/auth/login", json={"email": "ghost@example.com", "password": PW})
    assert ok.status_code == 200 and bad.status_code == ghost.status_code == 401 and bad.get_json() == ghost.get_json()


def test_tokens_logout_and_suspension(api):
    uid = api.signup("tok", "worker")
    assert api.get("/auth/me", "tok").status_code == 200
    assert api.get("/auth/me").status_code == 401
    t = api.tokens["tok"]
    assert api.post("/auth/logout", "tok").status_code == 200
    assert api.get("/auth/me", "tok").status_code == 401           # revoked
    api.tokens["tok"] = api.post("/auth/login", json={"email": "tok@example.com", "password": PW}).get_json()["token"]
    sql("UPDATE users SET status='suspended' WHERE id=?", (uid,))
    assert api.get("/auth/me", "tok").status_code == 401
    assert api.post("/auth/login", json={"email": "tok@example.com", "password": PW}).status_code == 403
    assert t != api.tokens["tok"]


def test_email_verification_flow(api):
    d = api.post("/auth/register", json={"full_name": "Ver Ify", "email": "ver@example.com", "password": PW, "role": "worker"}).get_json()
    api.tokens["ver"] = d["token"]
    token = re.search(r"token=([\w-]+)", d["dev_verification_url"]).group(1)
    assert token not in sql("SELECT verification_token_hash FROM users WHERE email='ver@example.com'")[0][0]
    assert api.post("/auth/verify-email", json={"token": "bad"}).status_code == 400
    assert api.post("/auth/verify-email", json={"token": token}).status_code == 200
    assert api.get("/auth/me", "ver").get_json()["user"]["email_verified"] is True
    assert api.post("/auth/verify-email", json={"token": token}).status_code == 400      # single use


def test_unverified_user_blocked_from_key_actions(api):
    api.signup("unv", "customer", verified=False)
    r = api.post("/jobs", "unv", {})
    assert r.status_code == 403 and "verify" in r.get_json()["error"].lower()


def test_expired_and_resent_links(api):
    d = api.post("/auth/register", json={"full_name": "Exp Ired", "email": "exp@example.com", "password": PW, "role": "worker"}).get_json()
    api.tokens["exp"] = d["token"]
    old = re.search(r"token=([\w-]+)", d["dev_verification_url"]).group(1)
    new = re.search(r"token=([\w-]+)", api.post("/auth/resend-verification", "exp").get_json()["dev_verification_url"]).group(1)
    assert api.post("/auth/verify-email", json={"token": old}).status_code == 400
    sql("UPDATE users SET verification_expires_at='2000-01-01 00:00:00' WHERE email='exp@example.com'")
    assert api.post("/auth/verify-email", json={"token": new}).status_code == 400


def test_password_reset(api):
    api.signup("rst", "worker")
    out = api.post("/auth/forgot-password", json={"email": "rst@example.com"}).get_json()
    ghost = api.post("/auth/forgot-password", json={"email": "nobody@example.com"}).get_json()
    assert "dev_reset_url" in out and "dev_reset_url" not in ghost and out["message"] == ghost["message"]
    token = re.search(r"token=([\w-]+)", out["dev_reset_url"]).group(1)
    assert api.post("/auth/reset-password", json={"token": token, "password": "weak"}).status_code == 400
    assert api.post("/auth/reset-password", json={"token": token, "password": "NewPassw0rd"}).status_code == 200
    assert api.post("/auth/reset-password", json={"token": token, "password": "NewPassw0rd2"}).status_code == 400   # single use
    assert api.post("/auth/login", json={"email": "rst@example.com", "password": PW}).status_code == 401
    assert api.post("/auth/login", json={"email": "rst@example.com", "password": "NewPassw0rd"}).status_code == 200


def test_password_reset_signs_out_old_sessions(api):
    import time
    api.signup("old", "worker")
    assert api.get("/auth/me", "old").status_code == 200
    time.sleep(1.1)                     # token times have one-second resolution
    out = api.post("/auth/forgot-password", json={"email": "old@example.com"}).get_json()
    token = re.search(r"token=([\w-]+)", out["dev_reset_url"]).group(1)
    assert api.post("/auth/reset-password", json={"token": token, "password": "NewPassw0rd"}).status_code == 200
    assert api.get("/auth/me", "old").status_code == 401                      # the old session is dead
    fresh = api.post("/auth/login", json={"email": "old@example.com", "password": "NewPassw0rd"}).get_json()["token"]
    api.tokens["old"] = fresh
    assert api.get("/auth/me", "old").status_code == 200


def test_rate_limit(api):
    from skillbridge.config import settings
    old, settings.RATE_LIMIT = settings.RATE_LIMIT, 3
    try:
        codes = [api.post("/auth/login", json={"email": "x@y.zz", "password": "abcdefg1"}).status_code for _ in range(5)]
    finally:
        settings.RATE_LIMIT = old
    assert codes == [401, 401, 401, 429, 429]


def test_account_export_and_delete(api):
    api.signup("gone", "worker")
    assert api.get("/account/export", "gone").get_json()["user"]["email"] == "gone@example.com"
    assert api.post("/account/delete", "gone", {"password": "wrong"}).status_code == 403
    assert api.post("/account/delete", "gone", {"password": PW}).status_code == 200
    assert api.get("/auth/me", "gone").status_code == 401
    row = sql("SELECT status, email, full_name FROM users WHERE email LIKE 'deleted-%'")[-1]
    assert row["status"] == "deleted" and row["full_name"] == "Deleted user"


def test_static_and_unknown_routes(api):
    assert api.c.get("/").status_code == 200
    assert api.get("/nope").status_code == 404 and api.get("/nope").get_json()["error"]
    assert api.c.get("/api/v1/auth/login").status_code == 404          # POST-only; a GET gets the JSON not-found
    assert api.c.get("/api/v1/auth/login").get_json()["error"]
