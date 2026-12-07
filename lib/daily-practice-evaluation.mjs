const SUBJECTS = ["Physics", "Chemistry", "Mathematics"];

function percentage(correct, attempted) {
  return attempted ? Math.round((correct / attempted) * 100) : null;
}

function sessionFromAnswers(date, dailyAnswers) {
  const uniqueAnswers = new Map();
  for (const answer of dailyAnswers) {
    if (answer.d === date && answer.src === "daily" && answer.q) {
      uniqueAnswers.set(answer.q, answer);
    }
  }
  const rows = [...uniqueAnswers.values()];
  const correct = rows.filter((answer) => answer.ok).length;
  const wrong = rows.length - correct;
  return {
    date,
    attempted: rows.length,
    correct,
    wrong,
    marks: correct * 4 - wrong,
    accuracy: percentage(correct, rows.length),
  };
}

export function restoreDailyPracticeResponses({ questions = [], answers = [], practiceDate = "" }) {
  const answersByQuestion = new Map();
  for (const answer of answers) {
    if (answer.d === practiceDate && answer.src === "daily" && answer.q) {
      answersByQuestion.set(JSON.stringify([answer.s, answer.c, answer.q]), Boolean(answer.ok));
    }
  }

  const responses = {};
  for (const question of questions) {
    const key = JSON.stringify([question.subject, question.chapter, question.text]);
    if (answersByQuestion.has(key)) {
      responses[String(question.id)] = { correct: answersByQuestion.get(key) };
    }
  }

  return {
    responses,
    complete: questions.length > 0 && questions.every((question) => (
      Object.hasOwn(responses, String(question.id))
    )),
  };
}

export function evaluateDailyPractice({ questions = [], responses = {}, previousAnswers = [], practiceDate = "" }) {
  const responseFor = (question) => responses[String(question.id)] || null;
  const subjectResults = SUBJECTS.map((subject) => {
    const subjectQuestions = questions.filter((question) => question.subject === subject);
    const answered = subjectQuestions
      .map((question) => ({ question, response: responseFor(question) }))
      .filter(({ response }) => response);
    const correct = answered.filter(({ response }) => response.correct).length;
    const wrong = answered.length - correct;
    const timed = answered.map(({ response }) => Number(response.timeSpentMs) || 0).filter((time) => time > 0);
    return {
      subject,
      total: subjectQuestions.length,
      correct,
      wrong,
      unanswered: subjectQuestions.length - answered.length,
      attempted: answered.length,
      marks: correct * 4 - wrong,
      maximumMarks: subjectQuestions.length * 4,
      accuracy: percentage(correct, answered.length),
      averageTimeMs: timed.length ? Math.round(timed.reduce((sum, time) => sum + time, 0) / timed.length) : null,
      timedQuestions: timed.length,
    };
  });

  const rows = questions.map((question) => ({ question, response: responseFor(question) }));
  const correct = rows.filter(({ response }) => response?.correct).length;
  const attempted = rows.filter(({ response }) => response).length;
  const wrong = attempted - correct;
  const unanswered = questions.length - attempted;
  const marks = correct * 4 - wrong;
  const timedAnswers = rows
    .map(({ response }) => Number(response?.timeSpentMs) || 0)
    .filter((time) => time > 0);
  const correctTimes = rows
    .filter(({ response }) => response?.correct)
    .map(({ response }) => Number(response.timeSpentMs) || 0)
    .filter((time) => time > 0);
  const wrongTimes = rows
    .filter(({ response }) => response && !response.correct)
    .map(({ response }) => Number(response.timeSpentMs) || 0)
    .filter((time) => time > 0);

  const reviewMap = new Map();
  for (const { question, response } of rows) {
    if (response?.correct) continue;
    const concept = question.subtopic || question.topic || question.chapter || "Unspecified topic";
    const key = `${question.subject}:${question.chapter}:${concept}`;
    const current = reviewMap.get(key) || {
      subject: question.subject,
      chapter: question.chapter,
      concept,
      wrong: 0,
      unanswered: 0,
    };
    if (response) current.wrong += 1;
    else current.unanswered += 1;
    reviewMap.set(key, current);
  }
  const conceptsToReview = [...reviewMap.values()]
    .sort((left, right) => (right.wrong + right.unanswered) - (left.wrong + left.unanswered));

  const measuredSubjects = subjectResults.filter((subject) => subject.accuracy !== null);
  const accuracies = measuredSubjects.map((subject) => subject.accuracy);
  const consistencyScore = measuredSubjects.length === SUBJECTS.length
    ? 100 - (Math.max(...accuracies) - Math.min(...accuracies))
    : null;
  const rankedSubjects = [...measuredSubjects].sort((left, right) => right.accuracy - left.accuracy);
  const hasSubjectAccuracySpread = rankedSubjects.length > 1
    && rankedSubjects[0].accuracy !== rankedSubjects[rankedSubjects.length - 1].accuracy;

  const sessionDate = practiceDate || new Date().toLocaleDateString("en-CA");
  const previousDates = [...new Set(previousAnswers
    .filter((answer) => answer.src === "daily" && answer.d && answer.d < sessionDate)
    .map((answer) => answer.d))]
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 5);
  const previousSessions = previousDates.map((date) => sessionFromAnswers(date, previousAnswers));

  const recommendations = [];
  if (unanswered > 0) {
    recommendations.push(`Complete or revisit the ${unanswered} unanswered question${unanswered === 1 ? "" : "s"} in this set.`);
  }
  if (conceptsToReview.length) {
    recommendations.push(`Review ${conceptsToReview.slice(0, 3).map((item) => `${item.subject}: ${item.concept}`).join(", ")}.`);
  }
  if (hasSubjectAccuracySpread) {
    const focus = rankedSubjects[rankedSubjects.length - 1];
    recommendations.push(`${focus.subject} had the lowest observed accuracy in this set (${focus.accuracy}%); use it as a short-term revision focus.`);
  }
  if (!recommendations.length && questions.length) {
    recommendations.push("All attempted questions in this set were correct. Continue with new questions to check retention across a larger sample.");
  }
  if (!questions.length) {
    recommendations.push("No questions were available to evaluate in this practice set.");
  }

  return {
    total: questions.length,
    correct,
    wrong,
    unanswered,
    attempted,
    marks,
    maximumMarks: questions.length * 4,
    accuracy: percentage(correct, attempted),
    subjectResults,
    subjectStrength: {
      highest: rankedSubjects[0] || null,
      lowest: hasSubjectAccuracySpread ? rankedSubjects[rankedSubjects.length - 1] : null,
      tied: rankedSubjects.length > 1 && !hasSubjectAccuracySpread,
    },
    consistencyScore,
    averageTimeMs: timedAnswers.length
      ? Math.round(timedAnswers.reduce((sum, time) => sum + time, 0) / timedAnswers.length)
      : null,
    timedQuestions: timedAnswers.length,
    correctAverageTimeMs: correctTimes.length
      ? Math.round(correctTimes.reduce((sum, time) => sum + time, 0) / correctTimes.length)
      : null,
    wrongAverageTimeMs: wrongTimes.length
      ? Math.round(wrongTimes.reduce((sum, time) => sum + time, 0) / wrongTimes.length)
      : null,
    conceptsToReview,
    previousSessions,
    accuracyChange: percentage(correct, attempted) !== null && previousSessions[0]?.accuracy !== null && previousSessions[0]?.accuracy !== undefined
      ? percentage(correct, attempted) - previousSessions[0].accuracy
      : null,
    recommendations,
  };
}
