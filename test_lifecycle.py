"""Releases 2-5: AI, projects, messaging, payments, payouts, disputes, admin. The money must add up."""
from conftest import funded_job, make_worker_ready, sql

APPLY = {"cover_message": "I have built many bakery sites and can start today."}


def hire(api, customer, worker, **job_over):
    jid = funded_job(api, customer, **job_over)
    app_id = api.post(f"/jobs/{jid}/apply", worker, APPLY).get_json()["application_id"]
    pid = api.post(f"/applications/{app_id}/accept", customer).get_json()["assignment_id"]
    return jid, pid


def test_full_lifecycle_and_money_split(api):
    api.make_admin()
    api.signup("cl", "customer")
    make_worker_ready(api, "wk")
    jid, pid = hire(api, "cl", "wk")

    # accepting created the assignment, a conversation and moved the job to in_progress
    assert api.get(f"/jobs/{jid}", "cl").get_json()["job"]["status"] == "in_progress"
    assert api.get(f"/jobs/{jid}").status_code == 404                                    # no longer public
    proj = api.get(f"/projects/{pid}", "wk").get_json()["project"]
    assert proj["agreed_amount"] == 200 and proj["worker_receives"] == 170 and proj["platform_fee"] == 30
    assert api.get("/wallet", "wk").get_json()["wallet"]["in_progress"] == 170

    # messaging
    cid = proj["conversation_id"]
    assert api.post(f"/conversations/{cid}/messages", "wk", {"body": "Hello! Any brand colours?"}).status_code == 201
    msgs = api.get(f"/conversations/{cid}/messages", "cl").get_json()["messages"]
    assert msgs[-1]["body"].startswith("Hello") and len(msgs) == 2
    assert api.get("/conversations", "cl").get_json()["conversations"][0]["unread"] == 0
    api.signup("snoop", "customer")
    assert api.get(f"/conversations/{cid}/messages", "snoop").status_code == 404        # not a participant
    assert api.get(f"/projects/{pid}", "snoop").status_code == 404

    # milestones, AI help, submit
    assert api.post(f"/projects/{pid}/milestones", "cl", {"title": "Design", "amount": 100}).status_code == 201
    assert api.post(f"/projects/{pid}/milestones", "cl", {"title": "Too much", "amount": 150}).status_code == 400
    assert api.post(f"/ai/assistant", "wk", {"assignment_id": pid, "message": "How should I start?"}).get_json()["engine"] == "rules"
    assert api.post(f"/projects/{pid}/approve", "cl").status_code == 409                # nothing submitted yet
    assert api.post(f"/projects/{pid}/submit", "wk", {"notes": "Done: responsive landing page code and an order form that emails you.", "file_url": "https://example.com/repo"}).status_code == 201
    sid = api.get(f"/projects/{pid}", "cl").get_json()["project"]["submissions"][0]["id"]

    # AI quality check is advisory and stored
    rv = api.post("/ai/review-submission", "cl", {"submission_id": sid}).get_json()["review"]
    assert rv["advisory"] and all(c["mentioned"] for c in rv["coverage"])
    assert api.get(f"/projects/{pid}", "cl").get_json()["project"]["submissions"][0]["ai_review"]["advisory"]

    # revision loop
    assert api.post(f"/projects/{pid}/request-revision", "cl", {"note": "Please add the bakery logo."}).status_code == 200
    assert api.get(f"/projects/{pid}", "wk").get_json()["project"]["status"] == "revision_requested"
    assert "Revision requested" in api.get(f"/conversations/{cid}/messages", "wk").get_json()["messages"][-1]["body"]
    assert api.post(f"/projects/{pid}/submit", "wk", {"notes": "Logo added as requested, please check again.", "file_url": "https://example.com/repo2"}).status_code == 201

    # approve: pays 170 + 30
    assert api.post(f"/projects/{pid}/approve", "wk").status_code == 403
    r = api.post(f"/projects/{pid}/approve", "cl")
    assert r.status_code == 200 and r.get_json()["completed"]
    assert api.get(f"/jobs/{jid}", "cl").get_json()["job"]["status"] == "completed"
    w = api.get("/wallet", "wk").get_json()["wallet"]
    assert w["total_earned"] == 170 and w["available"] == 170 and w["in_progress"] == 0
    c = api.get("/wallet", "cl").get_json()["wallet"]
    assert c["total_funded"] == 200 and c["total_spent"] == 200 and c["held_for_projects"] == 0
    assert sql("SELECT SUM(amount) s FROM transactions WHERE type='platform_commission'")[0]["s"] >= 30
    assert api.post(f"/projects/{pid}/approve", "cl").status_code == 409               # cannot pay twice
    assert api.get("/payments/history", "wk").get_json()["transactions"][0]["type"] == "worker_earning"

    # reviews update the worker's rating once, from both sides
    assert api.post(f"/projects/{pid}/review", "cl", {"rating": 5, "comment": "Great work"}).status_code == 201
    assert api.post(f"/projects/{pid}/review", "cl", {"rating": 1}).status_code == 409
    assert api.post(f"/projects/{pid}/review", "wk", {"rating": 4}).status_code == 201
    assert api.post(f"/projects/{pid}/review", "wk", {"rating": 9}).status_code in (400, 409)
    wid = api.get("/workers/me", "wk").get_json()["profile"]
    assert wid["rating_avg"] == 5 and wid["rating_count"] == 1 and wid["completed_projects"] == 1

    # payouts
    assert api.post("/payouts/request", "wk", {"amount": 500, "destination": "GTBank"}).status_code == 400   # over balance
    assert api.post("/payouts/request", "wk", {"amount": 2, "destination": "GTBank"}).status_code == 400     # under minimum
    assert api.post("/payouts/request", "wk", {"amount": 100, "destination": "GTBank, A Worker"}).status_code == 201
    assert api.get("/wallet", "wk").get_json()["wallet"]["available"] == 70
    payout_id = api.get("/payouts", "wk").get_json()["payouts"][0]["id"]
    assert api.post(f"/admin/payouts/{payout_id}/status", "wk", {"status": "paid"}).status_code == 403
    assert api.post(f"/admin/payouts/{payout_id}/status", "boss", {"status": "failed"}).status_code == 200
    assert api.get("/wallet", "wk").get_json()["wallet"]["available"] == 170             # failed payout frees the money
    assert api.post(f"/admin/payouts/{payout_id}/status", "boss", {"status": "paid"}).status_code == 409
    p2 = api.post("/payouts/request", "wk", {"amount": 170, "destination": "GTBank"}).get_json()["payout_id"]
    assert api.post(f"/admin/payouts/{p2}/status", "boss", {"status": "paid"}).status_code == 200
    w = api.get("/wallet", "wk").get_json()["wallet"]
    assert w["available"] == 0 and w["withdrawn"] == 170

    # ledger reconciles: funding in = earnings + commission out, no money created or lost
    t = {r["type"]: r["s"] for r in sql("SELECT type, SUM(amount) s FROM transactions WHERE job_id=? GROUP BY type", (jid,))}
    assert t["funding"] == t["worker_earning"] + t["platform_commission"] == 200

    # admin analytics see it
    a = api.get("/admin/analytics", "boss").get_json()["analytics"]
    assert a["completed_projects"] >= 1 and a["platform_revenue"] >= 30 and a["funded_jobs"] >= 1
    assert api.get("/admin/analytics", "cl").status_code == 403
    csv = api.get("/admin/reports?type=revenue&format=csv", "boss")
    assert csv.mimetype == "text/csv" and b"platform_revenue" in csv.data


