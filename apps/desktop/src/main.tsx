import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { PermissionKey, SyncEntityType } from "@aethina/shared-types";
import {
  addPendingChange,
  clearSyncedLocalRecords,
  getLastSync,
  initializeOfflineStore,
  readLocalStudents,
  readPendingChanges,
  setLastSync as persistLastSync,
  upsertLocalStudent,
  writePendingChanges,
  type PendingChange
} from "./offline-store.js";
import { apiBaseUrl } from "./config.js";
import { TeacherAttendanceKiosk } from "./teacher-attendance-kiosk.js";
import { AppNotice, PermissionDeniedState, UserIdentity, errorForResponse, toUserFacingError, userMessage, type UserFacingError } from "./ui.js";
import {
  appSections,
  deviceId,
  emptyForm,
  type ActiveView,
  type AppSection,
  type RegistrationForm,
  type SchoolConfig,
  type Session,
  type Student
} from "./types.js";
import {
  fromStudent,
  isFinanceOnly,
  personaFor,
  readJson,
  roleWorkspaceFor,
  sectionsForUser,
  stripEmpty,
  toRegistration,
  viewTitle,
  workspaceIdentityFor,
  workspaceScopeFor
} from "./helpers.js";
import { LoginScreen, RoleHomeCard, WorkspaceScopePanel } from "./components/AuthAndScope.js";
import { DataTable } from "./components/DataTable.js";
import { RosterImportPreview, StudentForm, StudentProfile } from "./views/StudentsPanels.js";
import { SchoolConfigView } from "./views/SchoolConfigView.js";
import { ApprovalsView, AttendanceView, AuditView, InventoryAdminView, NotificationsAdminView, PayrollAdminView, RiskAlertsView, SyncReviewView } from "./views/OperationsViews.js";
import { DashboardView } from "./views/DashboardView.js";
import { BudgetsView, FinanceView } from "./views/FinanceView.js";
import { UsersRolesView } from "./views/UsersRolesView.js";
import { AcademicsAdminView, TimetableAdminView } from "./views/AcademicsView.js";
import "./styles.css";

