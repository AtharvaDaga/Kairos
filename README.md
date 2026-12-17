# Kairos

*The right moment to act.* Kairos is a local desktop planner that keeps track of how your life is going, not just your calendar. Every week you pick what matters, Kairos builds the week around it (study, job applications, networking, meals, workouts), and your progress is scored across **Professional, Personal, Spiritual and Social**. **Alber**, the built-in day coach (free, with voice), reads all of it and tells you where to focus.

Built with React, Express, PostgreSQL and Electron. Everything stays on your computer.

| Sign in (dark) | Growth |
| --- | --- |
| ![Sign in](docs/screenshots/login-dark.png) | ![Growth](docs/screenshots/growth-dark.png) |
| **Weekly priorities** | **Auto-plan** |
| ![Priorities](docs/screenshots/priorities-light.png) | ![Plan](docs/screenshots/plan-light.png) |
| **First-time guide** | **Free time and extra shifts** |
| ![Welcome](docs/screenshots/welcome-light.png) | ![Free time](docs/screenshots/free-time-light.png) |

## What is new in 3.0 (multi-role)

Kairos is now a space for four kinds of user, each on their own account with their own data.

- **Sign-up with a role.** "Plan my own life", "I am a dietitian or nutritionist", or "I am a psychologist or counsellor". Practitioners enter their registration (Australia and India to start) and are created as *pending*. Everyone accepts the Terms of Use and agrees to health-information storage, with a plain-language "Terms in brief" summary on the login page. Terms and Privacy are versioned.
- **Individuals** keep the planner, growth and the v2.2 priority boxes, plus a **Care** tab: *My profile and preferences* (body goals, hard-work periods, food preferences, where I live, exercise, and a per-category "what a practitioner can see"), *Security and privacy* (2-step, password, signed-in devices, sign-in protection, data export/delete, consents), *Find a practitioner* (verified, with ratings and client plan-success), and *My care team* (per-link sharing, end a link, and a log of every view).
- **Practitioners** get their own portal. Dietitians: Requests, Clients, Plan builder, Templates, and a public Profile with reviews. Psychologists: Requests, Clients with a wellbeing report, Notes, and Profile. They see only the categories each client shares, and their private notes are never shown to the client or the admin. Plans live in a **separate `plan` schema**.
- **Admin sees counts and account health only** — never anyone's planner, results, notes or messages. Tabs: Users, Practitioner approvals (checked against the official register, with expiry), Terms versions, Platform counts and review moderation, and a Security overview with the audit log.
- **2-step sign-in** is required for admins and practitioners, recommended for individuals. Every practitioner view of shared data is recorded.

- **Where my plan comes from, plan success, and PDF import.** The Plan tab now has three views: *This week* (the built plan), *Where my plan comes from* (a practitioner plan, an Alber-built plan, your own imported PDF, or a free reviewed starter plan with success rates), and *Success* (plan success = 60% result + 40% adherence, a 12-week line, the results you track, and a plain-rule model message on whether the plan is working). Importing a PDF reads it line by line (day, slot, item, amount), flags anything to check — vague quantities, missing workout intensity, foods you avoid, and a safety check for very low calories — and adds nothing until you confirm each line.
- **Alber local suggestions.** On the Alber panel, a three-tap "Tell Alber about you" saves your aim, what you avoid and how heavy the month is to your profile, and a "What Alber is using" card shows the location, season, goal, hard-work period and cooking time behind its answers. Alber draws only from a library reviewed for your region.
- **Security & privacy for every role.** Practitioners and admins get the same self-service page (reached from the account menu): 2-step shown as required, password, signed-in devices, sign-in protection, data export/delete and consents — plus the practitioner's own access log and the admin's action log.

Security note: the Terms/Privacy wording and the per-country notes are plain-language placeholders and should be reviewed by a lawyer before real-world use. PDF import uses a real text-PDF reader (pdf-parse) and a heuristic line parser; a scanned-image PDF without text is reported as unreadable. Certificate upload for practitioner verification is represented but not yet a real file store.

## What is new in 2.2

- **Priority boxes.** A new account starts with two editable boxes, Diet and Family and friends, plus a "Custom priority" card. The boxes stay in your portal from week to week until you delete them, so each week you only confirm or change them. Nothing job-specific is added by default any more.
- **A weekly check-in built from your boxes.** "How did Week N go?" asks questions that match your boxes. A reviewed question bank is matched by meaning where it can be; for an unusual priority Alber drafts the questions and you approve them once, so the same questions repeat weekly and trends stay comparable. An optional note is scanned for themes that keep coming back.
- **A capacity check based on your own history.** Targets are compared with what you actually finished in past weeks: a recency-weighted average at first, then (from about 8 weeks) a ridge regression on the kind of week it was. It shows the hours you reach in 8 of 10 weeks and suggests lowering targets you usually miss, never for areas you marked High.
- Existing accounts keep their data. Their last priorities become boxes the first time 2.2 starts.

