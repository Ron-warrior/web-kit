// Shared review controls for the question banks:
//
// - Spaced review schedule (leaving-cert-study Bank.svelte): a question gets a
//   review after its first full tick, doubles its interval when marked reviewed
//   (1, 2, 4 ... 60 days), and can be due now, this week, or cleared.
// - "Weakest first" review queue (leaving-cert-study-rushed Bank.svelte):
//   rank questions below full marks, never started, then full marks; sort the
//   queue and count each group.
//
// All functions are pure: pass the current records and get a new object back.

export const MAX_REVIEW_INTERVAL_DAYS = 60;
export const REVIEW_RANK = { BELOW: 0, FRESH: 1, FULL: 2 };

/**
 * The question id both study apps use: `<year>-<section>-<number>`.
 *
 * @param {{year: number|string, section: string, number: number}} question
 * @returns {string}
 */
export function questionId(question) {
  return `${question.year}-${question.section}-${question.number}`;
}

/** @param {Date|string|number} now */
function timeOf(now) {
  return now instanceof Date ? now.getTime() : typeof now === "number" ? now : Date.parse(now);
}

/** @param {Date|string|number} now */
function isoOf(now) {
  return new Date(timeOf(now)).toISOString();
}

/** Mirror the apps' `next.setDate(next.getDate() + days)` local-date maths. */
function plusDays(now, days) {
  const next = new Date(timeOf(now));
  next.setDate(next.getDate() + days);
  return next.toISOString();
}

/**
 * Add a question to the review schedule for the first time (next check in one
 * day). An existing schedule is left unchanged.
 *
 * @template R
 * @param {Record<string, R>} reviews
 * @param {string} id
 * @param {Date|string|number} [now]
 * @returns {Record<string, R|{last: string, next: string, interval: number}>}
 */
export function scheduleReviewState(reviews, id, now = new Date()) {
  if (reviews[id]) return reviews;
  return {
    ...reviews,
    [id]: { last: isoOf(now), next: plusDays(now, 1), interval: 1 },
  };
}

/**
 * Put a question in the queue as due now (used by "quick recall" in
 * leaving-cert-study). An existing review is left unchanged.
 *
 * @param {Record<string, any>} reviews
 * @param {string} id
 * @param {Date|string|number} [now]
 */
export function addDueReviewState(reviews, id, now = new Date()) {
  if (reviews[id]) return reviews;
  const stamp = isoOf(now);
  return { ...reviews, [id]: { last: stamp, next: stamp, interval: 1 } };
}

/**
 * Mark a scheduled question reviewed: double its interval (at least 1 day, at
 * most 60 days) from `now`. A question that is not scheduled is unchanged.
 *
 * @template R
 * @param {Record<string, R>} reviews
 * @param {string} id
 * @param {Date|string|number} [now]
 * @returns {Record<string, R|{last: string, next: string, interval: number}>}
 */
export function markReviewedState(reviews, id, now = new Date()) {
  const current = reviews[id];
  if (!current) return reviews;
  const interval = Math.min(
    MAX_REVIEW_INTERVAL_DAYS,
    Math.max(1, Number(current.interval) || 1) * 2,
  );
  return {
    ...reviews,
    [id]: { last: isoOf(now), next: plusDays(now, interval), interval },
  };
}

/**
 * Remove a question from the review schedule.
 *
 * @template R
 * @param {Record<string, R>} reviews
 * @param {string} id
 * @returns {Record<string, R>}
 */
export function clearReviewState(reviews, id) {
  if (!reviews[id]) return reviews;
  const next = { ...reviews };
  delete next[id];
  return next;
}

/**
 * True when a scheduled review exists and its `next` date is at or before now.
 *
 * @param {{next: string}|undefined|null} review
 * @param {Date|string|number} [now]
 * @returns {boolean}
 */
export function isReviewDue(review, now = new Date()) {
  if (!review) return false;
  const next = Date.parse(review.next);
  return Number.isFinite(next) && next <= timeOf(now);
}

/**
 * True when a review is due within the next `days` days (default seven),
 * matching the "This week" review filter.
 *
 * @param {{next: string}|undefined|null} review
 * @param {Date|string|number} [now]
 * @param {number} [days]
 * @returns {boolean}
 */
export function isReviewDueWithin(review, now = new Date(), days = 7) {
  if (!review) return false;
  const next = Date.parse(review.next);
  return Number.isFinite(next) && next <= timeOf(now) + days * 86_400_000;
}

/**
 * Total marks ticked for a question.
 *
 * @param {{rubric?: Array<{marks?: number}>}} question
 * @param {Record<string, number[]>} marks
 * @param {string} [id]
 * @returns {number}
 */
export function markedTotal(question, marks, id = questionId(question)) {
  return (marks[id] ?? []).reduce(
    (sum, index) => sum + (question.rubric?.[index]?.marks ?? 0),
    0,
  );
}

