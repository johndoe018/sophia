import { useEffect, useState } from "react";
import {
  Activity,
  UsersRound,
  BookOpen,
  ContactRound,
  ChevronDown,
  Search,
} from "lucide-react";
import { call } from "./client";
import { type AdminData, type Topic, percent } from "./model";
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

type Member = {
  nickname: string;
  accountName: string | null;
  place: number | null;
};

function MemberTable({ snapshot }: { snapshot: string }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [result, setResult] = useState<{
    snapshot: string;
    rows?: Member[];
    error?: string;
  }>();
  useEffect(() => {
    let current = true;
    call<Member[]>("admin_members").then(
      (rows) => {
        if (current) setResult({ snapshot, rows });
      },
      (e) => {
        if (current)
          setResult({
            snapshot,
            error: e instanceof Error ? e.message : "Unable to load members.",
          });
      },
    );
    return () => {
      current = false;
    };
  }, [snapshot]);

  if (result?.snapshot !== snapshot)
    return <p role="status">Loading members…</p>;
  if (!result.rows)
    return (
      <p role="alert" className="error">
        {result.error} Close and reopen the list to retry.
      </p>
    );
  const term = query.trim().toLowerCase();
  const rows = result.rows.filter(
    ({ nickname, accountName, place }) =>
      (filter === "all" ||
        (filter === "hidden" ? place === null : place !== null)) &&
      (nickname.toLowerCase().includes(term) ||
        accountName?.toLowerCase().includes(term)),
  );
  return (
    <>
      <div className="member-tools">
        <div>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            autoComplete="off"
            spellCheck={false}
            aria-label="Search by nickname or Google name"
            placeholder="Nickname or name"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          value={filter}
          aria-label="Leaderboard visibility"
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All members</option>
          <option value="ranked">Ranked</option>
          <option value="hidden">Hidden</option>
        </select>
        <span role="status" className="small">
          {rows.length} of {result.rows.length}
        </span>
      </div>
      {rows.length ? (
        <div
          className="member-list"
          tabIndex={0}
          role="region"
          aria-label="Member list"
        >
          <table aria-label="Group members">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Nickname</th>
                <th scope="col">Google name</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.place ?? "hidden-" + index}>
                  <td>
                    {row.place === null ? (
                      <span className="small">Hidden</span>
                    ) : (
                      "#" + row.place
                    )}
                  </td>
                  <th scope="row">
                    <bdi>{row.nickname}</bdi>
                  </th>
                  <td>
                    {row.accountName ? (
                      <bdi>{row.accountName}</bdi>
                    ) : (
                      <span className="small">Unavailable</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-topics">No members match your search or filter.</p>
      )}
    </>
  );
}

function MemberDirectory({ snapshot }: { snapshot: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card directory">
      <div className="directory-heading">
        <div>
          <h3>
            <ContactRound aria-hidden="true" />
            Group members
          </h3>
          <p className="small">
            Only you can match nicknames to Google names, including members
            hidden from the leaderboard.
          </p>
        </div>
        <button
          className="btn secondary"
          aria-expanded={open}
          aria-controls="directory-body"
          onClick={() => setOpen(!open)}
        >
          {open ? "Hide members" : "Show members"}{" "}
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      <div id="directory-body" hidden={!open}>
        {open && <MemberTable snapshot={snapshot} />}
      </div>
    </section>
  );
}

export function AdminDashboard({
  data: d,
  topics,
  group,
}: {
  data: AdminData;
  topics: Topic[];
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
      <MemberDirectory snapshot={d.asOf} />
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
          that topic. The highest error rates come first.
        </p>
        {d.topics.length ? (
          d.topics.map((t) => (
            <div key={t.lecture} className="difficulty">
              <div>
                <span className="eyebrow">
                  {topics.find((item) => item.lecture === t.lecture)
                    ?.collection ?? "Lecture " + t.lecture}
                </span>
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
