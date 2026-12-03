# JEE Preparation Platform
## Project reassessment — Phase 1 and Phase 2

**Review date:** 26 November 2026  
**Review scope:** Static inspection of the existing source, configuration, SQL schema, and project documentation.  
**Changes made:** None to the application. This report is a documentation deliverable only.

> **Important scope note:** The application was not started, no SQL Server connection was made, and no browser or end-to-end session was run for this assessment. Runtime behavior, browser console output, responsive rendering, and database-dependent flows therefore remain to be tested. Generated output in `.next/`, installed package contents in `node_modules/`, local environment files, and the contents of the PDFs were not audited.

## Executive summary

This repository contains a full-stack JEE preparation application built with Next.js App Router, React, JavaScript/JSX, Tailwind CSS, and Microsoft SQL Server. It includes public information pages, student dashboards, authentication and onboarding, a PYQ question workflow, mentor application management, and several student/mentor engagement features.

The application has meaningful backend foundations: signed HTTP-only sessions, SQL-backed user data, parameterized SQL queries in inspected data paths, and distinct student/admin route helpers. Several high-impact items should be resolved or tested before new feature work:

1. The existing README contains a literal admin password. If this value is real or has ever been used, rotate it immediately and remove it from documentation. It is intentionally not repeated in this report.
2. The public mentor application status endpoint accepts an application ID or email without proving ownership and includes internal admin notes in its response.
3. Mentor activation links are written to server logs when an application is accepted.
4. The UI presents live video-call behavior, but the inspected WebRTC component does not implement signaling and can report a connected state without a remote stream.
5. Student and admin PYQ APIs limit results to 20, while the inspected UI does not provide pagination.
6. Several project claims and instructions in the README do not match the repository: a migration script it names is absent, SMTP port guidance differs, and resume magic-byte validation was not found.
7. The admin mentor-request page redirects rather than providing the management interface described in the database guide.

These are static findings. Except for source-level behaviors explicitly described below, they should not be read as claims about production impact or active deployed credentials.

## 1. Project structure and architecture

### Main folders

| Location | Purpose |
|---|---|
| [`app/`](./app/) | Next.js routes, pages, API handlers, shared layout, styles, and error pages. |
| [`app/api/`](./app/api/) | Server endpoints for authentication, student state, preferences, PYQ, mentor workflows, administration, AI tutoring, and file/image streaming. There are 45 route handlers in this tree. |
| [`components/`](./components/) | Shared React UI: dashboard, study/test flows, navigation, theme, notifications, PYQ, AI tutoring, mentoring, and video-call components. |
| [`lib/`](./lib/) | Shared server and client logic: SQL connection, authentication helpers, student data, planning, progress, mail, file storage, PYQ, notifications, and mentoring helpers. |
| [`database/`](./database/) | SQL Server schema and idempotent migrations for application data. |
| [`public/Notes/`](./public/Notes/) | 98 static study-note PDFs. Only a subset is indexed for the Resources page. |
| [`scripts/`](./scripts/) | Database setup/migration, data seeding/inspection, dark-theme generation, cleanup, and standalone verification/test scripts. |
| [`storage/`](./storage/) | Runtime file storage directories for resumes, questions, and solutions. This folder is ignored by Git. |
| `.agents/`, `.claude/`, `.cursor/`, `.devin/` | Duplicated Prisma-related agent skill files. No Prisma dependency or active Prisma application code was found. |

### Request and data flow

1. The browser renders a route under `app/`.
2. React components collect user input and make same-origin requests to `app/api/` route handlers.
3. API handlers check the session and, where needed, the user's role.
4. Shared helpers in `lib/` read or update SQL Server using the `mssql` driver.
5. The handler returns JSON or a protected file response.
6. The component updates its state and renders the result.

For static PDFs, the browser loads files directly from `public/Notes/`. For resumes and solution images, the application stores files under `storage/` and streams them through API routes.

The main data path for student dashboard state is:

`components/Dashboard.jsx` → `/api/me/state` and other `/api/me/*` endpoints → `lib/user-data.js` → SQL Server.

