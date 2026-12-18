"""Release 1: profiles, directory, jobs, funding visibility, applications."""
from conftest import JOB, funded_job, make_worker_ready


def test_worker_profile_and_directory(api):
    make_worker_ready(api, "dev1")
    me = api.get("/workers/me", "dev1").get_json()["profile"]
    assert me["complete"] and {s["name"] for s in me["skills"]} == {"Web Development", "JavaScript"}
    assert api.post("/workers/me/portfolio", "dev1", {"title": "Bakery site", "url": "https://example.com/x"}).status_code == 201
    assert api.post("/workers/me/portfolio", "dev1", {"title": "Bad", "url": "javascript:alert(1)"}).status_code == 400
    uid = me["id"]
    listing = api.get("/workers?q=web").get_json()
    assert any(w["id"] == uid for w in listing["workers"])
    assert "email" not in listing["workers"][0]
    assert api.get(f"/workers/{uid}").get_json()["worker"]["portfolio"][0]["title"] == "Bakery site"
    assert api.get("/workers?experience_level=expert").get_json()["total"] == 0
    assert api.patch("/workers/me", "dev1", {"experience_level": "wizard"}).status_code == 400
    assert api.patch("/workers/me", "dev1", {"skills": [99999]}).status_code == 400


def test_workers_without_profile_are_hidden(api):
    uid = api.signup("blank", "worker")
    assert all(w["id"] != uid for w in api.get("/workers").get_json()["workers"])


def test_customer_cannot_use_worker_endpoints(api):
    api.signup("cust0", "customer")
    assert api.get("/workers/me", "cust0").status_code == 403
    assert api.patch("/customers/me", "cust0", {"company_name": "Sweet Bakery", "website": "https://bakery.example"}).status_code == 200
    assert api.get("/customers/me", "cust0").get_json()["profile"]["company_name"] == "Sweet Bakery"


def test_job_validation(api):
    api.signup("cust1", "customer")
    for bad, field in (({"title": "Hi"}, "title"), ({"department": "cooking"}, "department"), ({"budget_amount": -5}, "budget_amount"),
                       ({"budget_amount": "abc"}, "budget_amount"), ({"deadline": "tomorrow"}, "deadline"), ({"skills": ["Juggling"]}, "skills"),
                       ({"experience_level": "god"}, "experience_level")):
        r = api.post("/jobs", "cust1", {**JOB, **bad})
        assert r.status_code == 400 and r.get_json()["field"] == field, (bad, r.get_json())


def test_unfunded_jobs_are_not_public(api):
    api.signup("cust2", "customer")
    jid = api.post("/jobs", "cust2", JOB).get_json()["job"]["id"]
    assert api.get(f"/jobs/{jid}").status_code == 404                       # anonymous
    assert api.get(f"/jobs/{jid}", "cust2").status_code == 200              # owner can see the draft
    assert all(j["id"] != jid for j in api.get("/jobs").get_json()["jobs"])
    assert api.patch(f"/jobs/{jid}", "cust2", {"title": "Build a better landing page"}).status_code == 200
    assert api.post("/payments/fund-project", "cust2", {"job_id": jid}).status_code == 200
    assert any(j["id"] == jid for j in api.get("/jobs").get_json()["jobs"])   # public once funded
    assert api.patch(f"/jobs/{jid}", "cust2", {"title": "Changed after funding"}).status_code == 409


def test_browse_filters_and_pay_disclosure(api):
    api.signup("cust3", "customer")
    a = funded_job(api, "cust3", title="Cheap logo job", department="graphic-design", skills=["Logo Design"], budget_amount=50, experience_level="beginner")
    funded_job(api, "cust3", title="Pricey backend job", budget_amount=900, experience_level="expert")
    names = lambda qs: {j["title"] for j in api.get("/jobs?" + qs).get_json()["jobs"]}   # noqa: E731
    assert names("department=graphic-design") == {"Cheap logo job"}
    assert "Pricey backend job" not in names("budget_max=100")
    assert names("q=pricey") == {"Pricey backend job"}
    assert "Cheap logo job" in names("experience_level=beginner")
    job = api.get(f"/jobs/{a}").get_json()["job"]
    assert job["worker_receives"] == 42.5 and job["commission_percent"] == 15            # disclosed before applying
    assert api.get("/jobs?q=%25").get_json()["total"] == 0                                  # LIKE wildcards are escaped