def test_milestone_flow_completes_only_when_all_approved(api):
    api.signup("cm", "customer")
    make_worker_ready(api, "wm")
    jid, pid = hire(api, "cm", "wm")
    m1 = api.post(f"/projects/{pid}/milestones", "cm", {"title": "Part 1", "amount": 80}).get_json()["milestone_id"]
    m2 = api.post(f"/projects/{pid}/milestones", "cm", {"title": "Part 2", "amount": 120}).get_json()["milestone_id"]
    for m, expect_done in ((m1, False), (m2, True)):
        assert api.post(f"/projects/{pid}/submit", "wm", {"notes": "Finished this part of the work.", "milestone_id": m}).status_code == 201
        r = api.post(f"/projects/{pid}/approve", "cm").get_json()
        assert r["completed"] is expect_done
    assert api.get("/wallet", "wm").get_json()["wallet"]["total_earned"] == 170


def test_multiple_positions_and_funding_total(api):
    api.signup("cp", "customer")
    for n in ("wa", "wb", "wc"):
        make_worker_ready(api, n)
    jid = funded_job(api, "cp", positions_available=2, budget_amount=100)
    assert api.get("/wallet", "cp").get_json()["wallet"]["total_funded"] >= 200
    ids = [api.post(f"/jobs/{jid}/apply", n, APPLY).get_json()["application_id"] for n in ("wa", "wb", "wc")]
    assert api.post(f"/applications/{ids[0]}/accept", "cp").status_code == 201
    assert api.get(f"/jobs/{jid}").status_code == 200                                    # one position still open
    assert api.post(f"/applications/{ids[1]}/accept", "cp").status_code == 201
    assert api.post(f"/applications/{ids[2]}/accept", "cp").status_code == 409           # full
    assert sql("SELECT status FROM applications WHERE id=?", (ids[2],))[0]["status"] == "rejected"


