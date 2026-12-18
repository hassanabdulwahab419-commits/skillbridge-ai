# API reference

Base URL: `/api/v1`. JSON in, JSON out. Errors look like `{"error": "message", "field": "name"}` (`field` is optional).
Authenticated calls send `Authorization: Bearer <token>`; the token comes from register or login and lasts 24 hours.
Roles: **public** (no login), **login** (any user), **worker**, **customer**, **admin**. "**verified**" means the user's email must be confirmed.
Lists accept `page` and `per_page` (max 50) and return `total`, `page`, `per_page`.
Rate limits: auth endpoints per IP per minute; AI endpoints per user per hour (429 when exceeded).

## Authentication

| Method and path | Who | What |
|---|---|---|
| POST `/auth/register` | public | `full_name, email, password, role (worker|customer), country?` returns `token, user` (and `dev_verification_url` in development) |
| POST `/auth/login` | public | `email, password` returns `token, user` |
| POST `/auth/logout` | login | Revokes the current token |
| GET `/auth/me` | login | Current user |
| POST `/auth/verify-email` | public | `token` from the email link |
| POST `/auth/resend-verification` | login | New link |
| POST `/auth/forgot-password` | public | `email`; always the same answer (no account guessing) |
| POST `/auth/reset-password` | public | `token, password`; signs out every older session |
| GET `/account/export` | login | Your data as JSON |
| POST `/account/delete` | login | `password`; anonymises personal data, keeps payment records. Blocked while you have active work, open funded jobs or a payout in progress |
| GET `/config` | public | Site name, currency, commission %, minimum payout, test-mode flag, AI engine, contact email |

## Profiles, departments, skills

| Method and path | Who | What |
|---|---|---|
| GET `/departments`, `/skills` | public | Lists |
| GET `/workers` | public | Directory of complete profiles. Filters `q, department, experience_level, availability` |
| GET `/workers/<id>`, `/workers/<id>/portfolio` | public | Public profile |
| GET, PATCH `/workers/me` | worker | Own profile; PATCH takes `headline, bio, experience_level, availability, languages, timezone, country, portfolio_url, skills:[{skill_id, level}]` |
| POST `/workers/me/portfolio`, DELETE `/workers/me/portfolio/<id>` | worker | Portfolio links |
| GET, PATCH `/customers/me` | customer | Business profile |

## Jobs and applications

| Method and path | Who | What |
|---|---|---|
| GET `/jobs` | public | Only **open and funded** jobs. Filters `q, department, experience_level, budget_min, budget_max, sort` |
| GET `/jobs/<id>` | public | Detail. Unfunded jobs are visible only to the owner, an admin or a hired worker. Shows `worker_receives` |
| GET `/jobs/recommended` | worker | Top 10 by match score, excluding jobs already applied to |
| GET `/jobs/saved`, POST/DELETE `/jobs/<id>/save` | worker | Bookmarks |
| POST `/jobs` | customer, verified | Create a draft. `title, description, department, experience_level, skills, deliverables, acceptance_criteria, budget_amount, positions_available, estimated_duration_days, deadline, payment_terms, ai_generation_id?` |
| PATCH `/jobs/<id>` | customer, verified | Edit a **draft** only |
| POST `/jobs/<id>/cancel` | customer | Cancels and refunds funding if no work started |
| GET `/jobs/mine` | customer | Own jobs with application counts and `funding_total` |
| POST `/jobs/<id>/apply` | worker, verified | `cover_message (20+ chars), proposed_amount?` returns `match_score` |
| GET `/jobs/<id>/applications` | customer (owner), admin | Applicants ranked by match |
| GET `/applications/mine` | worker | Own applications |
| POST `/applications/<id>/withdraw` | worker | |
| POST `/applications/<id>/shortlist`, `/reject` | customer | |
| POST `/applications/<id>/accept` | customer, verified | Hires the worker at the job's fixed price; opens a project and a conversation |

## Projects

| Method and path | Who | What |
|---|---|---|
| GET `/projects`, `/projects/<id>` | login | Your projects (worker or customer); detail has brief, milestones, submissions, reviews, dispute |
| POST `/projects/<id>/milestones` | customer | `title, amount?, due_date?` |
| POST `/projects/<id>/milestones/<mid>/start` | worker | |
| POST `/projects/<id>/submit` | worker | `notes, file_url?, milestone_id?` |
| POST `/projects/<id>/request-revision` | customer | `note` |
| POST `/projects/<id>/approve` | customer | Releases payment: worker earning + platform commission recorded |
| POST `/projects/<id>/review` | login | `rating 1-5, comment?`; one per person per project, only after completion |
| POST `/projects/<id>/dispute` | login | `reason`; pauses the project |
| GET, POST `/conversations`, GET/POST `/conversations/<id>/messages` | login (start: verified) | Messaging |
| GET `/notifications`, POST `/notifications/read` | login | In-app notifications |

## Money

| Method and path | Who | What |
|---|---|---|
| POST `/payments/fund-project` | customer, verified | `job_id`. **Sandbox only** (test mode); makes the job public |
| GET `/payments/history` | login | Own transactions |
| GET `/wallet` | login | Worker: available, in progress, earned, withdrawn. Customer: held, funded, spent, refunded |
| POST `/payouts/request` | worker, verified | `amount, destination`; minimum applies; cannot exceed available |
| GET `/payouts` | worker | Own withdrawals |

## AI

All AI output is stored in `ai_generations` and is advisory.

| Method and path | Who | What |
|---|---|---|
| POST `/ai/generate-job` | customer | `description (30+ chars)` returns a draft job and `generation_id` |
| POST `/ai/match-workers` | customer (own job), admin | `job_id` returns ranked workers with reasons |
| POST `/ai/assistant` | worker | `assignment_id, message` |
| POST `/ai/review-submission` | project parties | `submission_id`; coverage of deliverables and issues |

## Admin (all require the admin role)

| Method and path | What |
|---|---|
| GET `/admin/analytics` | Registered/verified workers, active and repeat customers, funded jobs, completions, completion and dispute rates, revenue, volume, satisfaction, time to match |
| GET `/admin/users`, PATCH `/admin/users/<id>` | List and filter; suspend or reactivate |
| POST `/admin/workers/<id>/verify` | `verified` true/false |
| GET `/admin/jobs`, POST `/admin/jobs` | Moderation list; create an AI-assisted opportunity for a customer (hidden until funded and approved) |
| POST `/admin/jobs/<id>/approve`, `/close` | Approve a funded opportunity; close a job (refunds funding) |
| GET `/admin/disputes`, POST `/admin/disputes/<id>/resolve` | `decision (release|refund), resolution` |
| GET `/admin/transactions` | Ledger with type filter |
| GET `/admin/payouts`, POST `/admin/payouts/<id>/status` | `status`: processing, paid, failed |
| GET `/admin/ai/status`, `/admin/ai/generations`, POST `/admin/ai/generations/<id>/review` | AI engine, log, approve/reject |
| GET `/admin/reports?type=revenue|transactions&format=json|csv` | Reports (CSV guards against spreadsheet formula injection) |
| GET `/admin/audit-logs` | Who did what |

Health check: `GET /api/health` (outside `/api/v1`).
