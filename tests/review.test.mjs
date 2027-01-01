import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_REVIEW_INTERVAL_DAYS,
  REVIEW_RANK,
  questionId,
  scheduleReviewState,
  addDueReviewState,
  markReviewedState,
  clearReviewState,
  isReviewDue,
  isReviewDueWithin,
  markedTotal,
  setRubricMark,
  reviewRank,
  reviewQueue,
  reviewCounts,
  pickWeakestTopic,
} from "../lib/review.js";

const day = 86_400_000;
const now = new Date(2027, 0, 10, 12, 0, 0);

function question(overrides = {}) {
  return {
    year: 2024,
    section: "A",
    number: 1,
    marks: 6,
    rubric: [{ marks: 2 }, { marks: 2 }, { marks: 2 }],
    ...overrides,
  };
}

test("questionId uses year-section-number", () => {
  assert.equal(questionId(question()), "2024-A-1");
});

test("scheduleReviewState adds a one-day review once", () => {
  const first = scheduleReviewState({}, "q1", now);
  assert.equal(first.q1.interval, 1);
  assert.equal(first.q1.last, now.toISOString());
  assert.ok(Math.abs(Date.parse(first.q1.next) - now.getTime() - day) < 3_600_000);
  assert.ok(Date.parse(first.q1.next) > now.getTime());

  const existing = { q1: { last: "x", next: "y", interval: 4 } };
  assert.equal(scheduleReviewState(existing, "q1", now), existing);
});

test("addDueReviewState puts a new question in the queue as due now", () => {
  const due = addDueReviewState({}, "q1", now);
  assert.equal(due.q1.last, now.toISOString());
  assert.equal(due.q1.next, now.toISOString());
  assert.equal(due.q1.interval, 1);
  assert.equal(isReviewDue(due.q1, now), true);
  const existing = { q1: { last: "a", next: "b", interval: 8 } };
  assert.equal(addDueReviewState(existing, "q1", now), existing);
});

test("markReviewedState doubles the interval and caps at 60 days", () => {
  const base = { q1: { last: "old", next: "old", interval: 1 } };
  const one = markReviewedState(base, "q1", now);
  assert.equal(one.q1.interval, 2);
  assert.equal(one.q1.last, now.toISOString());
  assert.ok(Math.abs(Date.parse(one.q1.next) - now.getTime() - 2 * day) < 3_600_000);
  assert.deepEqual(base.q1, { last: "old", next: "old", interval: 1 });

  assert.equal(
    markReviewedState({ q1: { interval: 30 } }, "q1", now).q1.interval,
    60,
  );
  assert.equal(
    markReviewedState({ q1: { interval: 60 } }, "q1", now).q1.interval,
    MAX_REVIEW_INTERVAL_DAYS,
  );
  assert.equal(markReviewedState({ q1: { interval: 0 } }, "q1", now).q1.interval, 2);

  const missing = { other: { interval: 1 } };
  assert.equal(markReviewedState(missing, "q1", now), missing);
});

test("clearReviewState removes a review without changing the input", () => {
  const reviews = { q1: { interval: 1 }, q2: { interval: 2 } };
  const next = clearReviewState(reviews, "q1");
  assert.deepEqual(next, { q2: { interval: 2 } });
  assert.deepEqual(reviews.q1, { interval: 1 });
  assert.equal(clearReviewState(reviews, "missing"), reviews);
});

test("isReviewDue and isReviewDueWithin check dates and ignore bad ones", () => {
  const due = { next: now.toISOString() };
  assert.equal(isReviewDue(due, now), true);
  assert.equal(isReviewDue(due, now.getTime() - 1), false);
  assert.equal(isReviewDue(null, now), false);
  assert.equal(isReviewDue({ next: "not a date" }, now), false);
  assert.equal(isReviewDue({}, now), false);

  const soon = { next: new Date(now.getTime() + 7 * day).toISOString() };
  assert.equal(isReviewDueWithin(soon, now), true);
  assert.equal(isReviewDueWithin(soon, now, 8), true);
  assert.equal(
    isReviewDueWithin({ next: new Date(now.getTime() + 7 * day + 1).toISOString() }, now),
    false,
  );
  assert.equal(isReviewDueWithin({ next: "bad" }, now), false);
  assert.equal(isReviewDueWithin(null, now), false);
});

test("markedTotal sums ticked rubric marks", () => {
  const q = question({ rubric: [{ marks: 1 }, { marks: 3 }, { marks: 2 }] });
  assert.equal(markedTotal(q, { "2024-A-1": [0, 2] }), 3);
  assert.equal(markedTotal(q, {}), 0);
  assert.equal(markedTotal(q, { "2024-A-1": [9] }), 0);
});

test("setRubricMark adds, removes, sorts and reports completion", () => {
  const q = question();
  const first = setRubricMark({}, q, 2, true);
  assert.deepEqual(first.marks, { "2024-A-1": [2] });
  assert.equal(first.complete, false);

  const second = setRubricMark(first.marks, q, 0, true);
  assert.deepEqual(second.marks["2024-A-1"], [0, 2]);
  const third = setRubricMark(second.marks, q, 1, true);
  assert.deepEqual(third.marks["2024-A-1"], [0, 1, 2]);
  assert.equal(third.complete, true);
  assert.deepEqual(second.marks["2024-A-1"], [0, 2]);

  const removed = setRubricMark(third.marks, q, 1, false);
  assert.deepEqual(removed.marks["2024-A-1"], [0, 2]);
  assert.equal(removed.complete, false);

  const empty = setRubricMark({ "2024-A-1": [0] }, q, 0, false);
  assert.deepEqual(empty.marks, {});
  assert.equal(empty.complete, false);

  const other = setRubricMark({ other: [0] }, q, 1, true);
  assert.deepEqual(other.marks, { other: [0], "2024-A-1": [1] });
});

