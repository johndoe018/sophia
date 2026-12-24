import type { Theme } from "./theme";

export type Topic = {
  id: string;
  collection?: string | null;
  lecture: number;
  name: string;
  total: number;
  mastered: number;
  review: number;
  seen: number;
};
export type Rank = {
  place: number;
  name: string;
  mine: boolean;
  xp: number;
  mastered: number;
};
export type Mistake = {
  id: string;
  topic: string;
  prompt: string;
  wrong: number;
  state: "learning" | "needs_review";
};
export type Profile = {
  name: string;
  listed: boolean;
  group: string;
  theme: Theme;
  highlightAnswers: boolean;
};
export type Saved = {
  id: string;
  mode: string;
  title: string;
  pos: number;
  total: number;
};
export type Home = Profile & {
  isOwner: boolean;
  topics: Topic[];
  rankings: Rank[];
  goal: number;
  achievements: number;
  attempts: number;
  correct: number;
  recent: number;
  recentCorrect: number;
  open: Saved[];
};
export type AdminData = {
  asOf: string;
  registered: number;
  members: number;
  listed: number;
  remaining: number;
  activeToday: number;
  attempts: number;
  correct: number;
  minStudents: number;
  topics: {
    lecture: number;
    name: string;
    attempts: number;
    mistakes: number;
  }[];
};
export type Feedback = {
  selected: string;
  right: string;
  correct: boolean;
  explanation: string;
  explanationKk?: string | null;
  source: string;
  page: number;
  xp: number;
  state: string;
};
export type Question = Saved & {
  finished: false;
  reviewing: boolean;
  marks: (boolean | null)[];
  hintPosition: number | null;
  question: string;
  prompt: string;
  promptKk?: string | null;
  topic: string;
  options: { id: string; label: string; labelKk?: string | null }[];
  feedback: Feedback | null;
};
export type Summary = {
  finished: true;
  id: string;
  total: number;
  correct: number;
  mastered: number;
  added: number;
  xp: number;
};
export type Session = Question | Summary;
// One-based positions in the assigned, shuffled order. Wrap around skipped items.
export function nextUnanswered({
  marks,
  pos,
}: Pick<Question, "marks" | "pos">) {
  for (let i = 0; i < marks.length - 1; i++) {
    const at = (pos + i) % marks.length;
    if (marks[at] === null) return at + 1;
  }
  return null;
}
export type Setup = {
  mode: "mixed" | "topic" | "review" | "retry";
  topic?: string;
  question?: string;
  previous?: string;
  length?: number;
};
export function percent(n: number, d: number) {
  return d ? Math.round((n / d) * 100) : 0;
}
export function focus(topics: Topic[]) {
  return [...topics]
    .filter((t) => !t.collection && t.total > t.mastered)
    .sort(
      (a, b) =>
        b.review - a.review ||
        a.mastered / a.total - b.mastered / b.total ||
        b.seen - a.seen ||
        a.lecture - b.lecture,
    )[0];
}
export function totals(home: Home) {
  const sum = (key: "mastered" | "review" | "total") =>
    home.topics.reduce(
      (n, t) => n + (t.collection && key !== "review" ? 0 : t[key]),
      0,
    );
  return {
    mastered: sum("mastered"),
    review: sum("review"),
    total: sum("total"),
    accuracy: percent(home.correct, home.attempts),
    place: home.rankings.find((r) => r.mine)?.place,
  };
}
