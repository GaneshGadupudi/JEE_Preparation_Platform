# JEE Compass

JEE Compass is a study and mentorship platform for JEE aspirants. It combines a database-backed question bank, adaptive study planning, progress tracking, AI-assisted question generation, previous-year questions, and mentor support.

## Features

### Student experience

- **Personalized study plan:** Generates and updates daily tasks using the student's target exam date, available study hours, completed chapters, recent question performance, and selected target exam. The planner prioritizes weaker chapters and available chapter-weightage data, distributes work across Physics, Chemistry, and Mathematics, and changes focus between syllabus coverage, catch-up, and final revision. Daily tasks are capped at 10.
- **Progress tracking:** Tracks study-plan tasks, chapter completion, question answers, test attempts, accuracy, study time, and streak-related activity.
- **Daily Practice:** Students answer published, admin-reviewed questions. Each published MCQ includes a stored, reviewed hint; “Get a hint” reads it from the question data without a Gemini request. Questions can also include explanations and per-option feedback.
- **Practice Questions:** Search the published, admin-verified question bank by subject, chapter, and topic. Questions are presented one at a time.
- **PYQ Practice:** Practice published previous-year questions, organized using the shared curriculum taxonomy.
- **Math and science formatting:** Renders mathematical notation with KaTeX, including powers, subscripts, fractions, and roots; question text, options, and explanations use the same rich-text rendering.
- **Tests and review:** Includes mock tests, weekly challenges, a personal mistake book, and performance summaries.
- **Study circle:** Create or join a group using an invite code, invite other students, and compare weekly activity.
- **AI Tutor:** Chat with follow-up questions, attach a photo of a question, or get contextual hints and concept explanations alongside Daily Practice questions using the configured Google Gemini API.
- **Mentor support:** Request a written solution from a mentor and view responses in the student dashboard.
- **Profile and preferences:** Save the student's target exams, preparation time, strengths, focus subjects, and other study-plan inputs.

### Mentor experience

- Apply through a validated registration form and track the application's status.
- Approved mentors can access the mentor dashboard, accept written-solution requests, and submit handwritten solution images.
- Resume files are stored outside the public web directory and served through an authenticated route.

### Admin experience

- **Mentor Applications:** Search and review applications, update their status, schedule interviews, add internal notes, and accept or decline applicants.
- **Mentor Requests:** Review student requests for mentor support.
- **PYQ Review:** Create and edit questions, assign them to the shared curriculum, validate answers, and publish or keep questions in draft. MCQs need a saved hint before publication so they can be used in Daily Practice without an AI request.
- **Generate Questions:** Generate original questions for a selected topic using Gemini. Generated questions are validated and reviewed before publication; one request can generate 1–10 questions. Configured Gemini models are tried in priority order when quota or availability errors occur.
- **Chapter Weightage:** Search and filter chapters by subject, and edit expected question counts for JEE Main, JEE Advanced, and EAMCET. Values are used by the personalized study planner. Where official PYQ records are available, initial averages are calculated per distinct paper year/shift; missing paper data remains blank rather than being estimated.
- **Daily Practice review:** Review generated questions with rendered math previews, approve or reject them, publish all approved questions together, and optionally attach a handwritten solution image for students.
- **Account and platform controls:** Admin routes and APIs enforce role-based access.

## Curriculum

Physics, Chemistry, and Mathematics share one canonical subject/category/chapter/topic taxonomy across practice, PYQs, progress, and admin tools. The taxonomy is defined in [`lib/curriculum.mjs`](lib/curriculum.mjs) and synchronized to the database by `scripts/setup-pyq.mjs`.

The database migration creates the schema, not a pre-populated question bank. Admins must add or import questions, map them to the curriculum, review them, and publish them before students can practice them. See [`database/README.md`](database/README.md) for table details and data-management notes.

## Tech stack

- **Application:** Next.js 15 App Router, React 19
- **Styling and icons:** Tailwind CSS 4, Lucide React
- **Database:** Microsoft SQL Server using the standard `mssql` (Tedious) driver
- **Authentication:** Database-backed accounts, bcrypt password hashes, secure session cookies, and role-based authorization for students, mentors, and admins
- **Math rendering:** KaTeX
- **AI:** Google Gemini through `@google/genai`, with a bounded, configurable model fallback chain
- **Email:** Nodemailer (SMTP configuration is optional)
- **Resume and solution images:** Local persistent storage, with authenticated delivery for protected files

## Requirements