Authentication and database foundations are in [`lib/auth-server.js`](./lib/auth-server.js), [`lib/db.js`](./lib/db.js), [`lib/api-user.js`](./lib/api-user.js), and [`lib/admin.js`](./lib/admin.js).

### Page and navigation inventory

| Route | Purpose / navigation role |
|---|---|
| `/` | Public landing page, feature highlights, mentor CTA, resource CTA, and signup/login links. |
| `/about`, `/features`, `/faq` | Public informational content. |
| `/resources` | Searchable/filterable catalog of static study PDFs; page UI gates the catalog on login. |
| `/login`, `/signup`, `/reset-password` | Email/password authentication and password reset/activation UI. |
| `/onboarding` | Collects exam, date, stage, and hours preferences after signup. |
| `/dashboard` | Student dashboard; multiple sections are rendered inside one large component rather than individual routes. |
| `/mentor/register`, `/mentor/application-status` | Mentor application form and application tracking. |
| `/mentor/dashboard` | Mentor session and written-solution workflows. `/mentor` redirects here. |
| `/admin/dashboard` | Mentor application review and administration. `/admin` and `/admin/mentor-requests` redirect here. |
| `/admin/pyq` | PYQ review, editing, import, publishing, rejection, and draft management. |

### API grouping

- **Authentication:** `/api/auth/login`, `register`, `logout`, `session`, `forgot-password`, and `reset-password`.
- **Student state and preferences:** `/api/preferences` and `/api/me/*` for study plan, practice, tests, mistakes, notifications, settings, circles, mentor requests, written solutions, summaries, and leaderboard.
- **PYQ:** `/api/pyq/questions`, `/api/pyq/taxonomy`, `/api/pyq/attempt`, and `/api/admin/pyq`.
- **Mentor:** application registration/status, availability, sessions, and written-solution endpoints.
- **Admin:** mentor-application and mentor-request endpoints, plus PYQ management.
- **Integrations/files:** `/api/tutor` for Gemini and `/api/solutions/[id]/*` for protected image streaming.
- **Database probe:** `/api/test-db` returns SQL Server version information and, on failure, raw error text.

## 2. Component and section assessment

Statuses describe source implementation, not verified production behavior.

Status categories:

- **Completed:** Source indicates the feature is present for its stated scope; runtime may still need testing.
- **Partially Completed:** A meaningful implementation exists, but an important advertised behavior or workflow is missing/incomplete.
- **Not Implemented:** The described end-user capability is absent or only a placeholder/redirect.
- **Needs Improvement:** Existing implementation has verified correctness, security, maintainability, or UX concerns.
- **Working but Needs Testing:** The source contains a plausible implementation, but it has not been exercised end to end.

