# UI Guidelines

Follows PRD section 8. Tokens live in `frontend/css/styles.css`.

## Brand
- **Product:** SkillBridge AI, a Nexdata product
- **Tagline:** Connect Skills. Create Opportunities. Earn Globally.
- **Hero:** "Your Skills Can Take You Anywhere." with buttons Find Work and Hire Talent
- **Style:** professional technology startup, dark navy with electric blue

## Colors
| Role | Hex | Use |
|---|---|---|
| Deep Navy | `#071426` | Main background |
| Dark Blue | `#0B1F3A` | Cards and panels |
| Electric Blue | `#2563EB` | Primary actions |
| Bright Blue | `#3B82F6` | Highlights and links |
| White | `#FFFFFF` | Main text |
| Muted Grey | `#94A3B8` | Secondary text |
| Success Green | `#22C55E` | Successful states |

Added (not in the PRD, needed for a working UI): raised surface `#10294D`, border `#1B3558`, button hover `#1D4ED8`, error red `#EF4444`.

Contrast checks: white on Electric Blue is 5.2:1; Muted Grey on Deep Navy is above 7:1; Bright Blue on Deep Navy is about 5:1. All pass WCAG AA. Hover uses a darker blue because white on Bright Blue would be only 3.7:1.

## Typography
Inter everywhere: 400 body, 600 headings, 700 for page titles and large numbers. Falls back to the system font if Inter cannot load.

## Logo
`frontend/assets/logo.svg` (mark and wordmark) and `logo-mark.svg` (favicon, app icon). An arch bridge joining two skill nodes. Keep clear space equal to the height of the "S", minimum 24 px for the mark.

Company name: the PRD names only the product. "Nexdata" (from your banner) is used as the company in the footer. Check the name's availability before registering the business.

## Principles (PRD 8.3)
Professional and modern, responsive on phones, clear navigation, accessible contrast, consistent spacing (8 px grid), simple forms, fast loading (no framework, one stylesheet), minimal clutter.

## Screens
**Public pages** (static HTML): `/` landing (all 12 sections of PRD 8.4 except worker success stories; featured jobs are real funded jobs or an honest empty state), `/register.html`, `/login.html`, `/forgot-password.html`, `/reset-password.html`, `/verify-email.html`, `/about.html`, `/how-it-works.html`, `/pricing.html` (fee and a worked example read from `/api/v1/config`), `/contact.html`, `/terms.html` and `/privacy.html` (drafts, need legal review).

**App** (`/dashboard.html`, one page, hash routes; `js/spa.js` holds the router and navigation per role):

| Role | Routes |
|---|---|
| Anyone, logged out | `#/jobs`, `#/job/<id>`, `#/workers`, `#/worker/<id>` |
| Worker | `#/overview` (recommended jobs), `#/jobs`, `#/saved`, `#/applications`, `#/projects`, `#/project/<id>`, `#/assistant`, `#/messages`, `#/earnings`, `#/notifications`, `#/portfolio`, `#/settings` |
| Customer | `#/overview`, `#/post-job` (AI draft, funding), `#/my-jobs`, `#/job/<id>/applications` (AI match, hire), `#/workers`, `#/projects`, `#/project/<id>`, `#/messages`, `#/payments`, `#/notifications`, `#/settings` |
| Admin | `#/overview` (analytics), `#/users`, `#/admin-jobs`, `#/disputes`, `#/transactions`, `#/payouts`, `#/ai`, `#/reports`, `#/audit` |

Files: `ui.js` (element helper, forms, toasts), `views-market.js`, `views-work.js`, `views-admin.js`.

**Safety rule for contributors:** all user-supplied text is added with `textContent`/text nodes through the `h()` helper, never `innerHTML`. A browser test posts `<img onerror=...>` in a job title and a profile headline and confirms nothing runs and the text is shown literally. Keep it that way.

**Honest labelling.** Payments show a "Test mode" bar while the sandbox provider is active. AI results say they are suggestions. There are no invented testimonials or job listings.

## Responsive behavior
Mobile first. On phones the dashboard sidebar becomes a scrolling tab bar and number tiles show two across; from 860 px it is a fixed sidebar. Inputs use 16 px text so iOS does not zoom on focus. Long unbroken text wraps instead of widening the page (checked at 390 px wide on every main screen).

## Accessibility
Labels on every field, visible focus rings, `role="alert"` on errors with focus moved to the first invalid field, `aria-current` on the active nav item, native `details` for the FAQ.
