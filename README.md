# SkillBridge AI

**Connect Skills. Create Opportunities. Earn Globally.** A global, AI-assisted digital work marketplace (a Nexdata product).
Workers find funded jobs and get paid on approval. Customers post work, fund it, hire, review and pay. Admins moderate.

This repository implements the five releases in `docs/PRD.md`, with the honest differences listed below.

## What works

| PRD release | Built |
|---|---|
| 1. Core marketplace | Landing page, worker/customer registration, email verification, password reset, profiles and portfolio links, 8 departments and 28 skills, job posting, browsing with filters (public, no login), applications, worker and customer dashboards |
| 2. AI | Job generator, worker matching (score 0-100 with reasons), job recommendations, work assistant, submission quality check, task classification. AI **suggests; people decide**. Every output is stored |
| 3. Projects | Hire from applications, project workspace, messaging, milestones, work submission (links), revisions, approval, reviews |
| 4. Money | Funding, 15% platform commission, worker wallet and earnings, withdrawal requests, payment history, refunds, ledger that reconciles |
| 5. Admin | Analytics, user and worker management and verification, job moderation, AI-opportunity approval, disputes (release or refund), transactions, payouts, AI log, CSV reports, audit log |

Key rules enforced by the server (and covered by tests): only **funded** open jobs are public; AI-created opportunities
need funding **and** admin approval; email must be verified to post, apply, fund, message or withdraw; the worker's pay
is shown before applying; admins cannot be self-registered.

## Differences from the PRD (read this)

| PRD says | This build | Why / next step |
|---|---|---|
| Next.js + TypeScript | Plain HTML/CSS/JavaScript single-page app | Package installs were not possible when this was built, and it runs from a phone host. Move to Next.js later; the API is unchanged |
| FastAPI | Flask | Same reason. The API is versioned under `/api/v1` so a rewrite can keep it |
| PostgreSQL | SQLite at run time. `database/schema.sql` is PostgreSQL and was loaded on real PostgreSQL 16 | Switching the code's database layer to PostgreSQL is the main migration task |
| Real payments | **Sandbox only**: clearly labelled TEST MODE, no money moves. Blocked in production | Connect Paystack/Flutterwave with verified webhooks before real customers pay |
| File uploads | Links (Drive, GitHub, Figma, ...) | Needs object storage |
| Claude AI | Built-in rules engine by default. Calls Claude if `ANTHROPIC_API_KEY` is set | The Claude path is written but **has not been tested against the live API**; any failure falls back to rules |
| Email | Logged or shown on screen unless SMTP is set | SMTP code is untested against a real server |
| Fraud monitoring, skill assessments, certificates, social login | Not built. Rate limiting, audit log and moderation exist | Later releases |
| Testimonials, success stories | Not shown: there are no real ones yet | Add real ones after launch |

Terms and Privacy pages are **drafts** that need a lawyer's review.

## Run it on a computer

```bash
cd backend
pip install -r requirements.txt            # Flask and PyJWT
export JWT_SECRET="$(python -c 'import secrets; print(secrets.token_hex(32))')"
python app.py                              # http://localhost:5000
python manage.py create-admin you@example.com "Your Name"
python manage.py demo-data                 # optional: demo accounts and three funded test jobs
```

Tests: `pip install pytest && python -m pytest -q` (35 tests, including the whole hire-to-payout lifecycle).

## Put it online from a phone

See **`docs/DEPLOY_PHONE.md`**: upload the zip to PythonAnywhere, run one script, create the web app, press Reload.

## Folders

```
backend/skillbridge/   Flask app: auth, profiles, jobs, projects, messages, payments, ai, admin
backend/tests/         pytest suite
backend/manage.py      create-admin, demo-data
database/schema.sql    PostgreSQL schema (24 tables); pg_to_sqlite.py converts it for SQLite
frontend/              Static pages and the dashboard single-page app (js/)
deploy/                PythonAnywhere setup script
docs/                  PRD, API, database, UI guide, phone deployment guide
.env.example           Every setting, with comments
```

## Documents

`docs/API.md` (all endpoints) · `docs/DATABASE.md` · `docs/UI_GUIDELINES.md` · `docs/DEPLOY_PHONE.md` · `docs/PRD.md`

## Before real users

1. Real payment provider with webhook signature checks, and a reconciliation report.
2. SMTP email; set `APP_ENV=production`.
3. Lawyer-reviewed Terms and Privacy; confirm the commission and refund rules in writing.
4. Move to PostgreSQL if you expect more than a small number of users; add file storage.
5. Test the Claude integration with a real key, and decide what customer text may be sent to an AI provider.
6. An independent security review.