| Section/component | Status | Purpose, implementation, connections, and findings |
|---|---|---|
| Landing, About, Features, FAQ | **Completed** for current static content | Implemented in [`app/page.jsx`](./app/page.jsx), [`app/about/page.jsx`](./app/about/page.jsx), [`app/features/page.jsx`](./app/features/page.jsx), and [`app/faq/page.jsx`](./app/faq/page.jsx). Shared layout comes from `SiteHeader`, `SiteFooter`, `ContentPage`, and UI primitives. Google sign-in is mentioned in public copy but is not implemented. |
| Signup, login, reset password | **Partially Completed** | Pages call authentication APIs; the server uses SQL-backed users, bcrypt password hashes, and signed HTTP-only cookies. Login redirects by role. Google OAuth is a message-only stub. Runtime SQL and SMTP flows have not been tested. |
| Onboarding and profile preferences | **Working but Needs Testing** | [`app/onboarding/page.jsx`](./app/onboarding/page.jsx) collects exam and study information and saves through [`app/api/preferences/route.js`](./app/api/preferences/route.js). The client has no visible catch around its preference-save request or session-check request, so network errors may not be presented clearly. |
| Student dashboard and planning | **Partially Completed** | [`components/Dashboard.jsx`](./components/Dashboard.jsx) contains many dashboard views and owns substantial state. It loads persistent data through `/api/me/*`, with server-side data logic in [`lib/user-data.js`](./lib/user-data.js). Its broad catch during initial loading lets the dashboard open with default/empty values, potentially obscuring a failed load. |
| Daily practice and mistake book | **Partially Completed** | Practice answers and mistakes are persisted through student APIs and SQL tables. The daily practice question set is hard-coded in `Dashboard.jsx`, rather than sourced from the administered PYQ bank, and is small. |
| Mock tests and weekly challenges | **Working but Needs Testing** | [`components/MockTests.jsx`](./components/MockTests.jsx), [`components/WeeklyChallenge.jsx`](./components/WeeklyChallenge.jsx), [`components/TestRoom.jsx`](./components/TestRoom.jsx), and [`components/useTestRunner.js`](./components/useTestRunner.js) implement timed test, autosave, scoring, and review flows. Questions are generated from application content such as [`lib/chapters.js`](./lib/chapters.js), not from an admin-managed test bank. |
| Exam camera and device checks | **Working but Needs Testing** | `TestRoom.jsx` uses MediaPipe and browser camera APIs for visual checks during secure/fullscreen mode. It is client-side detection, not a tamper-proof proctoring system. Permission behavior, model download, browser support, privacy messaging, and false positives need testing. |
| PYQ practice and admin review | **Partially Completed** | The admin page [`app/admin/pyq/page.jsx`](./app/admin/pyq/page.jsx) supports editing, validation, bulk JSON import, and status changes. Persistence and validation are in [`lib/pyq-db.js`](./lib/pyq-db.js) and [`lib/pyq-validate.js`](./lib/pyq-validate.js). Student and admin listing APIs request pages of 20, but the inspected page UIs do not expose pagination. |
| Resources and PDFs | **Partially Completed** | [`app/resources/page.jsx`](./app/resources/page.jsx) uses [`lib/resources.js`](./lib/resources.js) to list a subset of the 98 files in `public/Notes`. The login gate is client-side UI gating; files in `public/` are directly web-served when their URLs are known, so the PDFs themselves are not access-controlled. |
| Mentor application lifecycle | **Partially Completed** | Registration, resume upload, status lookup, admin review, interview scheduling, and acceptance/role provisioning have pages and API handlers. The status endpoint's disclosure risk and token logging need attention. Runtime database, email, and file workflows are unverified. |
| Admin mentor-request management | **Not Implemented** as a management UI | Student request APIs and admin API routes exist, but [`app/admin/mentor-requests/page.jsx`](./app/admin/mentor-requests/page.jsx) redirects to `/admin/dashboard`. This conflicts with [`database/README.md`](./database/README.md), which describes mentor requests as managed at that route. |
| Mentor video sessions | **Not Implemented** as real peer-to-peer video | Request, assignment, accept/end APIs and a video UI exist. However, [`components/video/VideoCall.jsx`](./components/video/VideoCall.jsx) has no inspected signaling exchange for offers/answers or ICE candidates. The interface also sets a connected state after a timeout even if no remote stream exists. Do not treat the feature as a functioning live-call service without end-to-end validation and signaling implementation. |
| Mentor written solutions | **Working but Needs Testing** | Student and mentor components, APIs, image uploads, streaming routes, and expiration-related code exist. The question-image endpoint checks for a session but, unlike the solution-image endpoint, does not verify that the user is the requesting student, assigned mentor, or admin. |
| AI Tutor | **Working but Needs Testing** | [`components/AiTutor.jsx`](./components/AiTutor.jsx) calls `/api/tutor`; the route uses the Google GenAI SDK when `GEMINI_API_KEY` is configured. The rate limiter is an in-memory per-process map, not a cross-instance production limit; inactive keys are not visibly evicted. |
| Study circle, notifications, leaderboard | **Working but Needs Testing** | Components and APIs exist. Data and calculations are shared through [`lib/study-circle.js`](./lib/study-circle.js), [`lib/notifications.js`](./lib/notifications.js), and [`lib/leaderboard.js`](./lib/leaderboard.js). Polling and multi-user behavior were not tested. |
| Theme and error boundaries | **Needs Improvement / Working but Needs Testing** | Theme initialization runs before first paint in [`app/layout.jsx`](./app/layout.jsx); dark mode styles are generated by [`scripts/gen-dark.mjs`](./scripts/gen-dark.mjs). Error boundaries exist. The page-level boundary renders `error.message`, which should be considered for production disclosure. |

