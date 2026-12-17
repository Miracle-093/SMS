import React, { useEffect, useState } from "react";
import type { RegistrationForm, RosterPreviewResult, SchoolConfig, Student, WorkspaceScopeSummary } from "../types.js";
import { parseRosterRows, rosterScopeKey } from "../helpers.js";
import { userMessage } from "../ui.js";
import { DataTable } from "../components/DataTable.js";

export function StudentProfile({ student, canResetPortal, onReset }: { student: Student; canResetPortal: boolean; onReset: () => void }) {
  const guardian = student.guardians?.[0];
  return (
    <div className="profile">
      <div className="profile-header">
        <div className="avatar">{student.firstName.slice(0, 1)}{student.lastName.slice(0, 1)}</div>
        <div>
          <h3>{student.firstName} {student.middleName} {student.lastName}</h3>
          <p>{student.admissionNo}</p>
        </div>
      </div>
      <dl className="profile-details">
        <dt>Guardian</dt><dd>{guardian?.guardian.fullName ?? "-"}</dd>
        <dt>Relationship</dt><dd>{guardian?.relationship ?? "-"}</dd>
        <dt>Phone</dt><dd>{guardian?.guardian.phone ?? "-"}</dd>
        <dt>Email</dt><dd>{guardian?.guardian.email ?? "-"}</dd>
        <dt>Emergency</dt><dd>{student.emergencyContact ?? "-"}</dd>
        <dt>Medical</dt><dd>{student.medicalNotes ?? "None"}</dd>
        <dt>Portal</dt><dd>{student.portalCredential?.username ?? "Pending"}</dd>
      </dl>
      {canResetPortal && <button onClick={onReset}>Reset Portal Credentials</button>}
      <h4>Promotion History</h4>
      <ul className="history">
        {(student.promotions ?? []).map((promotion) => <li key={promotion.id}>{new Date(promotion.promotionDate).toLocaleDateString()} to class {promotion.newClassId}</li>)}
        {(student.promotions ?? []).length === 0 && <li>No promotions recorded.</li>}
      </ul>
    </div>
  );
}