test("reviewRank classifies fresh, below full and full", () => {
  const q = question({ rubric: [{ marks: 2 }, { marks: 2 }, { marks: 2 }] });
  assert.equal(reviewRank(q, {}), REVIEW_RANK.FRESH);
  assert.equal(reviewRank(q, { "2024-A-1": [] }), REVIEW_RANK.FRESH);
  assert.equal(reviewRank(q, { "2024-A-1": [0] }), REVIEW_RANK.BELOW);
  assert.equal(reviewRank(q, { "2024-A-1": [0, 1] }), REVIEW_RANK.BELOW);
  assert.equal(reviewRank(q, { "2024-A-1": [0, 1, 2] }), REVIEW_RANK.FULL);

  // A question with no total marks is never treated as full.
  const zero = question({ marks: 0, rubric: [{ marks: 0 }] });
  assert.equal(reviewRank(zero, { "2024-A-1": [0] }), REVIEW_RANK.BELOW);
});

test("reviewQueue orders weakest first, excludes full marks and counts groups", () => {
  const q1 = question({ year: 2024, section: "A", number: 1, marks: 6 });
  const q2 = question({ year: 2024, section: "A", number: 2, marks: 4, rubric: [{ marks: 1 }, { marks: 3 }] });
  const q3 = question({ year: 2023, section: "B", number: 3, marks: 10, rubric: [{ marks: 10 }] });
  const q4 = question({ year: 2024, section: "A", number: 4, marks: 6, rubric: [{ marks: 6 }] });
  const q5 = question({ year: 2024, section: "B", number: 5, marks: 6, rubric: [{ marks: 6 }] });
  const q6 = question({ year: 2024, section: "A", number: 6, marks: 10, rubric: [{ marks: 10 }] });
  const questions = [q1, q2, q3, q4, q5, q6];
  const marks = {
    "2024-A-1": [0], // 2/6 = 0.33, below
    "2024-A-2": [0], // 1/4 = 0.25, below
    "2024-A-6": [0], // full 10/10
    "2024-B-5": [0], // full 6/6
  };

  const queue = reviewQueue(questions, marks);
  assert.deepEqual(queue.map((q) => q.number), [2, 1, 3, 4]);
  assert.deepEqual(reviewCounts(questions, marks), { below: 2, fresh: 2, full: 2 });
});

test("reviewQueue breaks fresh ties by marks, year, section and number", () => {
  const a = question({ year: 2023, section: "A", number: 1, marks: 10, rubric: [{ marks: 10 }] });
  const b = question({ year: 2024, section: "B", number: 2, marks: 10, rubric: [{ marks: 10 }] });
  const c = question({ year: 2024, section: "A", number: 3, marks: 10, rubric: [{ marks: 10 }] });
  const d = question({ year: 2024, section: "A", number: 1, marks: 6, rubric: [{ marks: 6 }] });
  // Order: biggest marks first (10 before 6), then year desc, section asc,
  // number asc.
  assert.deepEqual(
    reviewQueue([a, b, c, d], {}).map((q) => `${q.year}-${q.section}-${q.number}`),
    ["2024-A-3", "2024-B-2", "2023-A-1", "2024-A-1"],
  );
});

test("pickWeakestTopic picks the lowest score/marks ratio", () => {
  const stats = {
    algebra: { count: 3, marks: 20, score: 10 }, // 0.50
    calculus: { count: 2, marks: 30, score: 12 }, // 0.40
    geometry: { count: 1, marks: 10, score: 6 }, // 0.60
  };
  assert.equal(pickWeakestTopic(stats), "calculus");
});

test("pickWeakestTopic breaks equal ratios by larger marks and then input order", () => {
  const equalRatio = {
    small: { marks: 5, score: 2 }, // 0.40
    large: { marks: 10, score: 4 }, // 0.40, bigger pool wins
  };
  assert.equal(pickWeakestTopic(equalRatio), "large");
  assert.equal(
    pickWeakestTopic({ first: { marks: 10, score: 4 }, second: { marks: 10, score: 4 } }),
    "first",
  );
  // An eligible untouched topic has ratio 0 and wins once anything is marked.
  assert.equal(
    pickWeakestTopic({
      started: { marks: 10, score: 2 },
      untouched: { marks: 5, score: 0 },
      empty: { marks: 0, score: 0 },
    }),
    "untouched",
  );
});

test("pickWeakestTopic returns null for all-zero, no-attempt and empty stats", () => {
  assert.equal(
    pickWeakestTopic({ algebra: { marks: 20, score: 0 }, calculus: { marks: 10, score: 0 } }),
    null,
  );
  assert.equal(pickWeakestTopic({ empty: { marks: 0, score: 0 } }), null);
  assert.equal(pickWeakestTopic({}), null);
  assert.equal(pickWeakestTopic(undefined), null);
});
