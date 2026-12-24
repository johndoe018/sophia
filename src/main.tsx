import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  LayoutDashboard,
  RotateCcw,
  Trophy,
  LoaderCircle,
  Settings2,
  RefreshCw,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./prototype.css";
import "./style.css";
import { api, call, googleEnabled } from "./client";
import { AdminDashboard } from "./Admin";
import "./dark.css";
import { restoreProfileTheme } from "./theme";
import {
  Avatar,
  Brand,
  Dashboard,
  Editor,
  ErrorBox,
  Login,
  Mistakes,
  Practice,
  Quiz,
  Rankings,
  Shell,
} from "./ui";
import {
  totals,
  type AdminData,
  type Home,
  type Mistake,
  type Session,
  type Setup,
} from "./model";

const nav = [
  ["Dashboard", LayoutDashboard],
  ["Practice", BookOpen],
  ["Mistakes", RotateCcw],
  ["Leaderboard", Trophy],
] as const;
const path = () => location.pathname.slice(1).replace(/\/$/, "") || "dashboard";
function change(p: string, replace = false) {
  history[replace ? "replaceState" : "pushState"](
    {},
    "",
    p === "dashboard" ? "/" : "/" + p,
  );
  window.scrollTo(0, 0);
}
function Loading() {
  return (
    <div className="entry">
      <div className="card access" role="status">
        <LoaderCircle className="spin" /> Opening Sophia…
      </div>
    </div>
  );
}
function App() {
  const [auth, setAuth] = useState<string | null>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!api) return;
    const params = new URLSearchParams(location.search);
    const failed = params.has("error") || location.hash.includes("error=");
    if (failed)
      setError("Sign-in was cancelled or the link expired. Please try again.");
    const {
      data: { subscription },
    } = api.auth.onAuthStateChange((event, session) => {
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_OUT" ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED"
      ) {
        setAuth(session?.user.id ?? null);
        if (event === "SIGNED_OUT") {
          change("dashboard", true);
          setBusy(false);
          setError(
            sessionStorage.getItem("sophia-expired")
              ? "Your session expired. Please sign in again."
              : "",
          );
          sessionStorage.removeItem("sophia-expired");
        }
        if (session) {
          setError("");
          if (location.pathname.startsWith("/auth")) {
            change(
              sessionStorage.getItem("sophia-open-admin")
                ? "admin"
                : "dashboard",
              true,
            );
            sessionStorage.removeItem("sophia-open-admin");
          }
        }
        if (
          !session &&
          event === "INITIAL_SESSION" &&
          location.pathname.startsWith("/auth")
        ) {
          setError(
            "We couldn’t restore sign-in. Continue again in this browser.",
          );
          change("dashboard", true);
        }
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  async function login() {
    if (!api) return;
    setBusy(true);
    setError("");
    try {
      if (!(await googleEnabled())) {
        setBusy(false);
        setError(
          "Google sign-in hasn’t been enabled yet. Please contact your study group organiser.",
        );
        return;
      }
      if (path() === "admin") sessionStorage.setItem("sophia-open-admin", "1");
      else sessionStorage.removeItem("sophia-open-admin");
      const { error } = await api.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + "/auth/callback" },
      });
      if (error) throw error;
    } catch {
      setBusy(false);
      setError("Could not start Google sign-in. Please try again.");
    }
  }
  if (!api)
    return (
      <div className="entry">
        <div className="card">Sophia is waiting for its Supabase settings.</div>
      </div>
    );
  if (auth === undefined) return <Loading />;
  if (!auth) return <Login login={login} error={error} busy={busy} />;
  return <Study key={auth} />;
}
function Study() {
  const [home, setHome] = useState<Home | null>(),
    [admin, setAdmin] = useState<AdminData | null>(null),
    [session, setSession] = useState<Session | null>(null),
    [page, setPage] = useState(path),
    [filter, setFilter] = useState(""),
    [mistakes, setMistakes] = useState<Mistake[]>([]),
    [editing, setEditing] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    pending = useRef<string | null>(null);
  const savedTheme = home?.theme;
  useLayoutEffect(() => {
    if (savedTheme) restoreProfileTheme(savedTheme);
  }, [savedTheme]);
  const show = useCallback(async (dest: string, push = false) => {
    const h = await call<Home | null>("home");
    if (!h) {
      setAdmin(null);
      setHome(null);
      return;
    }
    if (dest === "admin" && !h.isOwner) {
      dest = "dashboard";
      change(dest, true);
      push = false;
    }
    const metrics = dest === "admin" ? await call<AdminData>("admin") : null;
    const quiz = dest.startsWith("quiz/");
    const next = quiz
      ? await call<Session>("read", { session: dest.slice(5) })
      : null;
    const items = dest === "mistakes" ? await call<Mistake[]>("mistakes") : [];
    if (push) change(dest);
    setHome(h);
    setAdmin(metrics);
    setPage(dest);
    setSession(next);
    setFilter("");
    setMistakes(items);
    setEditing(false);
  }, []);
  const run = useCallback(
    async (job: () => Promise<void>) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      setError("");
      try {
        await job();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Please try again.");
        window.scrollTo(0, 0);
      } finally {
        lock.current = false;
        setBusy(false);
        const dest = pending.current;
        pending.current = null;
        if (dest) void run(() => show(dest));
      }
    },
    [show],
  );
  useEffect(() => {
    const sync = () => {
      if (lock.current) pending.current = path();
      else void run(() => show(path()));
    };
    const visible = () => {
      if (
        document.visibilityState === "visible" &&
        !document.querySelector("dialog[open]") &&
        !lock.current
      )
        sync();
    };
    sync();
    window.addEventListener("popstate", sync);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("popstate", sync);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [run, show]);
  const go = (p: string) => run(() => show(p, true));
  const logout = async () => {
    const r = await api!.auth.signOut({ scope: "local" });
    if (r.error) throw new Error("Could not sign out. Check your connection.");
  };
  const editor = (
    <Editor
      profile={home ?? undefined}
      openAdmin={
        home?.isOwner && page !== "admin" ? () => go("admin") : undefined
      }
      error={error}
      busy={busy}
      save={(data) =>
        run(async () => {
          await call(home ? "edit" : "join", data);
          await show(home ? page : "dashboard", !home);
        })
      }
      logout={() => run(logout)}
      remove={() =>
        run(async () => {
          await call("delete", { confirm: true });
          await logout();
        })
      }
      close={
        home
          ? () => {
              setEditing(false);
              setError("");
            }
          : undefined
      }
    />
  );
  if (home === undefined)
    return error ? (
      <div className="entry">
        <div className="card">
          <ErrorBox error={error} />
          <div className="actions">
            <button className="btn" onClick={() => run(() => show(path()))}>
              Retry
            </button>
            <button className="btn secondary" onClick={() => go("dashboard")}>
              Dashboard
            </button>
            <button className="linkbtn" onClick={() => run(logout)}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    ) : (
      <Loading />
    );
  if (!home) return editor;
  const edit = () => {
    setError("");
    setEditing(true);
  };
  const start = (setup: Setup) =>
    run(async () => {
      const s = await call<Session>("start", {
        ...setup,
        session: crypto.randomUUID(),
      });
      const dest = "quiz/" + s.id;
      change(dest);
      setPage(dest);
      setSession(s);
    });
  const resume = (id: string) => go("quiz/" + id);
  function jump(position: number) {
    if (!session || (!session.finished && session.pos === position)) return;
    return run(async () => {
      const result = await call<Session>("jump", {
        session: session.id,
        question: session.finished ? undefined : session.question,
        position,
      });
      setSession(result);
    });
  }
  const controls = { home, start, go, resume, edit };
  const menu = (mobile: boolean) => (
    <nav aria-label="Main" className={mobile ? "bottomnav" : "nav"}>
      {nav.map(([n, Icon]) => {
        const active =
          page === n.toLowerCase() ||
          (page.startsWith("quiz/") &&
            n ===
              (session &&
              !session.finished &&
              ["review", "retry"].includes(session.mode)
                ? "Mistakes"
                : "Practice"));
        return (
          <button
            key={n}
            onClick={() => go(n.toLowerCase())}
            aria-current={active ? "page" : undefined}
            className={active ? "active" : ""}
          >
            <Icon />
            <span>{mobile && n === "Leaderboard" ? "Rankings" : n}</span>
            {!mobile && n === "Mistakes" && (
              <span className="count">{totals(home).review}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
  return (
    <>
      {editing && editor}
      {busy && (
        <div role="status" aria-label="Saving or loading" className="waiting">
          <LoaderCircle size={18} className="spin" />
        </div>
      )}
      <div aria-busy={busy} className={busy ? "busy" : ""}>
        <aside>
          <Brand />
          {menu(false)}
          <button className="sidefoot" aria-label="Your profile" onClick={edit}>
            <Avatar name={home.name} />
            <span>
              <b>{home.name}</b>
              <span className="small">{home.group}</span>
            </span>
            <Settings2 size={16} />
          </button>
        </aside>
        <Shell
          home={home}
          edit={edit}
          adminAction={
            page === "admin" && home.isOwner && admin ? (
              <button
                className="btn light refresh-admin"
                disabled={busy}
                onClick={() => run(() => show("admin"))}
                aria-label="Refresh dashboard"
              >
                <RefreshCw aria-hidden="true" className={busy ? "spin" : ""} />
                <span>Refresh</span>
              </button>
            ) : undefined
          }
        >
          {!editing && error && (
            <div className="error" role="alert">
              {error}{" "}
              <button
                className="linkbtn"
                onClick={() => run(() => show(path()))}
              >
                Refresh saved state
              </button>
            </div>
          )}
          {session ? (
            <Quiz
              s={session}
              jump={jump}
              results={() =>
                run(async () => {
                  setSession(
                    await call<Session>("read", { session: session.id }),
                  );
                })
              }
              exit={() => go("dashboard")}
              retry={() => start({ mode: "retry", previous: session.id })}
              submit={(option) =>
                run(async () => {
                  if (session.finished || session.reviewing || session.feedback)
                    return;
                  const result = await call<Session>("answer", {
                    session: session.id,
                    question: session.question,
                    option,
                  });
                  setSession(result);
                })
              }
              next={() =>
                run(async () => {
                  if (session.finished) return;
                  const result = await call<Session>("next", {
                    session: session.id,
                    question: session.question,
                  });
                  setSession(result);
                  if (result.finished) setHome(await call<Home>("home"));
                })
              }
            />
          ) : page === "admin" && home.isOwner && admin ? (
            <AdminDashboard
              data={admin}
              group={home.group}
              topics={home.topics}
            />
          ) : page === "practice" ? (
            <Practice {...controls} />
          ) : page === "mistakes" ? (
            <Mistakes
              {...controls}
              items={mistakes}
              topic={filter}
              setTopic={(topic: string) =>
                run(async () => {
                  const items = await call<Mistake[]>("mistakes", { topic });
                  setFilter(topic);
                  setMistakes(items);
                })
              }
              loadMore={() =>
                run(async () =>
                  setMistakes([
                    ...mistakes,
                    ...(await call<Mistake[]>("mistakes", {
                      offset: mistakes.length,
                      topic: filter,
                    })),
                  ]),
                )
              }
            />
          ) : page === "leaderboard" ? (
            <Rankings home={home} all edit={edit} />
          ) : (
            <Dashboard {...controls} />
          )}
        </Shell>
        {menu(true)}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