/**
 * Tick or untick one rubric point. Returns the new marks record and whether
 * every rubric point is now ticked. The input record is not changed.
 *
 * @param {Record<string, number[]>} marks
 * @param {{rubric: unknown[], year: number|string, section: string, number: number}} question
 * @param {number} index
 * @param {boolean} checked
 * @param {string} [id]
 * @returns {{marks: Record<string, number[]>, complete: boolean}}
 */
export function setRubricMark(marks, question, index, checked, id = questionId(question)) {
  const next = new Set(marks[id] ?? []);
  if (checked) next.add(index);
  else next.delete(index);
  const updated = { ...marks };
  if (next.size) updated[id] = [...next].sort((a, b) => a - b);
  else delete updated[id];
  return {
    marks: updated,
    complete: next.size === (question.rubric?.length ?? 0),
  };
}

/**
 * Review queue rank: 0 = marked below full marks, 1 = never ticked, 2 = full
 * marks. (Questions with no marks available are never "full".)
 *
 * @param {{marks: number, rubric?: Array<{marks?: number}>}} question
 * @param {Record<string, number[]>} marks
 * @param {string} [id]
 * @returns {0|1|2}
 */
export function reviewRank(question, marks, id = questionId(question)) {
  if (!marks[id]?.length) return REVIEW_RANK.FRESH;
  const total = markedTotal(question, marks, id);
  return question.marks > 0 && total >= question.marks
    ? REVIEW_RANK.FULL
    : REVIEW_RANK.BELOW;
}

/**
 * Build the "Weakest first" review queue: below-full questions first (lowest
 * mark ratio, then biggest mark questions), then never-started questions, with
 * full-mark questions left out.
 *
 * @template Q
 * @param {Q[]} questions
 * @param {Record<string, number[]>} marks
 * @param {(question: Q) => string} [qid]
 * @returns {Q[]}
 */
export function reviewQueue(questions, marks, qid = questionId) {
  return questions
    .filter((question) => reviewRank(question, marks, qid(question)) < REVIEW_RANK.FULL)
    .sort((a, b) => {
      const rankA = reviewRank(a, marks, qid(a));
      const rankB = reviewRank(b, marks, qid(b));
      if (rankA !== rankB) return rankA - rankB;
      if (rankA === REVIEW_RANK.BELOW) {
        const ratioA = markedTotal(a, marks, qid(a)) / a.marks;
        const ratioB = markedTotal(b, marks, qid(b)) / b.marks;
        if (ratioA !== ratioB) return ratioA - ratioB;
      }
      if (a.marks !== b.marks) return b.marks - a.marks;
      return (
        String(b.year).localeCompare(String(a.year)) ||
        String(a.section).localeCompare(String(b.section)) ||
        a.number - b.number
      );
    });
}

/**
 * Count the three review groups for a set of questions.
 *
 * @param {any[]} questions
 * @param {Record<string, number[]>} marks
 * @param {(question: any) => string} [qid]
 * @returns {{below: number, fresh: number, full: number}}
 */
export function reviewCounts(questions, marks, qid = questionId) {
  const counts = { below: 0, fresh: 0, full: 0 };
  for (const question of questions) {
    const rank = reviewRank(question, marks, qid(question));
    if (rank === REVIEW_RANK.BELOW) counts.below += 1;
    else if (rank === REVIEW_RANK.FRESH) counts.fresh += 1;
    else counts.full += 1;
  }
  return counts;
}

/**
 * Pick the weakest topic from per-topic stats (for example the apps'
 * `topicStats` map of `slug -> {marks, score}`).
 *
 * Eligible topics have `marks > 0`. A result is only returned once at least
 * one eligible topic has `score > 0`; otherwise (all-zero, no attempts, no
 * eligible topics or an empty map) this returns `null` so the caller can show
 * its own "mark some questions first" message. Among eligible topics the
 * lowest `score / marks` ratio wins (an untouched topic has ratio 0); equal
 * ratios go to the larger `marks` pool, and any remaining tie keeps the first
 * key in input order.
 *
 * @param {Record<string, {marks?: number, score?: number}>} stats
 * @returns {string|null}
 */
export function pickWeakestTopic(stats) {
  const entries = Object.entries(stats ?? {}).filter(([, stat]) => stat && stat.marks > 0);
  if (!entries.some(([, stat]) => stat.score > 0)) return null;
  let [weakestKey, weakest] = entries[0];
  for (const [key, stat] of entries.slice(1)) {
    const ratio = stat.score / stat.marks;
    const weakestRatio = weakest.score / weakest.marks;
    if (ratio < weakestRatio || (ratio === weakestRatio && stat.marks > weakest.marks)) {
      weakestKey = key;
      weakest = stat;
    }
  }
  return weakestKey;
}