## 3. Verified issues and risks

### Credential exposure in README

The current [`README.md`](./README.md) contains a literal admin password. This report intentionally does not repeat it. If that value is real or has ever been used, rotate the password immediately and remove it from the README. If repository history or copies have been shared, assume it may have been exposed. This review did not establish whether the credential is active or whether the README is committed.

### Mentor application status privacy

[`app/api/mentor/application-status/route.js`](./app/api/mentor/application-status/route.js) accepts lookup by application ID or email without proving ownership. Its response includes personal application information and `AdminNotes`. Internal notes should not be returned to applicants, and an application identifier/email should not alone authorize disclosure of application data. Introduce a verified ownership mechanism before treating this endpoint as production-safe.

### Activation link written to server logs

When an administrator accepts an application, [`app/api/admin/mentor-applications/[id]/route.js`](./app/api/admin/mentor-applications/%5Bid%5D/route.js) logs the activation link. Its token can be used to set a password while valid. Do not log the token-bearing URL. If production logs may already have been accessible, assess whether outstanding activation tokens should be invalidated.

### Other security/operations findings

- [`lib/storage.js`](./lib/storage.js) checks resume size, extension, and client-provided MIME type. I did not find the magic-byte validation claimed in the README.
- [`app/api/test-db/route.js`](./app/api/test-db/route.js) is unauthenticated and returns SQL Server version information and raw database error text. Do not expose it in production.
- [`app/api/solutions/[id]/question-image/route.js`](./app/api/solutions/%5Bid%5D/question-image/route.js) checks only for a logged-in session; it does not apply the relationship checks used by the solution-image route.
- [`lib/db.js`](./lib/db.js) defaults to Windows trusted authentication and sets `encrypt: false`. This is configured for a local Windows SQL Server environment and is not, by itself, a deployment configuration for common managed/serverless hosting.
- Resume and solution uploads use local disk under `storage/`. Ephemeral or multi-instance deployments need durable, shared storage.
- The inspected login/register handlers do not show general rate limiting. Signup/reset password length checks have a six-character minimum.
- [`scripts/clear-data.mjs`](./scripts/clear-data.mjs) performs broad deletes, has hard-coded database settings, prints user/application details, and removes PDFs from the resumes folder. Do not run it against valuable data without explicit target confirmation, backups, and stronger safeguards.

### Documentation and navigation mismatches

- The README instructs users to run `scripts/migrate-mentor-applications.mjs`, but that script was not present in the script inventory. The available migration runner is [`scripts/migrate-db.mjs`](./scripts/migrate-db.mjs).
- README SMTP port guidance differs from [`.env.example`](./.env.example) and the mailer default. README says `586`; the environment example and mailer use `587`.
- README claims resume magic-byte validation; this was not present in the inspected storage helper.
- The admin mentor-request route redirects, despite the database guide describing it as a place where requests are handled.
- The public page's logged-in dashboard links are not role-aware in all cases. [`components/AuthSwitch.jsx`](./components/AuthSwitch.jsx) knows whether a user is logged in, but not their role; login itself does redirect by role.
- The login page's Google sign-in control displays a message that sign-in is unavailable; no OAuth implementation was found.

### Quality, performance, accessibility, and test coverage

- `Dashboard.jsx` coordinates many features, requests, state variables, and polling behavior in a single large component, making focused changes riskier.
- Dashboard initial-load failures can be caught and followed by a default/empty-looking interface rather than a clear user-facing failure.
- PYQ APIs limit each response to 20 and the inspected UIs do not expose pagination.
- Video whiteboard controls in `VideoCall.jsx` are not backed by shared drawing synchronization; inspected code tracks drawing state but does not render shared strokes into the canvas.
- A few router imports/variables appear unused in inspected files. A lint run is required for a definitive project-wide unused-code assessment.
- Forms/components include useful accessibility foundations (labels, some ARIA attributes, visible focus styles, reduced-motion handling), but keyboard, screen-reader, and mobile interactions were not tested. The whiteboard uses mouse events rather than pointer events.
- `package.json` does not define a standard `test` script or show a configured unit/browser test runner. Standalone scripts exist under `scripts/`, but they were not run.
- Console errors/warnings, browser compatibility, responsive overflow, and production performance cannot be verified from this static review.

