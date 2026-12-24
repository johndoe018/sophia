import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { applyTheme, type Theme } from "./theme";
import { QuestionNav } from "./QuestionNav";
import {
  ArrowRight,
  CheckCircle2,
  Languages,
  FileText,
  Images,
  XCircle,
  Eye,
  EyeOff,
  Sun,
  Moon,
  X,
  LockKeyhole,
  ShieldCheck,
  UsersRound,
  LogOut,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import {
  percent,
  nextUnanswered,
  focus,
  totals,
  type Home,
  type Rank,
  type Profile,
  type Topic,
  type Setup,
  type Mistake,
  type Session,
} from "./model";
export function Brand() {
  return (
    <div className="brand">
      sophia.<small>Philosophy study</small>
    </div>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {name
        .trim()
        .split(/\s+/)
        .map((w) => Array.from(w)[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function Track({ n, d }: { n: number; d: number }) {
  return (
    <div className="track" aria-hidden="true">
      <div
        className="fill"
        style={{ width: Math.min(100, percent(n, d)) + "%" }}
      />
    </div>
  );
}
export function ErrorBox({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="error">
      {error}
    </div>
  ) : null;
}
export function Login({
  login,
  error,
  busy,
}: {
  login: () => void;
  error: string;
  busy: boolean;
}) {
  return (
    <div className="entry">
      <section className="welcome">
        <div className="mast">
          <Brand />
          <div className="orbit" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="entry-body">
          <h1>Think. Practise. Master.</h1>
          <p>
            Prepare for your philosophy final with lecture-based questions,
            personal mistake review and group rankings.
          </p>
          <ErrorBox error={error} />
          <button className="btn full google" disabled={busy} onClick={login}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19">
              <path
                fill="currentColor"
                d="M21.8 12.2c0-.7-.06-1.4-.19-2H12v3.9h5.5c-.25 1.3-1 2.42-2.1 3.15a6.1 6.1 0 1 1 .5-10.1l2.94-2.9A10.15 10.15 0 1 0 12 22.15c5.8 0 9.8-4.05 9.8-9.95Z"
              />
            </svg>
            {busy ? "Connecting…" : "Continue with Google"}
          </button>
          <div className="access small">
            <LockKeyhole size={14} /> New members need a group invitation code.
          </div>
        </div>
      </section>
    </div>
  );
}
type EditProps = {
  profile?: Profile;
  openAdmin?: () => void;
  save: (p: object) => void;
  logout: () => void;
  remove: () => void;
  error: string;
  busy: boolean;
  close?: () => void;
};
export function Editor({
  profile,
  openAdmin,
  save,
  logout,
  remove,
  error,
  busy,
  close,
}: EditProps) {
  const [confirm, setConfirm] = useState(false);
  const [theme, setTheme] = useState<Theme>(profile?.theme ?? "light");
  useLayoutEffect(() => {
    if (!profile) return;
    applyTheme(theme);
    return () => applyTheme(profile.theme);
  }, [profile, theme]);
  const listed = profile?.listed ?? true;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  const content = (
    <div className="editor">
      <div className="sectionhead">
        <h2>{profile ? "Your profile" : "Join your study group"}</h2>
        {close && (
          <button className="icon" aria-label="Close profile" onClick={close}>
            <X />
          </button>
        )}
      </div>
      <ErrorBox error={error} />
      {openAdmin && (
        <button
          className="btn secondary full admin-link"
          onClick={openAdmin}
          disabled={busy}
        >
          <ShieldCheck aria-hidden="true" /> Admin dashboard{" "}
          <ChevronRight aria-hidden="true" />
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const highlightAnswers = f.has("highlightAnswers");
          save({
            name: f.get("name"),
            code: f.get("code"),
            listed: f.get("listed") === "show",
            ...(profile && theme !== profile.theme ? { theme } : {}),
            ...(profile && highlightAnswers !== profile.highlightAnswers
              ? { highlightAnswers }
              : {}),
          });
        }}
      >
        <label>
          Display name
          <input
            name="name"
            defaultValue={profile?.name}
            required
            minLength={2}
            maxLength={28}
            autoComplete="nickname"
            placeholder="Choose a nickname"
          />
        </label>
        {!profile && (
          <label>
            Invitation code
            <input
              name="code"
              autoComplete="off"
              required
              maxLength={100}
              type="password"
              placeholder="Enter your group code"
            />
          </label>
        )}
        {profile && (
          <fieldset className="rank-choice appearance" disabled={busy}>
            <legend>Appearance</legend>
            <div>
              <label>
                <input
                  type="radio"
                  name="theme"
                  value="light"
                  checked={theme === "light"}
                  onChange={() => setTheme("light")}
                />
                <Sun size={17} aria-hidden="true" /> Light
              </label>
              <label>
                <input
                  type="radio"
                  name="theme"
                  value="dark"
                  checked={theme === "dark"}
                  onChange={() => setTheme("dark")}
                />
                <Moon size={17} aria-hidden="true" /> Dark
              </label>
            </div>
          </fieldset>
        )}
        {profile && (
          <label className="hint-setting">
            <span>
              Highlight correct answers
              <span className="small" id="hint-help">
                Show the correct option in gray before you answer.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              name="highlightAnswers"
              aria-label="Highlight correct answers"
              aria-describedby="hint-help"
              defaultChecked={profile.highlightAnswers}
              disabled={busy}
            />
          </label>
        )}
        <fieldset className="rank-choice">
          <legend>Nickname and score on the group leaderboard</legend>
          <div>
            <label>
              <input
                type="radio"
                name="listed"
                value="show"
                defaultChecked={listed}
                required
              />
              <Eye size={17} aria-hidden="true" /> Show
            </label>
            <label>
              <input
                type="radio"
                name="listed"
                value="hide"
                defaultChecked={!listed}
              />
              <EyeOff size={17} aria-hidden="true" /> Hide
            </label>
          </div>
        </fieldset>
        <p className="small rank-note">
          Only group members see rankings. Your answers stay private.
        </p>
        <details className="small profile-privacy">
          <summary>Who can see my profile?</summary>
          <p>
            The group owner’s member list includes each member’s nickname and
            Google profile name. Show and Hide only change the leaderboard.
          </p>
        </details>
        <button className="btn full" disabled={busy}>
          {profile ? "Save changes" : "Join group"}
        </button>
      </form>
      <div className="qfoot">
        <button className="linkbtn" onClick={logout} disabled={busy}>
          <LogOut size={15} /> Sign out
        </button>
        <button className="linkbtn danger" onClick={() => setConfirm(!confirm)}>
          {confirm ? "Cancel" : "Delete account"}
        </button>
      </div>
      {confirm && (
        <div className="error">
          Your account, history, progress and score will be permanently deleted.
          <button className="btn delete full" disabled={busy} onClick={remove}>
            Permanently delete my account
          </button>
        </div>
      )}
    </div>
  );
  return profile ? (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      aria-label="Profile settings"
    >
      {content}
    </dialog>
  ) : (
    <div className="entry">
      <section className="card welcome">
        <Brand />
        {content}
      </section>
    </div>
  );
}
export function Rankings({
  home,
  all = false,
  more,
  edit,
}: {
  home: Home;
  all?: boolean;
  more?: () => void;
  edit: () => void;
}) {
  const rows: Rank[] = all ? home.rankings : home.rankings.slice(0, 3);
  const place = totals(home).place;
  return (
    <section className={"card " + (all ? "quizwrap" : "")}>
      <div className="sectionhead">
        <h3>{all ? home.group : "Group rankings"}</h3>
        {all ? (
          <span className="pill">All time</span>
        ) : (
          <button className="linkbtn" onClick={more}>
            View all
          </button>
        )}
      </div>
      {all && (
        <p className="notice">
          Earn 10 XP for your first correct answer and 15 XP for completing a
          recovery. Each reward is available once per question.
        </p>
      )}
      {rows.length === 0 && (
        <p className="small">No members have joined the rankings yet.</p>
      )}
      {rows.map((r) => (
        <div key={r.place} className={"rankrow " + (r.mine ? "me" : "")}>
          <span className="rank">{r.place}</span>
          <Avatar name={r.name} />
          <div className="name">
            {r.name}
            {r.mine ? " (you)" : ""}
            <div className="small">{r.mastered} mastered</div>
          </div>
          <b>{r.xp} XP</b>
        </div>
      ))}
      {!home.listed ? (
        <button className="linkbtn join" onClick={edit}>
          Join the rankings
        </button>
      ) : !all && place && place > 3 ? (
        <p className="small">You’re ranked #{place}</p>
      ) : null}
      {all && (
        <div className="divider">
          <h3>Group goal</h3>
          <p className="small">
            Each member’s first mastery of a question counts once, including
            members who keep their ranking private.
          </p>
          <Track n={home.achievements} d={home.goal} />
          <p>
            {home.achievements} / {home.goal} mastered together
          </p>
        </div>
      )}
    </section>
  );
}
export type Controls = {
  home: Home;
  start: (s: Setup) => void;
  resume: (id: string) => void;
  go: (p: string) => void;
  edit: () => void;
};
export function Dashboard(c: Controls) {
  const { home: h, start, go, resume } = c;
  const z = totals(h),
    next = focus(h.topics),
    s = h.open[0];
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">Your next step</div>
          <h2>{s ? "Continue your session" : "Ready to practise?"}</h2>
          <p>
            {s
              ? s.title + " · Question " + s.pos + " of " + s.total
              : "Build confidence, one question at a time."}
          </p>
        </div>
        <div className="actions">
          {s && (
            <button className="btn light" onClick={() => resume(s.id)}>
              Resume <ArrowRight />
            </button>
          )}
          <button
            className={"btn " + (s ? "outline" : "light")}
            onClick={() => go("practice")}
          >
            Start mixed practice <ArrowRight />
          </button>
        </div>
      </section>
      <div className="stats">
        {[
          ["Answered", h.attempts, "Practice attempts"],
          ["Accuracy", z.accuracy + "%", h.correct + " correct"],
          ["To review", z.review, "Unresolved mistakes"],
        ].map(([label, v, f]) => (
          <div key={label} className="card stat">
            <span className="small">{label}</span>
            <strong>{v}</strong>
            <span className={"small " + (label === "Accuracy" ? "up" : "")}>
              {f}
            </span>
          </div>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="card">
          <div className="sectionhead">
            <h3>Topic mastery</h3>
            <span className="small">
              {z.mastered} / {z.total} mastered
            </span>
          </div>
          {h.topics
            .filter((t) => !t.collection)
            .map((t) => (
              <button
                className="topicrow"
                key={t.id}
                onClick={() => start({ mode: "topic", topic: t.id })}
              >
                <span>
                  {t.name}
                  <small>
                    {t.mastered} / {t.total}
                    {!t.seen ? " · New" : ""}
                  </small>
                </span>
                <Track n={t.mastered} d={t.total} />
                <span className="pct">{percent(t.mastered, t.total)}%</span>
              </button>
            ))}
          {!z.total && <p>No questions available yet.</p>}
        </section>
        <div className="rightcol">
          <section className="card">
            <div className="sectionhead">
              <h3>Learn from mistakes</h3>
            </div>
            <div className="reviewbox">
              <span className="circle">{z.review}</span>
              <div>
                <b>Questions to revisit</b>
                <div className="small">
                  {z.review
                    ? "Build a streak of two correct answers."
                    : "You’re all caught up."}
                </div>
              </div>
            </div>
            <button
              className="btn full secondary"
              onClick={() => go("mistakes")}
            >
              Review mistakes <ArrowRight />
            </button>
          </section>
          <Rankings home={h} more={() => go("leaderboard")} edit={c.edit} />
          {next && (
            <section className="card focus">
              <h3>Suggested focus</h3>
              <p>{next.name}</p>
              <div className="small">
                {next.review
                  ? next.review + " to review"
                  : next.seen
                    ? percent(next.mastered, next.total) + "% mastered"
                    : "Not studied yet"}
              </div>
              <button
                className="btn secondary full"
                onClick={() =>
                  start({
                    mode: next.review ? "review" : "topic",
                    topic: next.id,
                  })
                }
              >
                Practise <ArrowRight />
              </button>
            </section>
          )}
          <section className="card">
            <h3>Recent practice</h3>
            <p className="small">Last 7 days</p>
            {h.recent ? (
              <b>
                {h.recentCorrect} correct in {h.recent} attempts
              </b>
            ) : (
              "No recent answers yet."
            )}
          </section>
        </div>
      </div>
      <p className="footer-note">
        These practice questions are based on your lectures. Exam questions may
        differ.
      </p>
    </>
  );
}
export function Practice({ home: h, start, resume }: Controls) {
  const [n, setN] = useState(10),
    { total } = totals(h);
  const sets = h.topics.filter((t) => t.collection);
  const collections = [...new Set(sets.map((t) => t.collection))];
  return (
    <>
      {collections.map((collection) => (
        <section
          className="card collection"
          key={collection}
          aria-label={collection ?? undefined}
        >
          <h3 lang="kk">{collection}</h3>
          <div className="set-list">
            {sets
              .filter((t) => t.collection === collection)
              .map((t) => {
                const doc = t.name.toLowerCase().endsWith(".docx");
                const Icon = doc ? FileText : Images;
                const saved = h.open.find(
                  (s) => s.mode === "topic" && s.title === t.name,
                );
                return (
                  <button
                    type="button"
                    className="set-item"
                    key={t.id}
                    onClick={() =>
                      saved
                        ? resume(saved.id)
                        : start({ mode: "topic", topic: t.id })
                    }
                  >
                    <Icon aria-hidden="true" size={20} />
                    <span>
                      <b>{t.name}</b>
                      <span className="small">
                        {t.total} questions · {t.mastered} mastered
                      </span>
                    </span>
                    <strong>
                      {saved ? "Resume" : "Start"} <ArrowRight size={15} />
                    </strong>
                  </button>
                );
              })}
          </div>
        </section>
      ))}
      <section className="card mixed">
        <div>
          <h3>Mixed practice</h3>
          <div className="small">
            {total} available across all topics. Unmastered questions come
            first.
          </div>
        </div>
        <div className="actions">
          <select
            aria-label="Session length"
            value={n}
            onChange={(e) => setN(Number(e.target.value))}
          >
            {[10, 20, 50, 0].map((v) => (
              <option value={v} key={v}>
                {v ? v + " questions" : "All questions"}
              </option>
            ))}
          </select>
          <button
            className="btn"
            disabled={!total}
            onClick={() => start({ mode: "mixed", length: n })}
          >
            Start <ArrowRight />
          </button>
        </div>
        {total < n && (
          <div className="small">
            This session will use all {total} available questions.
          </div>
        )}
      </section>
      {h.open.length > 0 && (
        <section className="card saved">
          <h3>Saved sessions</h3>
          {h.open.map((s) => (
            <button key={s.id} onClick={() => resume(s.id)}>
              <span>
                {s.title} · {s.pos} / {s.total}
              </span>{" "}
              Resume <ChevronRight size={16} />
            </button>
          ))}
        </section>
      )}
      <div className="practicegrid">
        {h.topics
          .filter((t) => !t.collection)
          .map((t: Topic) => (
            <section key={t.id} className="card">
              <span className="eyebrow">Lecture {t.lecture}</span>
              <h3>{t.name}</h3>
              <Track n={t.mastered} d={t.total} />
              <p className="small">
                {t.total} questions · {percent(t.mastered, t.total)}% mastered ·{" "}
                {t.total - t.mastered} remaining
              </p>
              <button
                className="btn secondary"
                onClick={() => start({ mode: "topic", topic: t.id })}
              >
                Practise topic <ArrowRight />
              </button>
            </section>
          ))}
      </div>
    </>
  );
}
export function Mistakes({
  home: h,
  start,
  go,
  items,
  loadMore,
  topic,
  setTopic,
}: {
  items: Mistake[];
  loadMore: () => void;
  topic: string;
  setTopic: (v: string) => void;
} & Controls) {
  const count = totals(h).review;
  const topics = h.topics.filter((t) => t.review);
  const available = topics.find((t) => t.id === topic)?.review ?? count;
  return (
    <div className="card quizwrap">
      <div className="sectionhead">
        <h3>{count} to review</h3>
        {!!count && (
          <button className="btn" onClick={() => start({ mode: "review" })}>
            Review all
          </button>
        )}
      </div>
      {!count ? (
        <>
          <p>
            Your review queue is empty. Missed questions will appear here
            automatically.
          </p>
          <button className="btn secondary" onClick={() => go("practice")}>
            Start practice <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <p className="notice">
            Get a missed question right twice in separate sessions. Finish the
            second answer in review mode. Another mistake restarts the count.
          </p>
          <div className="actions filter">
            <select
              aria-label="Filter by topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.review})
                </option>
              ))}
            </select>
            {topic && (
              <button
                className="btn secondary"
                onClick={() => start({ mode: "review", topic })}
              >
                Review topic
              </button>
            )}
          </div>
          {items
            .filter((q) => !topic || topic === q.topic)
            .map((q) => (
              <div key={q.id} className="mistakeitem">
                <div>
                  <span className="eyebrow">
                    {topics.find((t) => t.id === q.topic)?.name}
                  </span>
                  <p>{q.prompt}</p>
                  <span className="small">
                    {q.wrong} incorrect ·{" "}
                    {q.state === "learning"
                      ? "Learning · 1 of 2"
                      : "Needs review · 0 of 2"}
                  </span>
                </div>
                <button
                  className="btn secondary"
                  onClick={() => start({ mode: "review", question: q.id })}
                >
                  Retry
                </button>
              </div>
            ))}
          {available > items.length && (
            <button className="btn secondary full" onClick={loadMore}>
              Load more ({items.length} of {available})
            </button>
          )}
        </>
      )}
    </div>
  );
}
type QuizProps = {
  s: Session;
  jump: (position: number) => void;
  results: () => void;
  submit: (v: string) => void;
  next: () => void;
  exit: () => void;
  retry: () => void;
};
export function Quiz(props: QuizProps) {
  const { s } = props;
  // Feedback belongs to the same card. Only a different card resets the language.
  return (
    <QuizCard key={s.id + ":" + (s.finished ? "end" : s.pos)} {...props} />
  );
}
function QuizCard({ s, submit, next, exit, retry, jump, results }: QuizProps) {
  const [translated, setTranslated] = useState(false);
  const ref = useRef<HTMLHeadingElement>(null),
    step = s.finished ? 0 : s.pos;
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [s.id, step]);
  if (s.finished)
    return (
      <section className="card quizwrap summary">
        <div className="eyebrow">Session complete</div>
        <h2 ref={ref} tabIndex={-1}>
          {s.correct} / {s.total}
        </h2>
        <p>
          {percent(s.correct, s.total)}% accuracy · {s.total - s.correct}{" "}
          incorrect
        </p>
        <div className="stats">
          {[
            [s.mastered, "Newly mastered"],
            [s.added, "Mistakes added"],
            [s.xp, "XP earned"],
          ].map(([n, label]) => (
            <div key={label} className="stat">
              <strong>{n}</strong>
              <span className="small">{label}</span>
            </div>
          ))}
        </div>
        <div className="actions">
          <button className="btn" onClick={exit}>
            Back to dashboard
          </button>
          <button className="btn secondary" onClick={() => jump(1)}>
            Review answers
          </button>
          {s.total > s.correct && (
            <button className="btn secondary" onClick={retry}>
              <RotateCcw /> Retry incorrect answers
            </button>
          )}
        </div>
      </section>
    );
  const f = s.feedback;
  const upcoming = nextUnanswered(s);
  const answered = s.marks.filter((mark) => mark !== null).length;
  const complete = answered === s.total;
  const bilingual =
    !!s.promptKk?.trim() && s.options.every((o) => o.labelKk?.trim());
  const kk = bilingual && translated;
  const lang = kk ? "kk" : "en";
  const label = (o: (typeof s.options)[number]) => (kk ? o.labelKk : o.label);
  const correctOption = f && s.options.find((o) => o.id === f.right);
  return (
    <section className="card quizwrap question">
      <QuestionNav marks={s.marks} pos={s.pos} jump={jump} />
      <div className="sectionhead">
        <span className="eyebrow">{s.topic}</span>
        <div className="card-tools">
          <span className="small step">
            {s.pos} / {s.total}
          </span>
          {bilingual && (
            <button
              type="button"
              className="question-language"
              aria-label={
                kk
                  ? "Show question and answers in English"
                  : "Show question and answers in Kazakh"
              }
              title={kk ? "Show in English" : "Қазақша көрсету"}
              onClick={() => setTranslated(!translated)}
            >
              <Languages size={16} aria-hidden="true" />
              <span lang={kk ? "en" : "kk"}>{kk ? "EN" : "ҚАЗ"}</span>
            </button>
          )}
        </div>
      </div>
      <Track n={answered} d={s.total} />
      <h2 ref={ref} tabIndex={-1} lang={lang} aria-live="polite">
        {kk ? s.promptKk : s.prompt}
      </h2>
      {s.options.map((o, i) => {
        const hint = !f && s.hintPosition === i + 1,
          good = f?.right === o.id,
          bad = !good && f?.selected === o.id;
        return (
          <button
            className={
              "option " +
              (hint ? "hint" : good ? "correct" : bad ? "wrong" : "")
            }
            aria-description={hint ? "Correct answer" : undefined}
            key={o.id}
            disabled={s.reviewing || !!f}
            onClick={() => submit(o.id)}
          >
            <span className="letter">{"ABCDE"[i]}</span>
            <span lang={lang}>{label(o)}</span>
            {good ? (
              <CheckCircle2 aria-label="Correct answer" />
            ) : bad ? (
              <XCircle aria-label="Incorrect choice" />
            ) : null}
          </button>
        );
      })}
      <div aria-live="polite">
        {f && (
          <div className="feedback">
            <b className={f.correct ? "up" : "danger"}>
              {f.correct ? (
                "Correct"
              ) : (
                <>
                  Incorrect ·{" "}
                  <span lang={lang}>
                    {correctOption && label(correctOption)}
                  </span>
                </>
              )}
              {f.xp ? " · +" + f.xp + " XP" : ""}
            </b>
            <span
              className="explanation"
              lang={kk && f.explanationKk ? "kk" : "en"}
            >
              {kk && f.explanationKk ? f.explanationKk : f.explanation}
            </span>
            <p className="small">
              {f.source} ·{" "}
              {/\.(docx|jpg)$/i.test(f.source)
                ? "Question"
                : f.source.endsWith(".pdf")
                  ? "Page"
                  : "Slide"}{" "}
              {f.page}
            </p>
            <div className="small">
              {f.state === "learning"
                ? "Learning · Answer correctly in another review to master this."
                : f.state === "mastered"
                  ? "Mastered"
                  : "Saved for review"}
            </div>
          </div>
        )}
      </div>
      {s.reviewing ? (
        <div className="qfoot">
          <button className="linkbtn" onClick={results}>
            Back to results
          </button>
          {s.pos < s.total && (
            <button className="btn" onClick={() => jump(s.pos + 1)}>
              Next question <ArrowRight />
            </button>
          )}
        </div>
      ) : (
        <div className="qfoot">
          <button className="linkbtn" onClick={exit}>
            Exit session
          </button>
          <button
            className="btn"
            disabled={!f && upcoming === null}
            onClick={() => (f ? next() : upcoming !== null && jump(upcoming))}
          >
            {complete || upcoming === null
              ? "Finish session"
              : upcoming === s.pos + 1
                ? "Next question"
                : "Next unanswered"}{" "}
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  );
}
export function Shell({
  children,
  home,
  edit,
  adminAction,
}: {
  children: ReactNode;
  home: Home;
  edit: () => void;
  adminAction?: ReactNode;
}) {
  return (
    <main>
      <div className="mobilebrand">
        sophia.
        <button className="icon" onClick={edit} aria-label="Your profile">
          <Avatar name={home.name} />
        </button>
      </div>
      <header className="top">
        <div>
          <div className="eyebrow">
            {adminAction
              ? "Philosophy / Owner only"
              : "Philosophy / Final preparation"}
          </div>
          <h1>
            {adminAction
              ? "Admin dashboard"
              : location.pathname.includes("/quiz/")
                ? "Practice questions"
                : (
                    {
                      "/mistakes": "Review mistakes",
                      "/leaderboard": "Group leaderboard",
                      "/practice": "Practice questions",
                    } as Record<string, string>
                  )[location.pathname.replace(/\/$/, "")] || "Your dashboard"}
          </h1>
        </div>
        {adminAction ?? (
          <span className="pill">
            <UsersRound size={15} /> {home.group}
          </span>
        )}
      </header>
      {children}
    </main>
  );
}
