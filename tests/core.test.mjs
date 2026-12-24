import test from "node:test";
import assert from "node:assert/strict";
import { focus, percent, totals, nextUnanswered } from "../src/model.ts";
import { validate } from "../scripts/bank.mjs";
const topics = [
  { lecture: 1, seen: 0, total: 10, review: 0, mastered: 0 },
  { lecture: 2, seen: 8, total: 10, review: 1, mastered: 7 },
];
test("zero and rounded accuracy", () => {
  assert.equal(percent(1, 0), 0);
  assert.equal(percent(2, 3), 67);
});
test("prioritise review, otherwise low mastery", () => {
  assert.equal(focus(topics).lecture, 2);
  assert.equal(focus(topics.map((t) => ({ ...t, review: 0 }))).lecture, 1);
  assert.equal(focus([]), undefined);
});
test("mastery counts and rank", () =>
  assert.deepEqual(
    totals({
      topics,
      attempts: 10,
      correct: 4,
      rankings: [{ mine: true, place: 2 }],
    }),
    { review: 1, mastered: 7, total: 20, accuracy: 40, place: 2 },
  ));
const options = ["north", "east", "south", "west"].map((label) => ({
  label,
  id: crypto.randomUUID(),
}));
const t = { id: "L01", lecture: 1, name: "Unit", file: "fixture", pages: 2 };
const q = {
  id: "Q1",
  lecture: 1,
  topic: "L01",
  prompt: "Direction?",
  source: t.file,
  page: 1,
  anchor: "north",
  difficulty: "easy",
  explanation: "Test",
  answer: options[0].id,
  options,
};
test("validator checks references and stable IDs", () => {
  const check = (x) =>
    validate(
      { topics: [t], questions: [{ ...q, ...x }] },
      { 1: { file: "fixture", slides: ["north", "south"] } },
    );
  check({});
  for (const changes of [
    { anchor: "absent" },
    { page: 2 },
    { answer: "invalid" },
    { options: [...options, options[0]] },
    { explanation: "" },
    { difficulty: "unrated" },
  ])
    assert.throws(() => check(changes));
});

test("five-choice imports require a complete and distinct translation", () => {
  const labels = ["Солтүстік", "Шығыс", "Оңтүстік", "Батыс", "Орталық"];
  const translated = {
    ...q,
    promptKk: "Бағытты таңдаңыз.",
    explanationKk: "Бағыт солтүстікті көрсетеді.",
    options: [...options, { id: crypto.randomUUID(), label: "center" }].map(
      (o, i) => ({ ...o, labelKk: labels[i] }),
    ),
  };
  const check = (x) => validate({ topics: [t], questions: [x] });
  check(translated);
  for (const patch of [
    { promptKk: " " },
    { promptKk: null },
    { explanationKk: null },
    { options: translated.options.slice(0, 3) },
    {
      options: translated.options.map((o, i) =>
        i === 4 ? { ...o, labelKk: "" } : o,
      ),
    },
    {
      options: translated.options.map((o, i) =>
        i === 4 ? { ...o, labelKk: " солтүстік " } : o,
      ),
    },
  ])
    assert.throws(() => check({ ...translated, ...patch }));
});

test("numeric navigation skips attempted cards and wraps around gaps", () => {
  const marks = [null, true, false, null];
  assert.equal(nextUnanswered({ marks, pos: 2 }), 4);
  assert.equal(nextUnanswered({ marks, pos: 4 }), 1);
  assert.equal(nextUnanswered({ marks: [true, null, false], pos: 2 }), null);
  assert.equal(nextUnanswered({ marks: [false, true], pos: 1 }), null);
  assert.equal(nextUnanswered({ marks: [null], pos: 1 }), null);
});

test("separate sets share the review queue and leave lecture mastery alone", () => {
  const extra = {
    lecture: 99,
    collection: "Exercises",
    total: 50,
    mastered: 40,
    seen: 49,
    review: 9,
  };
  const home = {
    topics: [...topics, extra],
    rankings: [],
    attempts: 0,
    correct: 0,
  };
  assert.equal(totals(home).total, 20);
  assert.equal(totals(home).mastered, 7);
  assert.equal(totals(home).review, 10);
  assert.equal(focus(home.topics).lecture, 2);
});