def test_dispute_resolution_both_ways(api):
    api.make_admin()
    api.signup("cd", "customer")
    make_worker_ready(api, "wd")
    _, p_release = hire(api, "cd", "wd")
    assert api.post(f"/projects/{p_release}/dispute", "wd", {"reason": "short"}).status_code == 400
    assert api.post(f"/projects/{p_release}/dispute", "wd", {"reason": "The customer is ignoring my delivered work completely."}).status_code == 201
    assert api.get(f"/projects/{p_release}", "cd").get_json()["project"]["status"] == "disputed"
    did = api.get("/admin/disputes", "boss").get_json()["disputes"][0]["id"]
    assert api.post(f"/admin/disputes/{did}/resolve", "cd", {"decision": "release", "resolution": "nope nope nope"}).status_code == 403
    assert api.post(f"/admin/disputes/{did}/resolve", "boss", {"decision": "release", "resolution": "Work was delivered as agreed."}).status_code == 200
    assert api.get("/wallet", "wd").get_json()["wallet"]["total_earned"] == 170
    assert api.post(f"/admin/disputes/{did}/resolve", "boss", {"decision": "refund", "resolution": "Changed my mind again."}).status_code == 409

    _, p_refund = hire(api, "cd", "wd")
    api.post(f"/projects/{p_refund}/dispute", "cd", {"reason": "The worker has disappeared and delivered nothing at all."})
    did2 = api.get("/admin/disputes", "boss").get_json()["disputes"][0]["id"]
    assert api.post(f"/admin/disputes/{did2}/resolve", "boss", {"decision": "refund", "resolution": "Nothing was delivered."}).status_code == 200
    assert api.get("/wallet", "wd").get_json()["wallet"]["total_earned"] == 170          # unchanged
    c = api.get("/wallet", "cd").get_json()["wallet"]
    assert c["total_refunded"] == 200 and c["held_for_projects"] == 0


