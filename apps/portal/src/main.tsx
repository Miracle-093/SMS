import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { AlertMessage, LoadFailed, type PortalIssue } from "./ui.js";
import { api } from "./api.js";
import { demoMode, demoPassword, demoUsername, loadableViews, primaryViews, type LoadableView, type PortalHome, type Session } from "./types.js";
import { isPortalAccessError, readableError, readJson, title } from "./helpers.js";
import { AcademicsView, FeedView, FinanceView, HomeView, MoreView, TimetableView } from "./views/PortalViews.js";
import "./styles.css";

function PortalApp() {
  const [session, setSession] = useState<Session | null>(() => readJson("aethina.portal.session", null));
  const [username, setUsername] = useState(demoMode ? demoUsername : "");
  const [password, setPassword] = useState(demoMode ? demoPassword : "");
  const [active, setActive] = useState("home");
  const [home, setHome] = useState<PortalHome | null>(null);
  const [academics, setAcademics] = useState<any>(null);
  const [finance, setFinance] = useState<any>(null);
  const [timetable, setTimetable] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [error, setError] = useState<PortalIssue | null>(null);
  const [viewErrors, setViewErrors] = useState<Partial<Record<LoadableView, PortalIssue | null>>>({});
  const [loading, setLoading] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    void refresh(session.accessToken, active);
  }, [session, active]);

  const unread = useMemo(() => notifications.filter((item) => !item.readAt).length, [notifications]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const nextSession = await api<Session>("/auth/portal-login", null, { method: "POST", body: { username, password } });
      localStorage.setItem("aethina.portal.session", JSON.stringify(nextSession));
      setSession(nextSession);
      setActive("home");
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }

  async function refresh(token: string, view: string) {
    setLoading(true);
    setError(null);
    try {
      const loadableView = loadableViews.includes(view as LoadableView) ? view as LoadableView : null;
      if (loadableView) setViewErrors((current) => ({ ...current, [loadableView]: null }));
      if (view === "home") {
        setHome(await api<PortalHome>("/portal/home", token));
        setNotifications(await api<any[]>("/portal/notifications", token));
      }
      if (view === "academics") setAcademics(await api("/portal/academics", token));
      if (view === "finance") setFinance(await api("/portal/finance", token));
      if (view === "timetable") setTimetable(await api<any[]>("/portal/timetable", token));
      if (view === "announcements") setAnnouncements(await api<any[]>("/portal/announcements", token));
      if (view === "notifications") setNotifications(await api<any[]>("/portal/notifications", token));
    } catch (err) {
      const issue = readableError(err);
      if (isPortalAccessError(err)) {
        expireSession(issue);
        return;
      }
      setError(issue);
      const loadableView = loadableViews.includes(view as LoadableView) ? view as LoadableView : null;
      if (loadableView) setViewErrors((current) => ({ ...current, [loadableView]: issue }));
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("aethina.portal.session");
    setSession(null);
    setHome(null);
    setViewErrors({});
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
  }

  function expireSession(issue: PortalIssue) {
    localStorage.removeItem("aethina.portal.session");
    setSession(null);
    setHome(null);
    setViewErrors({});
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setError(issue);
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (!session) return;
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError({ message: "The new password and confirmation do not match." });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api("/portal/change-password", session.accessToken, { method: "POST", body: { currentPassword: passwordForm.currentPassword, newPassword: passwordForm.newPassword } });
      const nextSession = { ...session, user: { ...session.user, mustChangePassword: false } };
      localStorage.setItem("aethina.portal.session", JSON.stringify(nextSession));
      setSession(nextSession);
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      void refresh(nextSession.accessToken, "home");
    } catch (err) {
      const issue = readableError(err);
      if (isPortalAccessError(err)) expireSession(issue);
      else setError(issue);
    } finally {
      setLoading(false);
    }
  }

  async function markNotificationRead(id: string) {
    if (!session) return;
    setNotifications((current) => current.map((item) => item.id === id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item));
    setHome((current) => current ? {
      ...current,
      notifications: current.notifications.map((item) => item.id === id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item)
    } : current);
    try {
      await api(`/portal/notifications/${id}/read`, session.accessToken, { method: "POST" });
    } catch (err) {
      const issue = readableError(err);
      if (isPortalAccessError(err)) expireSession(issue);
      else {
        setViewErrors((current) => ({ ...current, notifications: issue }));
        void refresh(session.accessToken, "notifications");
      }
    }
  }

  if (!session) {
    return (
      <main className="login-shell">
        <form className="login-panel" onSubmit={login}>
          <p className="eyebrow">Satelite Secondary</p>
          <h1>Student Portal</h1>
          <p className="slogan">Student Portal workspace for families and learners.</p>
          {demoMode && <div className="demo-strip">Demo mode: credentials are filled in for local testing.</div>}
          <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
          <AlertMessage issue={error} title="Sign-in issue" />
          <button type="submit" disabled={loading} aria-busy={loading}>{loading ? "Signing in..." : "Sign in"}</button>
        </form>
      </main>
    );
  }

  const studentIdentity = home?.student;
  const studentDisplayName = studentIdentity ? `${studentIdentity.firstName} ${studentIdentity.lastName}` : session.user.displayName;
  const workspaceIdentity = "Student Portal";

  if (session.user.mustChangePassword) {
    return (
      <main className="login-shell">
        <form className="login-panel reset-panel" onSubmit={changePassword}>
          <p className="eyebrow">Secure first sign-in</p>
          <h1>Set Your Password</h1>
          <p className="slogan">Choose a private password before opening the student portal.</p>
          <label>Current password<input type="password" value={passwordForm.currentPassword} onChange={(event) => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} autoComplete="current-password" required /></label>
          <label>New password<input type="password" value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} autoComplete="new-password" required /></label>
          <label>Confirm new password<input type="password" value={passwordForm.confirmPassword} onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })} autoComplete="new-password" required /></label>
          <p className="password-rule">Use at least 10 characters with uppercase, lowercase, and a number.</p>
          <AlertMessage issue={error} title="Password update issue" />
          <div className="reset-actions">
            <button type="submit" disabled={loading} aria-busy={loading}>{loading ? "Updating..." : "Update password"}</button>
            <button type="button" className="ghost" onClick={logout}>Sign out</button>
          </div>
        </form>
      </main>
    );
  }

  const activeLoadableView = loadableViews.includes(active as LoadableView) ? active as LoadableView : null;
  const activeError = activeLoadableView ? viewErrors[activeLoadableView] : null;
  const activeHasData =
    active === "home" ? Boolean(home) :
    active === "academics" ? Boolean(academics) :
    active === "finance" ? Boolean(finance) :
    active === "timetable" ? Boolean(timetable.length || home?.timetable?.length) :
    active === "announcements" ? Boolean(announcements.length || home?.announcements?.length) :
    active === "notifications" ? Boolean(notifications.length || home?.notifications?.length) :
    true;

  return (
    <main className="portal">
      <header className="mobile-top clean-mobile-top">
        <div>
          <strong>Satelite Secondary</strong>
          <span>{studentDisplayName} - {workspaceIdentity}</span>
        </div>
        <button className="text-button" type="button" onClick={logout}>Logout</button>
      </header>
      <aside>
        <div className="school-mark" aria-hidden="true">SS</div>
        <h1>Satelite</h1>
        <p>Secondary School</p>
        <div className="identity-card">
          <span>{workspaceIdentity}</span>
          <strong>{studentDisplayName}</strong>
          {studentIdentity && <small>{studentIdentity.admissionNo}</small>}
        </div>
        <nav aria-label="Student portal navigation">
        {["home", "academics", "finance", "timetable", "announcements", "notifications"].map((view) => (
          <button key={view} type="button" className={active === view ? "active" : ""} aria-current={active === view ? "page" : undefined} onClick={() => setActive(view)}>
            {view === "notifications" && unread ? `Notifications (${unread})` : title(view)}
          </button>
        ))}
        </nav>
        <button type="button" onClick={logout}>Sign out</button>
      </aside>
      <section className="content" aria-busy={loading}>
        <header className="workspace-bar">
          <div>
            <p className="eyebrow">{workspaceIdentity}</p>
            <h2>{studentDisplayName}</h2>
          </div>
          <span>Satelite Secondary School</span>
        </header>
        {loading && activeHasData && <div className="loading-ribbon" role="status">Refreshing latest portal information...</div>}
        {activeError && activeHasData && <AlertMessage issue={activeError} title={`${title(active)} issue`} />}
        {active === "home" && (viewErrors.home && !loading && !home ? <LoadFailed title="Dashboard unavailable" issue={viewErrors.home} onRetry={() => void refresh(session.accessToken, "home")} /> : <HomeView home={home} />)}
        {active === "academics" && (viewErrors.academics && !loading && !academics ? <LoadFailed title="Academics unavailable" issue={viewErrors.academics} onRetry={() => void refresh(session.accessToken, "academics")} /> : <AcademicsView data={academics} student={studentIdentity} />)}
        {active === "finance" && (viewErrors.finance && !loading && !finance ? <LoadFailed title="Finance unavailable" issue={viewErrors.finance} onRetry={() => void refresh(session.accessToken, "finance")} /> : <FinanceView data={finance} student={studentIdentity} />)}
        {active === "timetable" && (viewErrors.timetable && !loading ? <LoadFailed title="Timetable unavailable" issue={viewErrors.timetable} onRetry={() => void refresh(session.accessToken, "timetable")} /> : <TimetableView rows={timetable.length ? timetable : home?.timetable ?? []} />)}
        {active === "announcements" && (viewErrors.announcements && !loading ? <LoadFailed title="Announcements unavailable" issue={viewErrors.announcements} onRetry={() => void refresh(session.accessToken, "announcements")} /> : <FeedView title="Announcements" rows={announcements.length ? announcements : home?.announcements ?? []} kind="announcements" />)}
        {active === "notifications" && (viewErrors.notifications && !loading ? <LoadFailed title="Notifications unavailable" issue={viewErrors.notifications} onRetry={() => void refresh(session.accessToken, "notifications")} /> : <FeedView title="Notifications" rows={notifications.length ? notifications : home?.notifications ?? []} kind="notifications" onMarkRead={(id) => void markNotificationRead(id)} />)}
        {active === "more" && <MoreView setActive={setActive} logout={logout} unread={unread} />}
      </section>
      <nav className="bottom-nav" aria-label="Primary portal navigation">
        {primaryViews.map((view) => (
          <button key={view} type="button" className={active === view ? "active" : ""} aria-current={active === view ? "page" : undefined} onClick={() => setActive(view)}>
            {view === "more" && unread ? `More (${unread})` : title(view)}
          </button>
        ))}
      </nav>
    </main>
  );
}

type RootElement = HTMLElement & { __aethinaRoot?: ReturnType<typeof createRoot> };
const rootElement = document.getElementById("root")! as RootElement;
const root = rootElement.__aethinaRoot ?? createRoot(rootElement);
rootElement.__aethinaRoot = root;

root.render(
  <React.StrictMode>
    <PortalApp />
  </React.StrictMode>
);