## 4. Dependencies and implementation technologies found

This is a brief inventory for interpreting the architecture; it is not the full technology-stack tutorial requested as a later phase.

| Technology | Evidence and role |
|---|---|
| JavaScript / JSX | Application pages, React components, helpers, API routes, and scripts. |
| Next.js 15 App Router | Routing, server-rendered pages, client components, route handlers, layout, and build/runtime. |
| React 19 | UI and client state/hooks. |
| Tailwind CSS 4 and PostCSS | Utility-based UI styling; PostCSS is configured with the Tailwind plugin. |
| Microsoft SQL Server | Persistent user, preference, study, test, PYQ, mentor, and engagement data. |
| `mssql` and `msnodesqlv8` | SQL Server access, using the Windows ODBC/Trusted Connection setup in the database helper. |
| `bcryptjs` | Password hashing and verification. |
| `nodemailer` | SMTP mail sending for password reset, mentor status, and related notifications. |
| `@google/genai` | Server-side Gemini API calls for the AI Tutor, when configured. |
| `@mediapipe/tasks-vision` | Client-side camera/face/object detection used by exam checks. Model and WASM assets are fetched from external URLs at runtime. |
| `lucide-react` | UI icons. |
| `@types/mssql` | Development-time type package; source is JavaScript rather than TypeScript. |
| Node.js scripts | Database migrations/setup, seed/inspection/cleanup tools, generated dark CSS, and standalone verification scripts. |
| Git/GitHub | Repository metadata indicates a GitHub-hosted project; Git is not an application runtime dependency. |

Installed/configured does not always mean active: MediaPipe is used in the test-room component; Gemini's SDK is used in the tutor route but requires a server key; Nodemailer is used but real delivery requires SMTP configuration. Google OAuth was not found. Hosting/deployment platform configuration was not found in the inspected root files.

## 5. Phase 1–2 conclusions

- The repository is a single Next.js full-stack application, not a separate frontend and backend service deployment.
- SQL Server is the primary persistent store for account and student/mentor data.
- Static study resources are served from `public/`; other files use local server storage.
- There are implemented foundations across many student and mentor features, but source presence should not be confused with verified behavior.
- Production readiness is limited by the credential in README, application-status privacy, activation-token logging, local-disk/Windows-specific database assumptions, and the incomplete live-video implementation.
- No cleanup, code edits, dependency removal, README rewrite, or UI change was performed as part of this phase.

## 6. Recommended next actions

1. Rotate the documented admin credential if it is real or has been used; remove it from the README and any tracked history as appropriate.
2. Stop logging activation tokens and review access to existing production logs.
3. Restrict application status lookup and remove internal admin notes from applicant-visible responses.
4. Review the question-image endpoint's authorization and the public database probe before production exposure.
5. Confirm deployment requirements for SQL Server and durable file storage before choosing a hosting platform.
6. Decide whether live video is in scope; if so, design and implement a real signaling service before claiming live calls work.
7. Add PYQ pagination and reconcile the mentor-request UI route with its documented workflow.
8. Reconcile the README with actual scripts, environment variables, authentication options, and file validation.
9. Run a controlled local build and test workflow, then test login, onboarding, dashboard persistence, PYQ import/review/attempt, mentor application/status, written solution, and error cases in a browser.

## 7. Review limitations

The following items remain unverified and should not be represented as confirmed pass/fail results:

- Production build, lint, and test outcomes.
- Database schema state and migration success on the target SQL Server.
- Login, email delivery, resume upload/streaming, written-solution retention, and other database-backed workflows.
- Whether a README password is active or present in repository history.
- Runtime console errors and warnings.
- Actual responsive behavior and browser/device compatibility.
- PDF content, PDF URL availability for every mapped filename, and any copyright/licensing status.
- Deployment provider, secret configuration, and production storage/database setup.

---

This report covers the static Phase 1–2 assessment only. It does not authorize or perform code cleanup.
