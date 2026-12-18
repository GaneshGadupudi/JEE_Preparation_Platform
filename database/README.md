# Database

SQL Server, database `JEE_Preparation_Platform`. Apply everything with:

```
node --env-file=.env.local scripts/migrate-db.mjs
```

Every file is idempotent (safe to re-run). Conventions: PascalCase tables, `Id INT IDENTITY` keys, every user-owned
table has `UserId` with `ON DELETE CASCADE` (deleting a user removes all of their data), UTC timestamps (`DATETIME2`).

Synchronize the canonical subject/category/chapter taxonomy after applying schema migrations:

```
node --env-file=.env.local scripts/setup-pyq.mjs
```

The taxonomy is defined once in `lib/curriculum.mjs` and synchronized to `dbo.PyqSubjects`, `dbo.PyqChapters`, and
`dbo.PyqTopics`; the setup script does not add sample questions.

## Randomize existing answer positions

Run this one-time, idempotent data migration to randomize option order in existing four-option PYQ and Daily Practice
questions while preserving the correct-answer flags:

```
node --env-file=.env.local scripts/randomize-question-options.mjs
```

Newly AI-generated Daily Practice questions have their options shuffled when saved.

| File | Tables | Replaces browser localStorage |
|---|---|---|
| `Users.sql` | `Users` (including `MustChangePassword`) | – (login/sign-up and first-login password changes) |
| `Auth.sql` | `PasswordResetTokens` | – (password reset links) |
| `MentorApplications.sql` | `MentorApplications` | – (mentor applications) |
| `MentorApplicationResumes.sql` | `MentorApplicationResumes` (durable resume bytes) | – (mentor application files) |
| `UserPreferences.sql` | `UserPreferences` | – (onboarding / profile) |
| `StudyPlan.sql` | `StudyPlans`, `StudyPlanTasks`, `ChapterProgress` | `jee-plan`, `jee-completed`, `jee-done`, `jee-scores`, `jee-chapters-done` |
| `Practice.sql` | `PracticeAnswers`, `MistakeBook` | `jee-answers`, `jee-mistakes` |
| `Tests.sql` | `TestAttempts`, `TestAttemptAnswers`, `ContestRegistrations` | `jee-contest-active/history`, `jee-mock-active/history`, `jee-challenge`, `jee-time` |
| `Engagement.sql` | `UserSettings`, `NotificationReads`, `MentorRequests` (worked through at `/admin/mentor-requests`) | `jee-theme`, `jee-notif-read` |
| `PYQ.sql` | `PyqSubjects`, `PyqChapters` (category/order), `PyqTopics`, `PyqQuestions` (including cached MCQ hints), `PyqOptions`, `PyqAttempts` | – (question bank + student PYQ answers) |
| `ChapterExamWeightages.sql` | `ChapterExamWeightages` | – (admin-managed expected questions per exam and chapter) |
| `DailyPractice.sql` | `DailyPracticeSubtopics`, `DailyPracticeQuestions` (including cached hints and optional handwritten solution images), `DailyPracticeOptions`, `DailyPracticeAttempts`, `DailyPracticeQuestionSetSnapshots` | – (AI-generated questions; daily question sets are snapshotted by India-local date with per-date locking to avoid blocking question writers) |
| `ChapterOverviews.sql` | `ChapterOverviews` | – (shared, generated chapter and topic revision content) |
| `AiTutorUsage.sql` | `AiTutorUsage` | – (one atomic AI Tutor session per student, reset at midnight IST) |

Generate and persist missing chapter/topic overviews once with the configured Gemini model. The script skips stored
overviews and can be safely re-run after an interrupted batch:

```
node --env-file=.env.local scripts/generate-chapter-overviews.mjs
```

`StudyPlan.sql` also adds the nullable `Recommendation` column to `StudyPlanTasks` for the explanation shown with each personalized task. Re-run the migration command above to apply this change to an existing database.

Chapter exam-weightage estimates are initialized from the rounded mean number of questions per distinct year/shift in the available PYQ database. Missing paper data stays blank rather than being guessed; admin-entered whole-number values from 0 to 100 are saved as overrides and are never overwritten by the migration.

## Relationships

`ChapterOverviews` stores shared content keyed to either a chapter or a topic; it is not user-owned.

```
Users ─┬─ UserPreferences (1:1)          Users ─┬─ TestAttempts ── TestAttemptAnswers
       ├─ UserSettings (1:1)                    ├─ ContestRegistrations
       ├─ StudyPlans ── StudyPlanTasks          ├─ PracticeAnswers
       ├─ ChapterProgress                       ├─ MistakeBook
       ├─ NotificationReads                     ├─ MentorRequests
       └─ PyqAttempts ── PyqQuestions ── PyqOptions
                              └── PyqTopics ── PyqChapters ── PyqSubjects
                                                    └── ChapterExamWeightages
       └─ DailyPracticeAttempts ── DailyPracticeQuestions ── DailyPracticeOptions
                                      ├── PyqTopics
                                      └── DailyPracticeSubtopics
       └─ AiTutorUsage (1 per India-local day after a completed session)
MentorApplications ── MentorApplicationResumes (resume bytes)
```

## Derived, not stored

Streaks, accuracy, weekly study minutes, and the "done" log are calculated from `PracticeAnswers`, `StudyPlanTasks`
(`CompletedAt`, `Minutes`) and `TestAttempts` (`TimeTakenMs`) so there is a single source of truth for each fact.

Strength Map combines `PracticeAnswers` with the dedicated `DailyPracticeAttempts` and `PyqAttempts` records. Daily
practice rows already represented in both tables are counted once; attempt history is not capped to a fixed row count.

## How the app reads and writes this data

All of a student's data goes through `lib/user-data.ts` (server) and the routes under `app/api/me/`:

| Route | Purpose |
|---|---|
| `GET /api/me/state?today=&contest=` | everything the dashboard needs, in one call |
| `PUT/PATCH /api/me/plan` | save today's plan / tick a task |
| `POST /api/me/practice` | log answered practice questions |
| `POST/PATCH/DELETE /api/me/mistakes` | mistake book |
| `PUT/DELETE/POST /api/me/tests` | autosave a running test / discard it / submit it |
| `PUT /api/me/contest-registration` | weekly challenge registration |
| `PUT /api/me/notifications` | mark notifications read |
| `PUT /api/me/settings` | theme |
| `POST /api/me/mentor-requests` | request a mentor |
| `GET /api/me/leaderboard?contest=` | rank, percentile and top 10 for a weekly contest |
| `POST /api/me/import` | one-time move of data an older version kept in the browser |

The only thing still in the browser is a copy of the theme (`jee-theme`), so the right colours show before the page loads.

## Password reset

`POST /api/auth/forgot-password` emails a one-hour, single-use link (only a SHA-256 hash of the token is stored in `PasswordResetTokens`);
`GET/POST /api/auth/reset-password` checks the link and sets the new password. Configure email with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASS`, `MAIL_FROM` and set `APP_URL` (the public site address) in `.env.local`. Without `SMTP_HOST`, email is not sent.

New mentor accounts receive a cryptographically random temporary password by email after an admin accepts their application. The password
is stored only as a bcrypt hash, and `Users.MustChangePassword` requires the mentor to set a new password before receiving an authenticated
session. `Users.sql` adds this column with a default of `0` for existing users; apply the normal idempotent database migration before deploying
the application code.