export function StudentForm({ form, setForm, config, onSubmit }: { form: RegistrationForm; setForm: (form: RegistrationForm) => void; config: SchoolConfig | null; onSubmit: (event: React.FormEvent) => void }) {
  const selectedClass = config?.classes.find((item) => item.id === form.currentClassId);
  const update = (key: keyof RegistrationForm, value: string) => setForm({ ...form, [key]: value });
  return (
    <form className="student-form" onSubmit={onSubmit}>
      <fieldset className="student-form-section">
        <legend>Student Details</legend>
        <label>Admission No.<input value={form.admissionNo} onChange={(event) => update("admissionNo", event.target.value)} placeholder="Auto if blank" /></label>
        <label>First name<input required value={form.firstName} onChange={(event) => update("firstName", event.target.value)} /></label>
        <label>Middle name<input value={form.middleName} onChange={(event) => update("middleName", event.target.value)} /></label>
        <label>Last name<input required value={form.lastName} onChange={(event) => update("lastName", event.target.value)} /></label>
        <label>Gender<select value={form.gender} onChange={(event) => update("gender", event.target.value)}><option>FEMALE</option><option>MALE</option><option>OTHER</option></select></label>
        <label>Date of birth<input type="date" value={form.dateOfBirth} onChange={(event) => update("dateOfBirth", event.target.value)} /></label>
      </fieldset>
      <fieldset className="student-form-section">
        <legend>Placement</legend>
        <label>Academic year<select value={form.currentAcademicYearId} onChange={(event) => update("currentAcademicYearId", event.target.value)}>{config?.academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
        <label>Class<select required value={form.currentClassId} onChange={(event) => update("currentClassId", event.target.value)}>{config?.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Stream<select value={form.currentStreamId} onChange={(event) => update("currentStreamId", event.target.value)}><option value="">None</option>{selectedClass?.streams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Admission date<input type="date" value={form.admissionDate} onChange={(event) => update("admissionDate", event.target.value)} /></label>
        <label>Status<select value={form.status} onChange={(event) => update("status", event.target.value)}><option>ACTIVE</option><option>APPLICANT</option><option>INACTIVE</option><option>GRADUATED</option></select></label>
        <label>Previous school<input value={form.previousSchool} onChange={(event) => update("previousSchool", event.target.value)} /></label>
      </fieldset>
      <fieldset className="student-form-section">
        <legend>Guardian & Contacts</legend>
        <label>Guardian name<input required value={form.guardianFullName} onChange={(event) => update("guardianFullName", event.target.value)} /></label>
        <label>Relationship<input required value={form.guardianRelationship} onChange={(event) => update("guardianRelationship", event.target.value)} /></label>
        <label>Guardian phone<input required value={form.guardianPhone} onChange={(event) => update("guardianPhone", event.target.value)} /></label>
        <label>Guardian email<input type="email" value={form.guardianEmail} onChange={(event) => update("guardianEmail", event.target.value)} /></label>
        <label>Guardian address<input value={form.guardianAddress} onChange={(event) => update("guardianAddress", event.target.value)} /></label>
        <label>Emergency contact<input required value={form.emergencyContact} onChange={(event) => update("emergencyContact", event.target.value)} /></label>
      </fieldset>
      <fieldset className="student-form-section wide">
        <legend>Records</legend>
        <label>Photo URL<input value={form.photoUrl} onChange={(event) => update("photoUrl", event.target.value)} /></label>
        <label>Document URLs<input value={form.supportingDocuments} onChange={(event) => update("supportingDocuments", event.target.value)} placeholder="Comma-separated URLs" /></label>
        <label>Medical notes<textarea value={form.medicalNotes} onChange={(event) => update("medicalNotes", event.target.value)} /></label>
        <label>Notes<textarea value={form.notes} onChange={(event) => update("notes", event.target.value)} /></label>
      </fieldset>
      <button type="submit">Save Student</button>
    </form>
  );
}

export function RosterImportPreview({ api, scope, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; scope: WorkspaceScopeSummary; setMessage: (message: string) => void }) {
  const [scopeKey, setScopeKey] = useState(() => rosterScopeKey(scope.studentFilters[0]));
  const [rawRows, setRawRows] = useState("");
  const [preview, setPreview] = useState<RosterPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const selectedScope = scope.studentFilters.find((filter) => rosterScopeKey(filter) === scopeKey) ?? scope.studentFilters[0];
  const parsedRows = parseRosterRows(rawRows);
  const canPreview = Boolean(selectedScope && parsedRows.length > 0 && !busy);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedScope || parsedRows.length === 0) {
      setMessage("Choose an assigned class and paste at least one roster row.");
      return;
    }
    setBusy(true);
    try {
      const result = await api("/students/roster-import/preview", {
        method: "POST",
        body: JSON.stringify({ classId: selectedScope.classId, streamId: selectedScope.streamId ?? null, rows: parsedRows })
      });
      setPreview(result);
      setMessage(`Roster preview checked ${result.totalRows} row${result.totalRows === 1 ? "" : "s"}. No student records were created.`);
    } catch (error) {
      setMessage(userMessage(error, "Roster preview failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="operation-panel wide-panel roster-preview-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Class roster preparation</p>
          <h3>Import Preview</h3>
          <p className="panel-copy">Paste a class list to check names, duplicate admission numbers, and assignment scope before DOS registration.</p>
        </div>
        {preview && <span className="pill">Preview only</span>}
      </div>
      <form className="roster-preview-form" onSubmit={(event) => void submit(event)}>
        <label>
          Assigned class
          <select value={scopeKey} onChange={(event) => setScopeKey(event.target.value)}>
            {scope.studentFilters.map((filter) => <option key={rosterScopeKey(filter)} value={rosterScopeKey(filter)}>{filter.label}</option>)}
          </select>
        </label>
        <div className="roster-format-card">
          <strong>Accepted format</strong>
          <span>Use one learner per line: admission number, first name, last name, optional middle name.</span>
          <small>Example: SAT-S1-041, Amina, Kato</small>
        </div>
        <label className="wide">
          Roster rows
          <textarea
            value={rawRows}
            onChange={(event) => setRawRows(event.target.value)}
            placeholder={"admissionNo, firstName, lastName, middleName\nSAT-S1-041, Amina, Kato\nSAT-S1-042, Brian, Ocen"}
            rows={5}
          />
        </label>
        <div className="roster-preview-actions">
          <span>{parsedRows.length} parsed row{parsedRows.length === 1 ? "" : "s"}</span>
          <button type="button" className="ghost" onClick={() => setRawRows("")} disabled={busy || rawRows.length === 0}>Clear</button>
          <button type="submit" disabled={!canPreview}>{busy ? "Checking..." : "Preview roster"}</button>
        </div>
      </form>
      {preview && (
        <>
          <div className="summary-strip">
            <span><strong>{preview.totalRows}</strong>Rows checked</span>
            <span><strong>{preview.validRows.length}</strong>Ready rows</span>
            <span><strong>{preview.errors.length}</strong>Rows needing edits</span>
            <span><strong>{preview.existingMatches.length}</strong>Existing matches</span>
          </div>
          <DataTable label="Roster preview results" compact>
            <thead><tr><th>Row</th><th>Admission</th><th>Name</th><th>Status</th></tr></thead>
            <tbody>
              {preview.validRows.map((row, index) => {
                const match = row.admissionNo ? preview.existingMatches.find((item) => item.row.admissionNo === row.admissionNo) : undefined;
                return <tr key={`${row.admissionNo ?? row.firstName}-${index}`}><td>{index + 1}</td><td>{row.admissionNo ?? "Not provided"}</td><td>{row.firstName} {row.middleName ?? ""} {row.lastName}</td><td><span className="pill">{match ? "Existing student" : "Ready for DOS review"}</span></td></tr>;
              })}
              {preview.errors.map((error) => <tr key={`error-${error.rowNumber}`} className="roster-error-row"><td>{error.rowNumber}</td><td>{error.row.admissionNo ?? "Not provided"}</td><td>{error.row.firstName} {error.row.lastName}</td><td><span className="pill danger-pill">Needs edit</span><br /><small>{error.messages.join(" ")}</small></td></tr>)}
              {preview.totalRows === 0 && <tr><td colSpan={4} className="empty">No roster rows were parsed.</td></tr>}
            </tbody>
          </DataTable>
          <div className="roster-next-step">
            <strong>Next step</strong>
            <span>{preview.nextStep}</span>
            <small>Preview mode does not create student records. DOS or admissions staff still complete registration.</small>
          </div>
        </>
      )}
    </section>
  );
}
