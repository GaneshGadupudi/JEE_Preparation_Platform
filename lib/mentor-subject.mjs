export const MENTOR_SUBJECTS = Object.freeze(["Mathematics", "Physics", "Chemistry"]);

export function matchesMentorSubject(mentorSubject, requestSubject) {
  return String(mentorSubject ?? "").trim().toLowerCase() ===
    String(requestSubject ?? "").trim().toLowerCase();
}

export function getSingleMentorSubject(value) {
  const entries = String(value ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  if (!entries.length) return null;

  const subjects = new Set();
  for (const entry of entries) {
    const subject = MENTOR_SUBJECTS.find((name) =>
      entry === name || entry.startsWith(`${name} - `),
    );
    if (!subject) return null;
    subjects.add(subject);
  }

  return subjects.size === 1 ? [...subjects][0] : null;
}