function App() {
  const [session, setSession] = useState<Session | null>(() => readJson<Session | null>("aethina.session", null));
  const [activeView, setActiveView] = useState<ActiveView>("dashboard");
  const [config, setConfig] = useState<SchoolConfig | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [localStudents, setLocalStudents] = useState<Student[]>([]);
  const [selected, setSelected] = useState<Student | null>(null);
  const [form, setForm] = useState<RegistrationForm>(emptyForm);
  const [filters, setFilters] = useState({ search: "", classId: "", streamId: "", status: "", academicYearId: "" });
  const [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState("Ready");
  const [errorNotice, setErrorNotice] = useState<UserFacingError | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSync, setLastSync] = useState("Never");
  const visibleSections = useMemo(() => session ? sectionsForUser(session.user.permissions) : [], [session]);
  const persona = session ? personaFor(session.user.roles, session.user.permissions) : null;
  const permissionSet = useMemo(() => new Set(session?.user.permissions ?? []), [session]);
  const canManageStudents = permissionSet.has(PermissionKey.AdmissionsManage);
  const financeOnly = Boolean(session && isFinanceOnly(session.user.roles, session.user.permissions));
  const activeSection = appSections.find((section) => section.id === activeView);
  const activeViewPermitted = !session || visibleSections.some((section) => section.id === activeView);
  const schoolName = config?.school.name ?? "Satelite Secondary School";
  const roleWorkspaceName = session ? workspaceIdentityFor(session.user.roles, session.user.permissions) : "Staff Workspace";
  const workspaceScope = useMemo(() => session && config ? workspaceScopeFor(session.user, config) : null, [session, config]);

  function showMessage(nextMessage: string) {
    setErrorNotice(null);
    setMessage(nextMessage);
  }

  function showError(error: unknown, fallback?: string) {
    setMessage("");
    setErrorNotice(toUserFacingError(error, fallback));
  }

  function selectView(view: ActiveView) {
    if (visibleSections.some((section) => section.id === view)) {
      setErrorNotice(null);
      setActiveView(view);
      return;
    }
    setErrorNotice({ message: "You do not have permission to access this section." });
    const dashboard = visibleSections.find((section) => section.id === "dashboard");
    setActiveView((dashboard ?? visibleSections[0])?.id ?? "dashboard");
  }

  useEffect(() => {
    void refreshOfflineState();
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (session) {
      void refreshAll();
    }
  }, [session]);

  useEffect(() => {
    if (!session || visibleSections.length === 0) return;
    if (!visibleSections.some((section) => section.id === activeView)) {
      const dashboard = visibleSections.find((section) => section.id === "dashboard");
      setErrorNotice({ message: "You do not have permission to access this section." });
      setActiveView((dashboard ?? visibleSections[0]).id);
    }
  }, [session, visibleSections, activeView]);

  const visibleStudents = useMemo(() => {
    const combined = [...localStudents, ...students];
    return combined.filter((student) => {
      const haystack = `${student.admissionNo} ${student.firstName} ${student.middleName ?? ""} ${student.lastName}`.toLowerCase();
      return (!filters.search || haystack.includes(filters.search.toLowerCase()))
        && (!filters.classId || student.currentClassId === filters.classId)
        && (!filters.streamId || student.currentStreamId === filters.streamId)
        && (!filters.status || student.status === filters.status)
        && (!filters.academicYearId || student.currentAcademicYearId === filters.academicYearId);
    });
  }, [students, localStudents, filters]);

  async function login(email: string, password: string) {
    const response = await fetch(`${apiBaseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, deviceId })
    });
    if (!response.ok) {
      throw new Error("Login failed");
    }
    const nextSession = await response.json();
    localStorage.setItem("aethina.session", JSON.stringify(nextSession));
    setSession(nextSession);
  }

  function logout() {
    localStorage.removeItem("aethina.session");
    setSession(null);
    setStudents([]);
    setConfig(null);
  }

  async function refreshAll() {
    if (!session) return;
    try {
      const [configResponse, studentResponse] = await Promise.all([
        api("/school-config"),
        api(`/students?${new URLSearchParams(stripEmpty(filters)).toString()}`)
      ]);
      setConfig(configResponse);
      setStudents(studentResponse);
      setOnline(true);
      showMessage("Data refreshed");
      await refreshOfflineState();
    } catch (error) {
      setOnline(false);
      showMessage(`Offline mode: ${userMessage(error, "API unavailable")}`);
      await refreshOfflineState();
    }
  }

  async function refreshOfflineState() {
    await initializeOfflineStore();
    const [pending, offlineStudents, storedLastSync] = await Promise.all([
      readPendingChanges(),
      readLocalStudents(),
      getLastSync()
    ]);
    setPendingCount(pending.length);
    setLocalStudents(offlineStudents as Student[]);
    setLastSync(storedLastSync);
  }

  async function api(path: string, init?: RequestInit) {
    if (!session) throw new Error("Not signed in");
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}`, ...(init?.headers ?? {}) }
    });
    if (!response.ok) {
      throw errorForResponse(response.status, await response.text());
    }
    return response.json();
  }

  function applyDefaults(nextConfig: SchoolConfig) {
    setForm((current) => ({
      ...current,
      currentAcademicYearId: current.currentAcademicYearId || nextConfig.school.currentAcademicYearId || nextConfig.academicYears[0]?.id || "",
      currentClassId: current.currentClassId || nextConfig.classes[0]?.id || "",
      currentStreamId: current.currentStreamId || nextConfig.classes[0]?.streams[0]?.id || ""
    }));
  }

  useEffect(() => {
    if (config) applyDefaults(config);
  }, [config]);

  async function submitStudent(event: React.FormEvent) {
    event.preventDefault();
    if (!session) return;
    const registration = { ...toRegistration(form, session.user.schoolId), id: selected?.id };
    if (!registration.firstName || !registration.lastName || !registration.currentClassId || !registration.guardianPhone) {
      showMessage("Please complete required student and guardian fields.");
      return;
    }
    try {
      const result = selected?.syncStatus === "PENDING"
        ? await saveOffline(registration, "UPDATE")
        : await api(selected ? `/students/${selected.id}` : "/students", {
            method: selected ? "PUT" : "POST",
            body: JSON.stringify(registration)
          });
      showMessage(selected ? "Student updated" : `Student registered. Temporary portal password: ${result.portalTemporaryPassword ?? "created offline"}`);
      setForm(emptyForm);
      setSelected(null);
      await refreshAll();
    } catch {
      await saveOffline(registration, selected ? "UPDATE" : "CREATE");
      showMessage("API unavailable. Student saved locally and queued for synchronization.");
    }
  }

  async function saveOffline(registration: ReturnType<typeof toRegistration> & { id?: string }, operation: "CREATE" | "UPDATE") {
    const id = registration.id ?? crypto.randomUUID();
    const localStudent: Student = {
      id,
      admissionNo: registration.admissionNo || `PENDING-${id.slice(0, 8)}`,
      firstName: registration.firstName,
      middleName: registration.middleName,
      lastName: registration.lastName,
      gender: registration.gender,
      dateOfBirth: registration.dateOfBirth,
      admissionDate: registration.admissionDate,
      status: registration.status,
      currentClassId: registration.currentClassId,
      currentStreamId: registration.currentStreamId ?? undefined,
      currentAcademicYearId: registration.currentAcademicYearId,
      emergencyContact: registration.emergencyContact,
      medicalNotes: registration.medicalNotes,
      notes: registration.notes,
      syncStatus: "PENDING",
      guardians: [{ relationship: registration.guardianRelationship, guardian: { fullName: registration.guardianFullName, phone: registration.guardianPhone, email: registration.guardianEmail ?? undefined, address: registration.guardianAddress ?? undefined } }]
    };
    await upsertLocalStudent(localStudent, registration);
    await addPendingChange({
      id: crypto.randomUUID(),
      entityType: SyncEntityType.Student,
      entityId: id,
      operation,
      payload: { registration: { ...registration, id }, createdBy: session?.user.id ?? null },
      baseVersion: operation === "CREATE" ? null : 1,
      createdAt: new Date().toISOString(),
      retryCount: 0
    }, registration.schoolId, deviceId);
    await refreshOfflineState();
    return { student: localStudent };
  }

  async function synchronize() {
    if (!session) return;
    const pending = await readPendingChanges();
    if (pending.length === 0) {
      showMessage("Nothing pending synchronization.");
      return;
    }
    try {
      const response = await api("/sync/push", {
        method: "POST",
        body: JSON.stringify({ deviceId, schoolId: session.user.schoolId, changes: pending })
      });
      const failedIds = new Set((response.results ?? []).filter((result: { status: string }) => !["SYNCED"].includes(result.status)).map((result: { id: string }) => result.id));
      const synced = pending.filter((change: PendingChange) => !failedIds.has(change.id));
      const remaining = pending.filter((change: PendingChange) => failedIds.has(change.id)).map((change: PendingChange) => ({ ...change, retryCount: change.retryCount + 1 }));
      await writePendingChanges(remaining);
      if (synced.length > 0) {
        await clearSyncedLocalRecords(synced);
      }
      const nowIso = new Date().toISOString();
      const parsedLastSync = lastSync === "Never" ? null : new Date(lastSync);
      const sinceIso = parsedLastSync && !Number.isNaN(parsedLastSync.getTime()) ? parsedLastSync.toISOString() : null;
      await persistLastSync(nowIso);
      setLastSync(nowIso);
      setPendingCount(remaining.length);
      await api("/sync/pull", {
        method: "POST",
        body: JSON.stringify({ deviceId, schoolId: session.user.schoolId, since: sinceIso })
      });
      await refreshAll();
      showMessage(remaining.length ? `${remaining.length} record(s) still need review.` : "Pending offline records synchronized successfully.");
    } catch (error) {
      setOnline(false);
      showError(error, "Synchronization failed. Please try again when the API is available.");
    }
  }

  async function resetPortal(student: Student) {
    const result = await api(`/students/${student.id}/reset-portal-credentials`, { method: "POST" });
    showMessage(`Portal reset for ${student.admissionNo}. Temporary password: ${result.temporaryPassword}`);
    await refreshAll();
  }

  const groupedSections = visibleSections.reduce<Array<{ group: AppSection["group"]; sections: AppSection[] }>>((groups, section) => {
    const existing = groups.find((item) => item.group === section.group);
    if (existing) {
      existing.sections.push(section);
    } else {
      groups.push({ group: section.group, sections: [section] });
    }
    return groups;
  }, []);

  if (!session) {
    return <LoginScreen onLogin={login} />;
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div>
          <p className="eyebrow">{schoolName}</p>
          <h1>Administration</h1>
          <UserIdentity displayName={session.user.displayName} roles={session.user.roles} workspace={roleWorkspaceName} school={schoolName} scope={workspaceScope?.title} />
        </div>
        <nav aria-label="Staff workspace navigation">
          {groupedSections.map((group) => (
            <div className="nav-group" key={group.group}>
              <span className="nav-group-label">{group.group}</span>
              {group.sections.map((section) => <button key={section.id} type="button" className={activeView === section.id ? "active" : ""} onClick={() => selectView(section.id)}>{section.label}</button>)}
            </div>
          ))}
        </nav>
        <button className="ghost" type="button" onClick={logout}>Logout</button>
      </aside>

      <section className="workspace">
        <header className="mobile-admin-bar">
          <div>
            <p className="eyebrow">{schoolName}</p>
            <strong>{session.user.displayName}</strong>
            <span>{roleWorkspaceName}</span>
          </div>
          <button className="ghost" type="button" onClick={logout}>Logout</button>
        </header>
        <header className="topbar">
          <div>
            <p className="eyebrow">{schoolName}</p>
            <h2>{activeView === "dashboard" ? `${roleWorkspaceName} Dashboard` : viewTitle(activeView)}</h2>
            {persona && <p className="role-caption">{persona.title} - {persona.summary}</p>}
          </div>
          <UserIdentity displayName={session.user.displayName} roles={session.user.roles} workspace={roleWorkspaceName} school={schoolName} scope={workspaceScope?.title} />
          <div className="status-strip">
            <span className={online ? "status online" : "status offline"}>{online ? "Online" : "Offline"}</span>
            <span>{pendingCount} pending</span>
            <span>Last sync: {lastSync}</span>
            <button type="button" onClick={synchronize}>Sync</button>
          </div>
        </header>

        <div className="mobile-section-nav">
          <label>
            Section
            <select value={activeView} onChange={(event) => selectView(event.target.value as ActiveView)}>
              {visibleSections.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}
            </select>
          </label>
        </div>

        {persona && activeView === "dashboard" && (
          <RoleHomeCard
            persona={persona}
            sections={visibleSections}
            scope={workspaceScope}
            setActiveView={selectView}
            applyStudentFilter={(filter) => {
              setFilters((current) => ({ ...current, classId: filter.classId, streamId: filter.streamId ?? "" }));
              selectView("students");
            }}
          />
        )}

        <AppNotice message={message} error={errorNotice} />

        <section className="config-band">
          <div><strong>Academic year</strong><span>{config?.academicYears.find((year) => year.id === config.school.currentAcademicYearId)?.name ?? "Not set"}</span></div>
          <div><strong>Current term</strong><span>{config?.academicYears.flatMap((year) => year.terms).find((term) => term.id === config.school.currentTermId)?.name ?? "Not set"}</span></div>
          {financeOnly ? (
            <>
              <div><strong>Fee currency</strong><span>UGX</span></div>
              <div><strong>Student accounts</strong><span>{visibleStudents.length}</span></div>
            </>
          ) : (
            <>
              <div><strong>Classes</strong><span>{config?.classes.length ?? 0}</span></div>
              <div><strong>Subjects</strong><span>{config?.subjects.length ?? 0}</span></div>
            </>
          )}
        </section>

        {!activeViewPermitted ? (
          <PermissionDeniedState sectionName={activeSection?.label} />
        ) : visibleSections.length === 0 ? (
          <PermissionDeniedState sectionName="No sections available" />
        ) : activeView === "dashboard" ? (
          <DashboardView api={api} session={session} online={online} pendingCount={pendingCount} lastSync={lastSync} setMessage={showMessage} setActiveView={setActiveView} />
        ) : activeView === "academics" ? (
          <AcademicsAdminView api={api} config={config} session={session} scope={workspaceScope} setMessage={showMessage} />
        ) : activeView === "timetable" ? (
          <TimetableAdminView api={api} config={config} scope={workspaceScope} session={session} setMessage={showMessage} />
        ) : activeView === "finance" ? (
          <FinanceView api={api} config={config} students={visibleStudents} session={session} online={online} refreshOfflineState={refreshOfflineState} setMessage={showMessage} />
        ) : activeView === "budgets" ? (
          <BudgetsView api={api} config={config} session={session} online={online} refreshOfflineState={refreshOfflineState} setMessage={showMessage} />
        ) : activeView === "inventory" ? (
          <InventoryAdminView api={api} setMessage={showMessage} />
        ) : activeView === "payroll" ? (
          <PayrollAdminView api={api} setMessage={showMessage} />
        ) : activeView === "notifications" ? (
          <NotificationsAdminView api={api} session={session} setMessage={showMessage} />
        ) : activeView === "approvals" ? (
          <ApprovalsView api={api} setMessage={showMessage} />
        ) : activeView === "users" ? (
          <UsersRolesView api={api} session={session} setMessage={showMessage} />
        ) : activeView === "risk" ? (
          <RiskAlertsView api={api} setMessage={showMessage} />
        ) : activeView === "school" ? (
          <SchoolConfigView config={config} scope={workspaceScope} api={api} refreshAll={refreshAll} setMessage={showMessage} />
        ) : activeView === "attendance" ? (
          <AttendanceView api={api} setMessage={showMessage} canReview={session.user.permissions.includes(PermissionKey.AttendanceManage) && session.user.permissions.includes(PermissionKey.ApprovalReview)} />
        ) : activeView === "sync" ? (
          <SyncReviewView api={api} setMessage={showMessage} />
        ) : activeView === "audit" ? (
          <AuditView api={api} />
        ) : <>
        {workspaceScope?.studentFilters.length ? (
          <WorkspaceScopePanel
            summary={workspaceScope}
            onStudentFilter={(filter) => setFilters((current) => ({ ...current, classId: filter.classId, streamId: filter.streamId ?? "" }))}
          />
        ) : null}
        {workspaceScope?.studentFilters.length ? (
          <RosterImportPreview api={api} scope={workspaceScope} setMessage={showMessage} />
        ) : null}
        <section className="content-grid">
          <section className="list-pane">
            <div className="filters">
              <input placeholder="Search admission no. or name" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
              <select value={filters.classId} onChange={(event) => setFilters({ ...filters, classId: event.target.value })}>
                <option value="">All classes</option>
                {config?.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="APPLICANT">Applicant</option>
                <option value="INACTIVE">Inactive</option>
                <option value="GRADUATED">Graduated</option>
              </select>
              <button onClick={refreshAll}>Refresh</button>
            </div>

            <DataTable label="Student records">
              <thead><tr><th>Admission</th><th>Name</th><th>Class</th><th>Status</th><th>Sync</th></tr></thead>
              <tbody>
                {visibleStudents.map((student) => (
                  <tr
                    key={student.id}
                    className="clickable-row"
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${student.firstName} ${student.lastName}`}
                    onClick={() => { setSelected(student); setForm(fromStudent(student, config)); }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(student);
                        setForm(fromStudent(student, config));
                      }
                    }}
                  >
                    <td>{student.admissionNo}</td>
                    <td>{student.firstName} {student.lastName}</td>
                    <td>{student.currentClass?.name ?? config?.classes.find((item) => item.id === student.currentClassId)?.name ?? "-"}</td>
                    <td><span className="pill">{student.status}</span></td>
                    <td>{student.syncStatus ?? "SYNCED"}</td>
                  </tr>
                ))}
                {visibleStudents.length === 0 && <tr><td colSpan={5} className="empty">No students match the current filters.</td></tr>}
              </tbody>
            </DataTable>
          </section>

          <section className="detail-pane">
            {selected ? (
              <StudentProfile student={selected} canResetPortal={canManageStudents} onReset={() => resetPortal(selected)} />
            ) : (
              <div className="empty-state"><h3>No student selected</h3><p>Select a student to view profile, guardian details, portal account and promotion history.</p></div>
            )}
          </section>
        </section>

        {canManageStudents ? (
          <section className="form-band">
            <div className="section-heading">
              <h3>{selected ? "Edit Student" : "Register Student"}</h3>
              {selected && <button className="ghost" type="button" onClick={() => { setSelected(null); setForm(emptyForm); }}>New registration</button>}
            </div>
            <StudentForm form={form} setForm={setForm} config={config} onSubmit={submitStudent} />
          </section>
        ) : (
          <section className="form-band muted-panel">
            <h3>Read-only student records</h3>
            <p>{financeOnly ? "The bursar can view student fee accounts from Finance. Student details are maintained by the Dean of Studies." : "Student admissions, edits and promotions are maintained by the Dean of Studies."}</p>
          </section>
        )}
        </>}
      </section>
    </main>
  );
}

type RootElement = HTMLElement & { __aethinaRoot?: ReturnType<typeof createRoot> };
const rootElement = document.getElementById("root")! as RootElement;
const root = rootElement.__aethinaRoot ?? createRoot(rootElement);
rootElement.__aethinaRoot = root;

root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

