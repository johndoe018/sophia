import { Activity, UsersRound, BookOpen } from "lucide-react";
import { type AdminData, percent } from "./model";
import { Track } from "./ui";
import "./admin.css";

const number = new Intl.NumberFormat("en").format;
const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Almaty",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function AdminDashboard({
  data: d,
  group,
}: {
  data: AdminData;
  group: string;
}) {
  return (
    <div className="admin">
      <section className="hero">
        <div>
          <div className="eyebrow">{group}</div>
          <h2>
            <strong>{number(d.members)}</strong>{" "}
            {d.members === 1 ? "member" : "members"}
          </h2>
        </div>
        <div className="visibility">
          <div className="split">
            <span>
              <b>{number(d.listed)}</b> On leaderboard
            </span>
            <span>
              <b>{number(d.members - d.listed)}</b> Hidden
            </span>
          </div>
          <Track n={d.listed} d={d.members} />
        </div>
      </section>
      <div className="admin-grid">
        <section className="card">
          <h3>
            <UsersRound aria-hidden="true" /> Accounts and invitations
          </h3>
          <dl>
            <div>
              <dt>Registered on Sophia</dt>
              <dd>{number(d.registered)}</dd>
            </div>
            <div>
              <dt>Joined this group</dt>
              <dd>{number(d.members)}</dd>
            </div>
            <div>
              <dt>Invite places left</dt>
              <dd>{number(d.remaining)}</dd>
            </div>
          </dl>
          <p className="small">
            Registered accounts include everyone who signed in, even if they
            haven’t joined a group.
          </p>
        </section>
        <section className="card">
          <h3>
            <Activity aria-hidden="true" /> Group activity
          </h3>
          <dl>
            <div>
              <dt>Active today</dt>
              <dd>{number(d.activeToday)}</dd>
            </div>
            <div>
              <dt>Questions answered</dt>
              <dd>{number(d.attempts)}</dd>
            </div>
            <div>
              <dt>Group accuracy</dt>
              <dd>{d.attempts ? percent(d.correct, d.attempts) + "%" : "—"}</dd>
            </div>
          </dl>
          <p className="small">
            Active members answered at least once since midnight in Almaty.
            Totals include all practice and review attempts.
          </p>
        </section>
      </div>
      <section className="card">
        <h3>
          <BookOpen aria-hidden="true" /> Hardest topics
        </h3>
        <p className="small">
          Topics appear once {d.minStudents} members have answered questions in
          that lecture. The highest error rates come first.
        </p>
        {d.topics.length ? (
          d.topics.map((t) => (
            <div key={t.lecture} className="difficulty">
              <div>
                <span className="eyebrow">Lecture {t.lecture}</span>
                <b>{t.name}</b>
              </div>
              <Track n={t.mistakes} d={t.attempts} />
              <div>
                <b>{percent(t.mistakes, t.attempts)}% incorrect</b>
                <span className="small">
                  {number(t.mistakes)} of {number(t.attempts)}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="empty-topics">
            No lecture has enough responses yet.
          </div>
        )}
      </section>
      <div className="small" role="status">
        Updated{" "}
        <time dateTime={d.asOf}>{localTime.format(new Date(d.asOf))}</time> ·
        Almaty time
      </div>
    </div>
  );
}