- Node.js 20.6 or later (Node.js 22 recommended)
- Microsoft SQL Server
- SQL Server authentication credentials for a reachable SQL Server instance
- A Google Gemini API key to use AI Tutor and AI question generation

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a project-root `.env.local` file. Do not commit this file or put real credentials in a checked-in example file.

   ```env
   MSSQL_SERVER=localhost
   MSSQL_DATABASE=JEE_Preparation_Platform
   MSSQL_USER=your_sql_server_username
   MSSQL_PASSWORD=your_sql_server_password
   # Optional for a named local instance.
   MSSQL_INSTANCE=
   MSSQL_POOL_MAX=20
   MSSQL_REQUEST_TIMEOUT_MS=30000

   # Use a unique random value of at least 32 characters.
   AUTH_SESSION_SECRET=replace-with-a-random-secret-at-least-32-characters

   # Used to provision the initial admin account.
   ADMIN_EMAIL=admin@example.com
   ADMIN_PASSWORD=replace-with-a-strong-password

   APP_URL=http://localhost:3000

   # Optional: email delivery for password reset and platform notifications.
   SMTP_HOST=
   SMTP_PORT=587
   SMTP_USER=
   SMTP_PASS=
   MAIL_FROM=

   # Required for AI Tutor and AI question generation.
   GEMINI_API_KEY=
   # Optional primary model and ordered fallback models (at most four models are attempted).
   GEMINI_MODEL=gemini-3.6-flash
   GEMINI_FALLBACK_MODELS=gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite
   ```

   Configure SMTP if the application needs to send email. The SQL pool defaults to 20 connections and a 30-second request timeout; `MSSQL_POOL_MAX` is bounded to 1–100 and `MSSQL_REQUEST_TIMEOUT_MS` to 1,000–120,000 ms. Without `GEMINI_API_KEY`, AI Tutor and AI question generation are unavailable. Gemini model fallback is attempted for quota, unavailable-model, and service-overload errors; each model is called at most once per request. Daily quota exhaustion is reported explicitly in the AI Tutor and question-generation interfaces. Other providers are not currently enabled.

3. Create the `JEE_Preparation_Platform` database in SQL Server, then apply the idempotent migrations:

   ```bash
   node --env-file=.env.local scripts/migrate-db.mjs
   ```

4. Synchronize the canonical curriculum taxonomy:

   ```bash
   node --env-file=.env.local scripts/setup-pyq.mjs
   ```

5. Provision the initial administrator account:

   ```bash
   node --env-file=.env.local scripts/seed-admin.mjs
   ```

   The password is stored as a bcrypt hash. Keep the admin password and all API, session, and SMTP secrets private.

6. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Students, mentors, and admins use the shared `/login` page; successful login redirects each role to its dashboard.

## Main routes

| Route | Purpose |
|---|---|
| `/` | Public landing page |
| `/signup` | Student account registration |
| `/login` | Shared student, mentor, and admin login |
| `/reset-password` | Password reset flow |
| `/dashboard` | Student study, practice, tests, community, and progress |
| `/mentor/register` | Mentor application form |
| `/mentor/application-status` | Mentor application status lookup |
| `/mentor/dashboard` | Mentor workspace and written solutions |
| `/admin/dashboard` | Mentor application management |
| `/admin/mentor-requests` | Student mentor-request management |
| `/admin/pyq` | PYQ question bank review |
| `/admin/daily-practice` | AI-generated Daily Practice question review |
| `/admin/chapter-weightages` | Exam-specific chapter question estimates |

## Database and migrations

`scripts/migrate-db.mjs` applies the SQL files in `database/` in dependency order. The scripts are designed to be safe to run again after schema changes. The main tables cover users and preferences, study plans and progress, practice answers and mistakes, mock/contest attempts, PYQs, Daily Practice, chapter exam weightages, study circles, mentor workflows, and password resets.

Daily Practice generation stores the question, explanations, and hint in the same database write. After applying migrations, legacy approved/published questions can be backfilled in bounded batches. The backfill script is dry-run by default and skips questions that already have a valid hint; run it with `--apply` only when Gemini quota is available:

```bash
node --env-file=.env.local scripts/backfill-daily-practice-hints.mjs --limit=10
node --env-file=.env.local scripts/backfill-daily-practice-hints.mjs --limit=10 --apply
```

Each applied batch makes one Gemini request for up to 10 questions. The saved updates are idempotent and guarded against overwriting questions edited during generation. Existing same-day question snapshots are hydrated from their source rows so a newly backfilled hint is available immediately.

For table ownership, relationships, API data flows, and optional one-time data scripts, see [`database/README.md`](database/README.md).

Resume files and other protected uploads are stored under `storage/`. Use persistent storage and appropriate backups when deploying; do not expose this directory as a public static asset directory.

## Development and verification

```bash
npm run dev       # Start the development server
npm run lint      # Run the configured Next.js lint command
node --test lib/plan.test.mjs lib/chapter-weightage-validation.test.mjs
npm run build     # Generate dark-mode CSS and create a production build
npm start         # Serve the production build
```

Database-backed workflow scripts require a configured local/test database. For example:

```bash
node --env-file=.env.local scripts/test-mentor-admin-flow.mjs
node --env-file=.env.local scripts/test-written-solutions-flow.mjs
node --env-file=.env.local scripts/test-daily-practice-and-mentor-nav.mjs
node --env-file=.env.local scripts/test-http-apis.mjs
```

Run these workflow tests only against a local or dedicated test database, not production.