## What is in it

- **Accounts.** Everyone signs in with their own email (or username) and password and has their own planner, scores and trackers. The first account created is the **admin**. Passwords are stored hashed (scrypt); sessions use random tokens.
- **Email verification and 2-step sign-in.** A new member account must confirm its email (an activation link, or a 6-digit code typed on the sign-in screen). Each member can switch **2-step sign-in** on or off under Your account: when on, every sign-in asks for a code sent by email. Admin accounts skip both for now. Existing accounts count as verified. If email is not connected, an admin can press *Mark verified* on a person in **Admin > Users**.
- **First-time guide.** A five-step welcome (what Kairos does, diet and exercise, what to spend time on, which results to track) and a *Getting started* checklist on the Planner that ticks itself off. The **?** button explains every tab and brings the guide back.
- **Planner.** The weekly calendar from before (15-minute snapping, drag, resize, PDF and Excel export). Tag a block with the area it counts toward and tick it **Done / Partly / Skipped** from the *Today* tab.
- **Growth.** A weekly **success score** for each of the four domains (effort and results together), a 12-week history, area-by-area bars, a life-balance radar, the habits heat map, a **diagnosis** that compares effort with results and says whether the problem is time or approach (with things to try), and Alber's read on what to focus on and what can wait. Once a week you press *Log this week's results* and rate how each part went.
- **Targets.** What a good week looks like, per area (hours, days or times), with importance, plus the **results you track** (marks, job response rate, health, exercise, diet, mental peace, spiritual connection, time with people). Rename them, change goals or add your own. A capacity check tells you if your targets fit in a real week.
- **Weekly priorities.** Pick up to four, rank them, optionally set hours, deadlines, week type, energy and your best times of day (pick as many as suit you), and switch meals or exercise off for the week. You can **change them mid-week**: only the days still ahead are re-planned, and anything ticked, moved or written by you stays. Hours are split by rank 3 : 2 : 1.5 : 1 of a budget based on your free time. A live draft shows what will change.
- **Auto-plan.** From your ranked priorities and your existing planner, Kairos proposes blocks, a meal plan (with a shopping list), an exercise plan, and application and networking slots. You review every block and accept the ones you want. Your fixed commitments are never moved.
- **Free time and extra shifts.** On the *Today* tab, today's free gaps can be filled with chill, hanging out, an extra shift or anything else. Blocks Kairos planned that are in the way move to the nearest free slot (you see the moves first); your own and ticked blocks never move.
- **Reminders.** An email on Sunday at 8 PM (configurable per person) asks for next week's priorities. If they are still not set, a **popup appears bottom-right** every time you open the app until you set them or skip the week. One last gentle email goes out on Wednesday evening.
- **Trackers.** A job application board (Saved to Offer) with company, category (industry), location, connection, networking event, salary range and follow-up dates, plus a builder for your own trackers: choose the fields, show them as a board or a table, link them to a Growth area, and let Alber read them.
- **Admin console.** Add people, reset passwords, disable or remove accounts, manage tracker templates, set the default reminder schedule, mark emails verified, test email, and see an activity log.
- **Alber.** Free by default (built-in coach, or a local model through Ollama), speaks and listens.

## Setup (Windows)

