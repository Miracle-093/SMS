import React, { useState } from "react";
import { demoMode, type ActiveView, type AppSection, type Persona, type RoleWorkspace, type StudentQuickFilter, type WorkspaceScopeSummary } from "../types.js";
import { roleWorkspaceFor } from "../helpers.js";
import { userMessage } from "../ui.js";

export function LoginScreen({ onLogin }: { onLogin: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState(demoMode ? "admin@aethina.test" : "");
  const [password, setPassword] = useState(demoMode ? "AdminPass123" : "");
  const [error, setError] = useState("");
  return (
    <main className="login-screen">
      <form className="login-panel" onSubmit={async (event) => { event.preventDefault(); setError(""); try { await onLogin(email, password); } catch { setError("Check your email and password."); } }}>
        <p className="eyebrow">Satelite Secondary</p>
        <h1>Sign in</h1>
        <p className="login-copy">Admin, bursar, teacher, attendance kiosk, finance, academics, inventory, payroll, approvals, and offline sync.</p>
        {demoMode && <div className="demo-strip">Demo admin: admin@aethina.test / AdminPass123</div>}
        <label>Email<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button type="submit">Login</button>
      </form>
    </main>
  );
}

export function RoleHomeCard({
  persona,
  sections,
  scope,
  setActiveView,
  applyStudentFilter
}: {
  persona: Persona;
  sections: AppSection[];
  scope: WorkspaceScopeSummary | null;
  setActiveView: (view: ActiveView) => void;
  applyStudentFilter: (filter: StudentQuickFilter) => void;
}) {
  const workspace = roleWorkspaceFor(persona, sections);
  return (
    <section className="role-home role-workspace">
      <div className="role-intro">
        <div>
          <p className="eyebrow">{persona.kicker}</p>
          <h3>{persona.title}</h3>
          <p>{persona.summary}</p>
        </div>
        <div className="role-actions">
          {workspace.actions.map((action) => <button key={action.view} type="button" className="ghost" onClick={() => setActiveView(action.view)}>{action.label}</button>)}
        </div>
      </div>

      {scope && <WorkspaceScopePanel summary={scope} onStudentFilter={applyStudentFilter} />}

      <div className="role-workspace-compact">
        <section className="role-focus-panel role-primary-panel">
          <h4>Primary Workspace</h4>
          <div className="role-focus-list">
            {workspace.focus.map((item) => (
              <button key={item.view} type="button" className="role-focus-card" onClick={() => setActiveView(item.view)}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </button>
            ))}
          </div>
        </section>
        <details className="role-focus-panel role-note-panel">
          <summary>Daily Routine</summary>
          <ul className="role-check-list">{workspace.routines.map((item) => <li key={item}>{item}</li>)}</ul>
        </details>
        <details className="role-focus-panel role-note-panel">
          <summary>Watch Points</summary>
          <ul className="role-check-list attention">{workspace.alerts.map((item) => <li key={item}>{item}</li>)}</ul>
        </details>
      </div>
    </section>
  );
}

export function WorkspaceScopePanel({ summary, onStudentFilter }: { summary: WorkspaceScopeSummary; onStudentFilter?: (filter: StudentQuickFilter) => void }) {
  return (
    <section className="workspace-scope-panel" aria-label="Workspace ownership">
      <div>
        <p className="eyebrow">Workspace ownership</p>
        <h4>{summary.title}</h4>
        <p>{summary.description}</p>
      </div>
      <div className="workspace-scope-chips">
        {summary.chips.map((chip) => <span key={chip} className="scope-chip">{chip}</span>)}
      </div>
      {onStudentFilter && summary.studentFilters.length > 0 && (
        <div className="scope-filter-row">
          {summary.studentFilters.slice(0, 6).map((filter) => (
            <button key={`${filter.classId}-${filter.streamId ?? "all"}`} type="button" className="ghost" onClick={() => onStudentFilter(filter)}>
              {filter.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
