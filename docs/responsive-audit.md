# Responsive UI audit

Audited on 25 December 2026 against the local development application.

## Coverage and method

Checked layout widths of 320, 390, 768, 1024, and 1440 CSS pixels, plus selected checks at 640, 1280, and 1920 pixels. Checked short viewports at 320 ? 480 and 768 ? 360 and a mobile/touch viewport at 390 ? 700. Browser scrollbar space reduces the document's usable width on some checks.

The main matrix contains 160 page/section and width combinations: 60 public-page checks, 70 student-section checks, and 30 mentor/admin checks. The final matrix had no page-level horizontal overflow. Selected screens also received screenshot inspection and interaction checks; a dimension check alone is not a complete visual or functional test.

Public pages used the actual local application and anonymous session. Protected layouts used browser-only sample API responses for student, mentor, and admin data. These fixtures did not authenticate to the server or change application data. Fixture write attempts were blocked. Long names, email addresses, mathematics, questions, and completed solutions were included in additional checks.

## Sections reviewed

| Area | Coverage |
| --- | --- |
| Public pages | Home, About, Features, FAQ, Resources, login, signup, password reset, onboarding, mentor registration and application lookup, not-found screen |
| Student workspace | Overview, study plan, daily practice, Practice Questions, PYQ Practice, mock tests, mistake book, AI Tutor, Mentor Solutions, study circle, weekly challenge, live sessions, progress, profile |
| Mentor workspace | Written solution queue, in-progress and sent tabs, question generation/review, image viewer |
| Admin workspace | Mentor applications, application details, interview scheduling, PYQ review/editor, Daily Practice review/editor, chapter weightages and unsaved-change confirmation |
| Shared components | Headers, footer, cards, navigation, dropdowns, notifications, question text/mathematics, images, loading/error/access screens |
| Timed exam components | Source review of question room, results, camera/confirmation dialogs, and phone-device notice |

## Changes made

- Kept the student/public header in a single stable-height row so narrow-phone wrapping does not overlap the workspace navigation. Allowed brand text to wrap within its allotted space and increased desktop header room.
- Made the student drawer inaccessible while closed. Added background scroll locking, keyboard focus containment, Escape dismissal, focus restoration, and closing when resizing to desktop.
- Gave mentor navigation its own wrapping row below desktop widths. Kept admin header controls on one row on narrow phones and increased header control sizes.
- Moved notifications into a viewport-level portal so the header's backdrop filter cannot constrain the popup. Limited height to the visible screen and kept its list scrollable and controls accessible.
- Stacked question/tutor panels below the extra-large breakpoint and removed forced question-card heights on smaller screens.
- Added minimum-width containment to shared cards and controls, wrapping for long text, and width limits for images/video. Study circle forms stack on phones; question action rows and PYQ status filters wrap.
- Kept long equations in their own horizontal scrolling containers without widening the surrounding page.
- Limited dialogs and image viewers to dynamic viewport height, removed fixed minimum image-viewer heights, added close-button labels, and fixed a shrinking interview icon.
- Updated dropdown positioning to respond to visual viewport changes, including mobile keyboard resizing.
- Preserved text sizing on mobile and used 16px input text on narrow touch devices to avoid automatic input zoom.

## Verification

- All 33 existing/newly available Node tests passed: node --test tests/*.test.mjs.
- TypeScript passed with no emit and incremental output disabled.
- Git whitespace checks passed.
- Tested public menu opening/Escape dismissal and resource search/no-results behavior.
- Tested student drawer opening, focus, background lock, Escape dismissal, and focus restoration.
- Tested notification viewport containment, switching to all messages, and Escape dismissal.
- Tested dropdown viewport containment, subject selection/loading questions, Escape dismissal, and focus restoration.
- Tested populated progress, completed written solutions, and image viewer containment at 320 ? 480.
- Tested interview dialog scrolling at 320 ? 480 and unsaved-change confirmation at 768 ? 360.
- Inspected a dark-theme mentor screen at phone width in addition to light-theme screenshots.

## Limits and existing product behavior

Real-account database operations, email delivery, AI generation, file upload delivery, and secure timed-exam camera/fullscreen flows were not exercised end to end. Protected layout fixtures validate rendering and local interactions, not server authorization or persistence. Password reset was checked in its invalid/no-token state. Not every record/status combination or error condition was rendered.

Mock tests and weekly challenges intentionally prohibit starting an exam on a phone; this rule is preserved. Their browsing layouts remain available. Camera-security dialogs were improved through source review but a monitored exam was not started.

The checks used Chromium emulation. Physical iOS/Android devices, Safari, Firefox, virtual-keyboard behavior on real devices, and a production build were not validated. These remain release checks; this audit does not certify every device or every backend workflow.