1. Install **Node.js LTS** (<https://nodejs.org>) and **PostgreSQL** (<https://www.postgresql.org/download/windows/>).
2. Create the database once (skip this if you already have the `week_planner` database from the old version, Kairos upgrades it in place and your old tasks become the first account's):
   ```powershell
   psql -U postgres
   ```
   ```sql
   CREATE ROLE atharva LOGIN PASSWORD 'choose_a_password' CREATEDB;
   CREATE DATABASE week_planner OWNER atharva;
   \q
   ```
3. Copy the settings file and fill in your Postgres details:
   ```powershell
   copy .env.example .env
   notepad .env
   ```
4. Install and start:
   ```powershell
   npm install
   npm run electron
   ```
   The tables are created or upgraded automatically on every start.
5. The first screen is **Set up Kairos**. Create your account; it becomes the admin.

Prefer a browser? `npm start` builds everything and serves it at <http://localhost:8787>. For development with hot reload, `npm run dev:all` (UI on :5173).

## Reminder emails

Kairos sends email through an account you connect once in `.env`. For Gmail: turn on 2-step verification, create an **App password** (Google Account > Security > App passwords), then set

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=your_app_password
MAIL_FROM="Kairos <you@gmail.com>"
```

Restart Kairos, then open **Admin > Email and reminders** and press *Send test email*. Until email is connected, the emails are saved as web pages in an `outbox` folder so you can see what they look like.

The computer has to be on at the scheduled time. If it was off, the email goes out the next time Kairos starts (up to two days late). Each person can change their own day, time and which reminders they get under their name (top right) > Your account. Time zones follow each person's account setting.

## Locked out?

If you forget the admin password, set a new one straight in the database:

```powershell
npm run reset-password -- you@example.com "a new password"
```

Admins can reset anyone else's password in **Admin > Users** (the person is asked to choose their own at the next sign-in). A reset also turns 2-step sign-in off for that person, so losing access to their email never locks them out for good. The command above also marks the email as verified.

## How the scores work

- **Effort** for an area = done ÷ target, capped at 100. A block ticked *Done* counts fully, *Partly* counts half, *Skipped* and not ticked count nothing. Areas counted in *days* (meditation, sleep) also take your daily habit ticks and ticked meals; areas counted in *times* take habits and meals as well. A domain's effort is the importance-weighted average of its areas.
- **Result** = how the thing you track turned out against your goal: marks or a response rate as a percentage, or a 1 to 5 rating of how a week felt. A rating of 1 scores 0 and the goal rating scores 100. A result logged in the last two weeks still counts if you skip a week.
- **Success** of a domain = 40% effort + 60% result. With no result logged yet, it is effort alone and says so. The overall score is the plain average of the four domains: no domain is weighted more than another.
- **Diagnosis** compares the two. Lots of effort with a poor result says *change your approach*. Little effort with a poor result says *it needs more time first*. A result that slipped three weeks running is flagged. A good result on little effort says your target may be too high. The suggestions are in `server/growth/advice.js`.
- **Bands:** 85+ Thriving, 70-84 On track, 50-69 Needs focus, under 50 Neglected.
- **Focus next week** = importance × gap, doubled for a neglected domain (under 40, or down 8+ points over 4 weeks).

Growth defaults to the last completed week. Everyone measures results differently, so the starter results can be renamed, retargeted, hidden or extended on the Targets page.

## How the auto-plan works

1. **Capacity:** 112 waking hours, minus what is already in your planner, minus health time. A share of the rest is the budget for your priorities (lower for a light week or low energy).
2. **Split by rank:** the budget is shared 3 : 2 : 1.5 : 1, or you set the hours yourself.
3. **Placement:** every block goes where it scores best: your best time of day, hard deadlines, spacing, light days kept light, lunch and dinner left free, nothing in the last hours before bed.
4. **Health:** workouts are spread across real gaps (one fewer on a heavy week, with walks and stretches on the busiest days). Meals follow the type of day (quick on busy days, packed when you are out, prep on the lightest weekend day) and your diet preferences, including the foods you avoid.
5. **You decide:** nothing is added until you accept.

The rules are plain code in `server/planner/` and `server/growth/`, so they are easy to adjust.

## Commands

| Command | What it does |
| --- | --- |
| `npm run electron` | Build the UI and open the desktop app |
| `npm start` | Build and serve at <http://localhost:8787> (no Electron) |
| `npm run dev:all` | Browser mode with hot reload (server :8787, UI :5173) |
| `npm run server` | Server only |
| `npm test` | Unit tests (coach logic, scoring, auto-plan) |
| `npm run reset-password -- <email> "<password>"` | Set a password in the database |
| `npm run dist` | Build a portable Windows `.exe` into `release/` (run it on Windows) |

`npm run dist` copies your `.env` next to the exe. Keep that build for yourself and never share it.

## Project structure

```
electron/main.js          desktop shell (starts the server, opens the window)
server/index.js           Express app, serves the built UI
server/auth.js            accounts, sessions, roles
server/schema.sql         all tables (safe to re-run; upgrades the old schema)
server/routes/            core, growth, plan, trackers, admin, reminders
server/growth/            scoring engine and default areas
server/planner/           auto-plan engine, meal library, diet and exercise profile
server/reminders.js       the scheduler for the Sunday and Wednesday emails
server/lib/               dates, demo data, email templates, summaries
server/alber/             the coach: rules, Ollama, optional Claude API
src/pages/                Login, Planner, Growth, Targets, Priorities, Plan, Trackers, Admin
src/components/           calendar, editor, Alber panel, charts, check-in, popup, account
tests/                    unit tests
```

## Troubleshooting

- **"Server offline - changes aren't saved":** Postgres is not running or `.env` is wrong. Check the Postgres service and the `PG*` values.
- **`password authentication failed`:** the role name or password in `.env` does not match Postgres.
- **The Growth page is empty:** it fills in as you tag and tick blocks. Use *Load 12 weeks of sample data* on that page to look around, and *Remove the sample data* at the bottom when you are done.
- **No reminder email arrived:** check **Admin > Email and reminders**. If it says *Not connected*, the emails are in the `outbox` folder.
- **Mic button does nothing in the desktop window:** voice input needs Chrome or Edge. Run `npm start` and open <http://localhost:8787> there. Alber speaking works everywhere.

## License

MIT. See `LICENSE`.