def test_apply_rules(api):
    api.signup("cust4", "customer")
    jid = funded_job(api, "cust4")
    make_worker_ready(api, "dev2")
    api.signup("raw", "worker")
    api.tokens["unv"] = api.post("/auth/register", json={"full_name": "Un Verified", "email": "unv2@example.com", "password": "Passw0rdX", "role": "worker"}).get_json()["token"]
    short = api.post(f"/jobs/{jid}/apply", "dev2", {"cover_message": "short"})
    assert short.status_code == 400
    assert api.post(f"/jobs/{jid}/apply", "raw", {"cover_message": "I would love to do this job for you."}).status_code == 409   # incomplete profile
    assert api.post(f"/jobs/{jid}/apply", "unv", {"cover_message": "I would love to do this job for you."}).status_code == 403   # unverified
    assert api.post(f"/jobs/{jid}/apply", "cust4", {"cover_message": "I would love to do this job for you."}).status_code == 403  # wrong role
    r = api.post(f"/jobs/{jid}/apply", "dev2", {"cover_message": "I have built many bakery sites and can start today.", "proposed_amount": 180})
    assert r.status_code == 201 and r.get_json()["match_score"] > 70
    assert api.post(f"/jobs/{jid}/apply", "dev2", {"cover_message": "I have built many bakery sites and can start today."}).status_code == 409
    apps = api.get(f"/jobs/{jid}/applications", "cust4").get_json()["applications"]
    assert len(apps) == 1 and apps[0]["full_name"].startswith("Dev2")
    assert api.get(f"/jobs/{jid}/applications", "dev2").status_code == 403
    assert api.get("/applications/mine", "dev2").get_json()["applications"][0]["job_title"] == JOB["title"]
    assert any(n["title"] == "New application" for n in api.get("/notifications", "cust4").get_json()["notifications"])


def test_save_and_cancel_refunds(api):
    api.signup("cust5", "customer")
    make_worker_ready(api, "dev3")
    jid = funded_job(api, "cust5")
    assert api.post(f"/jobs/{jid}/save", "dev3").status_code == 200
    assert api.get("/jobs/saved", "dev3").get_json()["jobs"][0]["id"] == jid
    assert api.delete(f"/jobs/{jid}/save", "dev3").status_code == 200
    r = api.post(f"/jobs/{jid}/cancel", "cust5")
    assert r.status_code == 200 and r.get_json()["refunded"] == 200
    assert api.get("/wallet", "cust5").get_json()["wallet"]["held_for_projects"] == 0
    assert api.get(f"/jobs/{jid}").status_code == 404
    other = api.signup("cust6", "customer")
    assert api.post(f"/jobs/{jid}/cancel", "cust6").status_code == 404                     # someone else's job


def test_job_recommendations_rank_by_match(api):
    from conftest import make_worker_ready, funded_job
    api.signup("rc", "customer")
    make_worker_ready(api, "rw")
    a = funded_job(api, "rc", title="Recommended one")
    b = funded_job(api, "rc", title="Recommended two")
    r = api.get("/jobs/recommended", "rw").get_json()["jobs"]            # the database is shared by all tests, so check membership
    ids = [j["id"] for j in r]
    assert a in ids and b in ids and len(r) <= 10
    assert all("match_score" in j and j["match_reasons"] for j in r)
    assert [j["match_score"] for j in r] == sorted((j["match_score"] for j in r), reverse=True)
    api.post(f"/jobs/{a}/apply", "rw", {"cover_message": "I would like to do this work, I have the right skills."})
    after = [j["id"] for j in api.get("/jobs/recommended", "rw").get_json()["jobs"]]
    assert a not in after and b in after                                   # applied jobs drop out
    assert api.get("/jobs/recommended", "rc").status_code == 403           # workers only
    assert api.get("/jobs/recommended").status_code == 401