def test_ai_generator_matching_and_limits(api):
    api.signup("ca", "customer")
    make_worker_ready(api, "wx")
    r = api.post("/ai/generate-job", "ca", {"description": "I need a simple chatbot for my shop that answers questions about opening hours.\n- Chatbot deployed on website\n- Short guide"})
    d = r.get_json()
    assert r.status_code == 200 and d["draft"]["department"] == "ai-automation" and d["draft"]["engine"] == "rules"
    assert d["draft"]["deliverables"] == ["Chatbot deployed on website", "Short guide"] and d["draft"]["suggested_budget"] >= 20
    assert api.post("/ai/generate-job", "ca", {"description": "too short"}).status_code == 400
    assert api.post("/ai/generate-job", "wx", {"description": "x" * 50}).status_code == 403
    # a draft becomes a job only when the customer posts it, and is linked as approved by them
    draft = {**d["draft"], "budget_amount": d["draft"]["suggested_budget"], "department": d["draft"]["department"]}
    job = api.post("/jobs", "ca", {**draft, "ai_generation_id": d["generation_id"]}).get_json()["job"]
    assert sql("SELECT status, job_id FROM ai_generations WHERE id=?", (d["generation_id"],))[0]["job_id"] == job["id"]
    assert job["status"] == "draft" and job["funding_status"] == "unfunded"
    jid = funded_job(api, "ca")
    m = api.post("/ai/match-workers", "ca", {"job_id": jid}).get_json()["matches"]
    assert m and m[0]["score"] <= 100 and m[0]["reasons"]
    assert api.post("/ai/match-workers", "wx", {"job_id": jid}).status_code == 403
    from skillbridge.config import settings
    old, settings.AI_RATE_LIMIT = settings.AI_RATE_LIMIT, 1
    try:
        from skillbridge.common import reset_rate_limits
        reset_rate_limits()
        assert api.post("/ai/generate-job", "ca", {"description": "x" * 50}).status_code == 200
        assert api.post("/ai/generate-job", "ca", {"description": "x" * 50}).status_code == 429
    finally:
        settings.AI_RATE_LIMIT = old


def test_admin_opportunity_needs_funding_and_approval(api):
    api.make_admin()
    cid = api.signup("co", "customer")
    skills = ["Web Development"]
    from conftest import JOB
    r = api.post("/admin/jobs", "boss", {**JOB, "customer_id": cid, "skills": skills})
    jid = r.get_json()["job"]["id"]
    assert r.get_json()["job"]["source"] == "ai_generated" and api.get(f"/jobs/{jid}").status_code == 404
    api.post("/payments/fund-project", "co", {"job_id": jid})
    assert api.get(f"/jobs/{jid}").status_code == 404                                    # funded but not yet approved
    assert api.post(f"/admin/jobs/{jid}/approve", "co").status_code == 403
    assert api.post(f"/admin/jobs/{jid}/approve", "boss").get_json()["live"] is True
    assert api.get(f"/jobs/{jid}").status_code == 200


def test_admin_user_controls_and_audit(api):
    api.make_admin()
    uid = api.signup("bad", "worker")
    assert api.patch(f"/admin/users/{uid}", "boss", {"status": "suspended"}).status_code == 200
    assert api.get("/auth/me", "bad").status_code == 401
    assert api.patch(f"/admin/users/{uid}", "boss", {"status": "active"}).status_code == 200
    me = api.get("/auth/me", "boss").get_json()["user"]["id"]
    assert api.patch(f"/admin/users/{me}", "boss", {"status": "suspended"}).status_code == 409
    assert api.post(f"/admin/workers/{uid}/verify", "boss", {"verified": True}).status_code == 200
    assert api.get("/admin/users?role=worker&q=bad", "boss").get_json()["users"][0]["worker_verified"] == 1
    assert any(l["action"] == "admin.user_suspended" for l in api.get("/admin/audit-logs", "boss").get_json()["logs"])
    assert api.get("/admin/users", "bad").status_code == 403


def test_production_blocks_sandbox_payments(api):
    from skillbridge.config import settings
    api.signup("cs", "customer")
    jid = api.post("/jobs", "cs", __import__("conftest").JOB).get_json()["job"]["id"]
    old = settings.ALLOW_SANDBOX_PAYMENTS
    settings.ALLOW_SANDBOX_PAYMENTS = False
    try:
        assert api.post("/payments/fund-project", "cs", {"job_id": jid}).status_code == 503
    finally:
        settings.ALLOW_SANDBOX_PAYMENTS = old
    assert api.get("/jobs/%d" % jid, "cs").get_json()["job"]["funding_status"] == "unfunded"
