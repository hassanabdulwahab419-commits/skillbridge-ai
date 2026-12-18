# Database Design

Source of truth: `database/schema.sql` (PostgreSQL 14+, matches PRD section 9.3).
For local development the backend converts it to SQLite automatically (`database/pg_to_sqlite.py`), so the app runs without installing PostgreSQL.

**Verified:** the schema was loaded twice (to prove it is repeatable) on real PostgreSQL 16, and the app creates it on SQLite on first start. PostgreSQL gives 24 tables, 8 departments and 28 skills. The running application uses SQLite today; PostgreSQL is the target for scaling.

## The 21 PRD entities (plus three supporting tables)

| # | Table | Purpose |
|---|---|---|
| 1 | `users` | Accounts: role `worker`, `customer` or `admin`, email verification, status |
| 2 | `worker_profiles` | Bio, experience level, languages, time zone, availability, rating |
| 3 | `customer_profiles` | Company name, description, logo, website |
| 4 | `skills` | Skills, each belonging to a department |
| 5 | `worker_skills` | Which worker has which skill, and at what level |
| 6 | `departments` | The eight departments (seeded) |
| 7 | `jobs` | Title, department, budget, deadline, positions, **funding status**, source (customer or AI) |
| 8 | `job_skills` | Skills a job needs |
| 9 | `applications` | A worker applying to a job, with AI match score |
| 10 | `assignments` | Accepted work: worker, agreed amount, status |
| 11 | `milestones` | Stages of an assignment, each with an amount |
| 12 | `submissions` | Delivered work, with optional AI review |
| 13 | `reviews` | 1-5 rating and comment, one per reviewer per assignment |
| 14 | `conversations` | A customer and worker talking about a job |
| 15 | `messages` | Messages in a conversation |
| 16 | `transactions` | Funding, earnings, commission, refunds, payouts, each with a provider reference |
| 17 | `payouts` | Worker withdrawal requests |
| 18 | `disputes` | Disputes on an assignment, with resolution |
| 19 | `notifications` | In-app notifications |
| 20 | `ai_generations` | Every AI output with its input, model and the person who approved it |
| 21 | `audit_logs` | Who did what, when and from which IP |
| + | `revoked_tokens` | Supports logout (not a PRD entity) |
| + | `saved_jobs` | A worker's bookmarked jobs |
| + | `portfolio_items` | Portfolio links on a worker profile |

## Money and the ledger
- Every movement of money is a row in `transactions` with a `type`: `funding` (customer pays in), `worker_earning` and `platform_commission` (created together on approval), `refund`, `payout`.
- For every approved job: `funding = worker_earning + platform_commission` (tests check this reconciles after the whole lifecycle).
- Amounts are computed in whole cents in code (`split_amount`) with half-up rounding, so 15% of 200.00 is exactly 30.00. Columns are `NUMERIC` in PostgreSQL (stored as REAL in SQLite); for production money, store integer minor units or keep NUMERIC.
- A worker's wallet is derived from `transactions` and `payouts`; there is no separate balance column to drift out of sync.
- `users.password_changed_at` makes a password reset sign out older sessions.

## Built into the design (from the PRD rules)
- **Funded work only (5.2):** `jobs.funding_status` (`unfunded`, `pending`, `funded`, `released`, `refunded`). The job feed should only show `funded` jobs as guaranteed paid work.
- **AI never decides alone (4.5):** `ai_generations.status` starts as `pending_review` and records `approved_by`. `jobs.source` and `jobs.approved_by` show which jobs the AI generated and who approved them.
- **Pay linked to real work (5.2):** `transactions` link to a job and assignment and keep `provider` and `provider_ref`, so balances can be reconciled with the payment provider.
- **History is never silently deleted:** financial and assignment tables use `ON DELETE RESTRICT`; audit and AI records use `SET NULL`.
- **Integrity:** unique constraints stop duplicate applications and duplicate reviews; CHECK constraints limit statuses, ratings (1-5) and amounts (no negatives); emails must be stored lowercase.
- **Indexes** on every foreign key used in joins, plus job browsing (`status, department, date`), message threads and provider references.

## ER diagram

```mermaid
erDiagram
    users ||--o| worker_profiles : has
    users ||--o| customer_profiles : has
    departments ||--o{ skills : groups
    skills ||--o{ worker_skills : tagged
    users ||--o{ worker_skills : has
    users ||--o{ jobs : "posts (customer)"
    departments ||--o{ jobs : categorises
    jobs ||--o{ job_skills : needs
    skills ||--o{ job_skills : tagged
    jobs ||--o{ applications : receives
    users ||--o{ applications : submits
    applications ||--o| assignments : becomes
    jobs ||--o{ assignments : "work for"
    assignments ||--o{ milestones : has
    assignments ||--o{ submissions : has
    assignments ||--o{ reviews : earns
    assignments ||--o{ disputes : "may have"
    jobs ||--o{ conversations : about
    conversations ||--o{ messages : holds
    jobs ||--o{ transactions : funds
    users ||--o{ transactions : involved
    users ||--o{ payouts : requests
    users ||--o{ notifications : receives
    jobs ||--o{ ai_generations : "AI output for"
    users ||--o{ audit_logs : performs
```

## Moving to production PostgreSQL
1. `psql -f database/schema.sql` creates everything (safe to run again).
2. Replace the SQLite calls in the backend with SQLAlchemy and Alembic migrations (PRD structure has `backend/migrations/`).
3. Consider UUID public identifiers if ids will appear in URLs. The current `BIGINT` identity keys are unique and fast, but guessable.
