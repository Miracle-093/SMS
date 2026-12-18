import React, { useEffect, useMemo, useState } from "react";
import { PermissionKey } from "@aethina/shared-types";
import { apiBaseUrl } from "../config.js";
import { deviceId, type SchoolConfig, type Session, type WorkspaceScopeSummary } from "../types.js";
import { asArray, assessmentOpenForMarks, assessmentPlacementLabel, classStreamLabel, dateOnly, dateToIso, downloadAuthenticatedPdf, marksProgressFor, printPage, reviewDecisionLabel, timetableConflictMessage, weekdayLabel } from "../helpers.js";
import { userMessage } from "../ui.js";
import { WorkspaceScopePanel } from "../components/AuthAndScope.js";
import { DataTable } from "../components/DataTable.js";

export function AcademicsAdminView({ api, config, session, scope, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; config: SchoolConfig | null; session: Session; scope: WorkspaceScopeSummary | null; setMessage: (message: string) => void }) {
  const [exams, setExams] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [cards, setCards] = useState<any[]>([]);
  const [examForm, setExamForm] = useState({ name: "", examinationType: "End of Term", startsAt: new Date().toISOString().slice(0, 10), endsAt: new Date().toISOString().slice(0, 10), status: "DRAFT", description: "" });
  const [assessmentForm, setAssessmentForm] = useState({ examinationId: "", subjectId: "", classId: "", streamId: "", teacherId: "", name: "", maxScore: "100", weight: "100", passMark: "" });
  const [selectedAssessmentId, setSelectedAssessmentId] = useState("");
  const [marksEntry, setMarksEntry] = useState<{ assessment: any; students: any[] } | null>(null);
  const [marksDraft, setMarksDraft] = useState<Record<string, { score: string; teacherComment: string }>>({});
  const [marksBusy, setMarksBusy] = useState(false);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusyId, setReviewBusyId] = useState("");
  const permissionSet = new Set(session.user.permissions);
  const canPrepareReports = permissionSet.has(PermissionKey.ReportCardsPrepare);
  const canPublishReports = permissionSet.has(PermissionKey.ReportCardsPublish);
  const canManageAcademics = permissionSet.has(PermissionKey.AcademicsManage);
  const canReviewMarks = permissionSet.has(PermissionKey.MarksReview);
  const canEnterMarks = permissionSet.has(PermissionKey.MarksEntry);
  const marksProgress = marksEntry ? marksProgressFor(marksEntry.students, marksDraft, Number(marksEntry.assessment.maxScore)) : null;
  const selectedMarksEditable = marksEntry ? assessmentOpenForMarks(marksEntry.assessment.status) : false;
  const canUseReviewQueue = canReviewMarks && !canEnterMarks;
  const reviewQueue = assessments.filter((assessment) => assessment.status === "SUBMITTED");
  const returnedAssessments = assessments.filter((assessment) => assessment.status === "RETURNED_FOR_CORRECTION");
  const approvedAssessments = assessments.filter((assessment) => assessment.status === "APPROVED");
  const publishedCards = cards.filter((item) => item.status === "PUBLISHED");
  async function load() {
    const [nextExams, nextAssessments, nextCards] = await Promise.all([api("/academics/examinations"), api("/academics/assessments"), api("/academics/report-cards")]);
    const examRows = asArray<any>(nextExams);
    const assessmentRows = asArray<any>(nextAssessments);
    setExams(examRows);
    setAssessments(assessmentRows);
    setCards(asArray<any>(nextCards));
    setAssessmentForm((current) => ({
      ...current,
      examinationId: current.examinationId || examRows[0]?.id || "",
      subjectId: current.subjectId || config?.subjects[0]?.id || "",
      classId: current.classId || config?.classes[0]?.id || "",
      streamId: current.streamId || config?.classes[0]?.streams[0]?.id || "",
      teacherId: current.teacherId || config?.teachers?.[0]?.id || ""
    }));
    if (canEnterMarks && !selectedAssessmentId && assessmentRows[0]?.id) {
      setSelectedAssessmentId(assessmentRows[0].id);
      await loadMarksEntry(assessmentRows[0].id);
    }
  }
  async function createExam(event: React.FormEvent) {
    event.preventDefault();
    await api("/academics/examinations", {
      method: "POST",
      body: JSON.stringify({
        termId: config?.school.currentTermId,
        academicYearId: config?.school.currentAcademicYearId,
        name: examForm.name,
        examinationType: examForm.examinationType,
        startsAt: dateToIso(examForm.startsAt),
        endsAt: dateToIso(examForm.endsAt),
        status: examForm.status,
        description: examForm.description || null
      })
    });
    setExamForm({ ...examForm, name: "", description: "" });
    setMessage("Examination created for the current term.");
    await load();
  }
  async function createAssessment(event: React.FormEvent) {
    event.preventDefault();
    await api("/academics/assessments", {
      method: "POST",
      body: JSON.stringify({
        termId: config?.school.currentTermId,
        examinationId: assessmentForm.examinationId,
        subjectId: assessmentForm.subjectId,
        classId: assessmentForm.classId,
        streamId: assessmentForm.streamId || null,
        teacherId: assessmentForm.teacherId || null,
        name: assessmentForm.name,
        maxScore: Number(assessmentForm.maxScore),
        weight: Number(assessmentForm.weight),
        passMark: assessmentForm.passMark ? Number(assessmentForm.passMark) : null
      })
    });
    setAssessmentForm({ ...assessmentForm, name: "" });
    setMessage("Assessment created and ready for marks entry.");
    await load();
  }
  async function decideAssessment(id: string, decision: "APPROVED" | "REJECTED" | "RETURNED" | "PUBLISHED") {
    const label = reviewDecisionLabel(decision);
    if (decision === "PUBLISHED") {
      const confirmed = window.confirm("Publish approved marks and generate report-card updates for this assessment?");
      if (!confirmed) return;
    }
    if (decision === "RETURNED" && reviewComment.trim().length < 5) {
      setMessage("Add a short return note so the teacher knows what to correct.");
      return;
    }
    setReviewBusyId(id);
    try {
      await api(`/academics/assessments/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, comment: reviewComment.trim() || `${label} from academic review queue` }) });
      setReviewComment("");
      setMessage(`Assessment ${label.toLowerCase()} successfully.`);
      await load();
    } finally {
      setReviewBusyId("");
    }
  }
  async function loadMarksEntry(assessmentId: string) {
    if (!assessmentId) {
      setMarksEntry(null);
      setMarksDraft({});
      return;
    }
    const entry = await api(`/academics/marks-entry/${assessmentId}`);
    const students = asArray<any>(entry.students);
    setMarksEntry({ assessment: entry.assessment, students });
    setMarksDraft(Object.fromEntries(students.map((student) => [student.id, {
      score: student.mark?.score === undefined || student.mark?.score === null ? "" : String(student.mark.score),
      teacherComment: student.mark?.teacherComment ?? ""
    }])));
  }
  async function chooseMarksAssessment(assessmentId: string) {
    setSelectedAssessmentId(assessmentId);
    try {
      await loadMarksEntry(assessmentId);
    } catch (error) {
      setMarksEntry(null);
      setMarksDraft({});
      setMessage(userMessage(error, "Marks entry unavailable."));
    }
  }
  function updateMarkDraft(studentId: string, patch: Partial<{ score: string; teacherComment: string }>) {
    setMarksDraft((current) => ({ ...current, [studentId]: { score: current[studentId]?.score ?? "", teacherComment: current[studentId]?.teacherComment ?? "", ...patch } }));
  }
  async function submitMarks(status: "DRAFT" | "SUBMITTED") {
    if (!marksEntry) return;
    if (!assessmentOpenForMarks(marksEntry.assessment.status)) {
      setMessage("This assessment is not open for marks editing.");
      return;
    }
    const maxScore = Number(marksEntry.assessment.maxScore);
    const entries = marksEntry.students
      .map((student) => {
        const scoreText = marksDraft[student.id]?.score?.trim() ?? "";
        return {
          studentId: student.id,
          scoreText,
          score: scoreText === "" ? null : Number(scoreText),
          teacherComment: marksDraft[student.id]?.teacherComment?.trim() || null
        };
      })
      .filter((entry) => entry.scoreText !== "");
    if (entries.length === 0) {
      setMessage("Enter at least one score before saving marks.");
      return;
    }
    if (entries.some((entry) => entry.score === null || !Number.isFinite(entry.score) || entry.score < 0 || entry.score > maxScore)) {
      setMessage(`Scores must be between 0 and ${maxScore}.`);
      return;
    }
    if (status === "SUBMITTED") {
      if (entries.length < marksEntry.students.length) {
        setMessage(`Enter all ${marksEntry.students.length} scores before submitting for DOS review. Save Draft can be partial.`);
        return;
      }
      const confirmed = window.confirm(`Submit ${entries.length} mark${entries.length === 1 ? "" : "s"} for DOS review? You can continue editing only if the result is returned for correction.`);
      if (!confirmed) return;
    }
    setMarksBusy(true);
    try {
      await api("/academics/marks", { method: "POST", body: JSON.stringify({ assessmentId: marksEntry.assessment.id, entries: entries.map((entry) => ({ studentId: entry.studentId, score: entry.score, teacherComment: entry.teacherComment })), status, deviceId }) });
      setMessage(status === "SUBMITTED" ? "Marks submitted for DOS review." : "Marks draft saved.");
      await load();
      await loadMarksEntry(marksEntry.assessment.id);
    } catch (error) {
      setMessage(userMessage(error, "Marks could not be saved."));
    } finally {
      setMarksBusy(false);
    }
  }
  async function prepareReports() {
    await api("/academics/report-cards/generate", { method: "POST", body: JSON.stringify({ termId: config?.school.currentTermId }) });
    setMessage("Report cards prepared for the assigned class and sent to DOS review.");
    await load();
  }
  async function publishReport(cardId: string) {
    await api(`/academics/report-cards/${cardId}/publish`, { method: "POST", body: JSON.stringify({}) });
    setMessage("Report card approved by DOS and published to the portal.");
    await load();
  }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Academics unavailable."))); }, []);
  const termName = config?.academicYears.flatMap((year) => year.terms).find((term) => term.id === config.school.currentTermId)?.name ?? "-";
  return <section className="operation-panel wide-panel">
    <div className="print-only">
      <h2>{config?.school.name ?? "Aethina School Management System"} Academic Report Output</h2>
      <p>Generated {new Date().toLocaleString()}</p>
    </div>
    <div className="section-heading">
      <h3>{canManageAcademics ? "DOS Academic Management" : canPrepareReports ? "Class Teacher Reports" : "Teacher Academics"}</h3>
      <div className="row-actions">
        <button type="button" className="ghost no-print" onClick={printPage}>Print Reports</button>
        {canPrepareReports && <button type="button" onClick={() => void prepareReports()}>Prepare Reports</button>}
        <button type="button" onClick={() => void load()}>Refresh</button>
      </div>
    </div>
    {scope && <WorkspaceScopePanel summary={scope} />}
    <div className="summary-strip"><span>Current term: {termName}</span><span>{reviewQueue.length} awaiting review</span><span>{publishedCards.length} published report cards</span></div>
    {canUseReviewQueue && <section className="operation-panel marks-review-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DOS review queue</p>
          <h3>Submitted Marks</h3>
          <p className="panel-copy">Review teacher submissions inside your academic scope, then return, approve, or publish for reports.</p>
        </div>
        <button type="button" className="ghost" onClick={() => void load()}>Refresh Queue</button>
      </div>
      <div className="workflow-steps" aria-label="Academic review workflow">
        {["Teacher draft", "Submitted", "DOS review", "Approved", "Published"].map((step, index) => <span key={step} className={index <= 2 ? "active" : ""}>{step}</span>)}
      </div>
      <label className="review-comment">
        Review note
        <textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} placeholder="Optional for approval, required when returning marks." rows={3} />
      </label>
      <DataTable label="Submitted marks review queue">
        <thead><tr><th>Assessment</th><th>Class</th><th>Marks</th><th>Submitted</th><th>Decision</th></tr></thead>
        <tbody>
          {reviewQueue.map((assessment) => <tr key={assessment.id}>
            <td>{assessment.name}<br /><small>{assessment.subject?.name ?? "Subject"} - {assessment.examination?.name ?? "Exam"}</small></td>
            <td>{assessmentPlacementLabel(config, assessment)}</td>
            <td>{assessment.marks?.length ?? 0}</td>
            <td>{assessment.submittedAt ? new Date(assessment.submittedAt).toLocaleString() : "Submitted"}</td>
            <td className="row-actions">
              <button type="button" disabled={reviewBusyId === assessment.id} onClick={() => void decideAssessment(assessment.id, "APPROVED")}>Approve Marks</button>
              <button className="ghost" type="button" disabled={reviewBusyId === assessment.id} onClick={() => void decideAssessment(assessment.id, "RETURNED")}>Return</button>
            </td>
          </tr>)}
          {reviewQueue.length === 0 && <tr><td colSpan={5} className="empty">No submitted marks are awaiting review in this workspace.</td></tr>}
        </tbody>
      </DataTable>
      <DataTable label="Approved marks ready for publishing">
        <thead><tr><th>Assessment</th><th>Class</th><th>Marks</th><th>Reviewed</th><th>Decision</th></tr></thead>
        <tbody>
          {approvedAssessments.map((assessment) => <tr key={assessment.id}>
            <td>{assessment.name}<br /><small>{assessment.subject?.name ?? "Subject"} - {assessment.examination?.name ?? "Exam"}</small></td>
            <td>{assessmentPlacementLabel(config, assessment)}</td>
            <td>{assessment.marks?.length ?? 0}</td>
            <td>{assessment.reviewedAt ? new Date(assessment.reviewedAt).toLocaleString() : "Approved"}</td>
            <td className="row-actions">
              <button type="button" disabled={reviewBusyId === assessment.id} onClick={() => void decideAssessment(assessment.id, "PUBLISHED")}>Publish Results</button>
            </td>
          </tr>)}
          {approvedAssessments.length === 0 && <tr><td colSpan={5} className="empty">No approved marks are ready to publish.</td></tr>}
        </tbody>
      </DataTable>
      {returnedAssessments.length > 0 && <div className="review-returned">
        <strong>{returnedAssessments.length} returned assessment{returnedAssessments.length === 1 ? "" : "s"}</strong>
        <span>Teachers can reopen returned rosters, correct scores, and submit again.</span>
      </div>}
    </section>}
    {canEnterMarks && <section className="operation-panel marks-entry-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">My assessments</p>
          <h3>Marks Entry</h3>
          <p className="panel-copy">Choose an assigned assessment, enter scores against the official roster, save draft, then submit for DOS review.</p>
        </div>
        <div className="row-actions">
          <button type="button" className="ghost" onClick={() => void loadMarksEntry(selectedAssessmentId)} disabled={!selectedAssessmentId || marksBusy}>Reload Roster</button>
          <button type="button" className="ghost" onClick={() => void submitMarks("DRAFT")} disabled={!marksEntry || marksBusy || !selectedMarksEditable}>Save Draft</button>
          <button type="button" onClick={() => void submitMarks("SUBMITTED")} disabled={!marksEntry || marksBusy || !selectedMarksEditable || Boolean(marksProgress?.invalid) || Boolean(marksProgress && marksProgress.entered < marksProgress.total)}>Submit for Review</button>
        </div>
      </div>
      <div className="marks-entry-toolbar">
        <label>Assessment<select value={selectedAssessmentId} onChange={(event) => void chooseMarksAssessment(event.target.value)}><option value="">Select assessment</option>{assessments.map((assessment) => <option key={assessment.id} value={assessment.id}>{assessment.name} - {assessment.subject?.name ?? "Subject"} ({assessment.status ?? "DRAFT"})</option>)}</select></label>
        <div className="marks-context-card">
          <strong>{marksEntry?.assessment?.name ?? "No assessment selected"}</strong>
          <span>{marksEntry?.assessment?.subject?.name ?? "Choose an assessment"}{marksEntry ? ` - ${assessmentPlacementLabel(config, marksEntry.assessment)}` : ""}</span>
          <span>Max score: {marksEntry ? String(marksEntry.assessment.maxScore) : "Not selected"}</span>
        </div>
      </div>
      {marksProgress && <div className="marks-progress" aria-label="Marks entry progress">
        <div>
          <strong>{marksProgress.entered}/{marksProgress.total}</strong>
          <span>scores entered</span>
        </div>
        <div>
          <strong>{marksProgress.invalid}</strong>
          <span>invalid score{marksProgress.invalid === 1 ? "" : "s"}</span>
        </div>
        <div>
          <strong>{marksProgress.saved}</strong>
          <span>already saved</span>
        </div>
      </div>}
      <DataTable label="Teacher marks entry" compact>
        <thead><tr><th>Student</th><th>Saved</th><th>Score</th><th>Comment</th><th>State</th></tr></thead>
        <tbody>
          {marksEntry?.students.map((student) => {
            const score = marksDraft[student.id]?.score ?? "";
            const maxScore = Number(marksEntry.assessment.maxScore);
            const numericScore = Number(score);
            const invalid = score.trim() !== "" && (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > maxScore);
            return <tr key={student.id}>
            <td>{student.admissionNo}<br /><small>{student.firstName} {student.lastName}</small></td>
            <td>{student.mark?.score ?? "Not saved"}</td>
            <td><input aria-label={`Score for ${student.firstName} ${student.lastName}`} className={invalid ? "compact-input invalid-input" : "compact-input"} type="number" min="0" max={maxScore} value={score} disabled={!selectedMarksEditable} onChange={(event) => updateMarkDraft(student.id, { score: event.target.value })} /></td>
            <td><input aria-label={`Comment for ${student.firstName} ${student.lastName}`} value={marksDraft[student.id]?.teacherComment ?? ""} disabled={!selectedMarksEditable} onChange={(event) => updateMarkDraft(student.id, { teacherComment: event.target.value })} placeholder="Optional note" /></td>
            <td><span className={invalid ? "pill danger-pill" : score ? "pill" : "pill muted-pill"}>{invalid ? `0-${maxScore} only` : student.mark?.status ?? (score ? "Unsaved" : "Empty")}</span></td>
          </tr>;
          })}
          {!marksEntry && <tr><td colSpan={5} className="empty">Select an assigned assessment to enter marks.</td></tr>}
          {marksEntry && marksEntry.students.length === 0 && <tr><td colSpan={5} className="empty">No active students are available for this assessment roster.</td></tr>}
        </tbody>
      </DataTable>
    </section>}
    {canManageAcademics && <div className="workflow-grid">
      <form className="workflow-panel" onSubmit={(event) => void createExam(event)}>
        <div><h4>Create Examination</h4><p className="panel-copy">Open an exam window for marks, review, and reports.</p></div>
        <input placeholder="Exam name" value={examForm.name} onChange={(event) => setExamForm({ ...examForm, name: event.target.value })} required />
        <select value={examForm.examinationType} onChange={(event) => setExamForm({ ...examForm, examinationType: event.target.value })}><option>End of Term</option><option>Mid Term</option><option>Mock Examination</option><option>Continuous Assessment</option></select>
        <div className="two-field-row"><input type="date" value={examForm.startsAt} onChange={(event) => setExamForm({ ...examForm, startsAt: event.target.value })} /><input type="date" value={examForm.endsAt} onChange={(event) => setExamForm({ ...examForm, endsAt: event.target.value })} /></div>
        <select value={examForm.status} onChange={(event) => setExamForm({ ...examForm, status: event.target.value })}>{["DRAFT", "OPEN", "MARKS_ENTRY", "UNDER_REVIEW"].map((status) => <option key={status}>{status}</option>)}</select>
        <textarea placeholder="Description" value={examForm.description} onChange={(event) => setExamForm({ ...examForm, description: event.target.value })} />
        <button type="submit">Create Exam</button>
      </form>
      <form className="workflow-panel" onSubmit={(event) => void createAssessment(event)}>
        <div><h4>Create Assessment</h4><p className="panel-copy">Attach a subject, class, teacher, weighting, and pass mark.</p></div>
        <select value={assessmentForm.examinationId} onChange={(event) => setAssessmentForm({ ...assessmentForm, examinationId: event.target.value })}><option value="">Select exam</option>{exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.name}</option>)}</select>
        <select value={assessmentForm.subjectId} onChange={(event) => setAssessmentForm({ ...assessmentForm, subjectId: event.target.value })}><option value="">Select subject</option>{config?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
        <select value={assessmentForm.classId} onChange={(event) => setAssessmentForm({ ...assessmentForm, classId: event.target.value, streamId: config?.classes.find((klass) => klass.id === event.target.value)?.streams[0]?.id ?? "" })}><option value="">Select class</option>{config?.classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}</select>
        <select value={assessmentForm.streamId} onChange={(event) => setAssessmentForm({ ...assessmentForm, streamId: event.target.value })}><option value="">All streams</option>{config?.classes.find((klass) => klass.id === assessmentForm.classId)?.streams.map((stream) => <option key={stream.id} value={stream.id}>{stream.name}</option>)}</select>
        <select value={assessmentForm.teacherId} onChange={(event) => setAssessmentForm({ ...assessmentForm, teacherId: event.target.value })}><option value="">No teacher assigned</option>{config?.teachers?.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.staffId} - {teacher.firstName} {teacher.lastName}</option>)}</select>
        <input placeholder="Assessment name" value={assessmentForm.name} onChange={(event) => setAssessmentForm({ ...assessmentForm, name: event.target.value })} required />
        <div className="three-field-row"><input type="number" placeholder="Max" value={assessmentForm.maxScore} onChange={(event) => setAssessmentForm({ ...assessmentForm, maxScore: event.target.value })} /><input type="number" placeholder="Weight" value={assessmentForm.weight} onChange={(event) => setAssessmentForm({ ...assessmentForm, weight: event.target.value })} /><input type="number" placeholder="Pass" value={assessmentForm.passMark} onChange={(event) => setAssessmentForm({ ...assessmentForm, passMark: event.target.value })} /></div>
        <button type="submit">Create Assessment</button>
      </form>
    </div>}
    <DataTable label="Examinations"><thead><tr><th>Exam</th><th>Type</th><th>Status</th><th>Window</th><th>Assessments</th></tr></thead><tbody>
      {exams.map((exam) => <tr key={exam.id}><td>{exam.name}</td><td>{exam.examinationType ?? "-"}</td><td><span className="pill">{exam.status ?? "-"}</span></td><td>{dateOnly(exam.startsAt)} - {dateOnly(exam.endsAt)}</td><td>{exam.assessments?.length ?? 0}</td></tr>)}
      {exams.length === 0 && <tr><td colSpan={5} className="empty">No examinations created yet.</td></tr>}
    </tbody></DataTable>
    <DataTable label={canEnterMarks && !canManageAcademics ? "My assessment queue" : "Assessments"}><thead><tr><th>Assessment</th><th>Subject</th><th>Status</th><th>Marks</th><th>Action</th></tr></thead><tbody>
      {assessments.map((item) => {
        const canOpenRoster = canEnterMarks && assessmentOpenForMarks(item.status);
        return <tr key={item.id} className={item.id === selectedAssessmentId ? "selected-row" : undefined}><td>{item.name}<br /><small>{item.examination?.name ?? "-"}</small></td><td>{item.subject?.name ?? "-"}</td><td><span className="pill">{item.status ?? "-"}</span></td><td>{item.marks?.length ?? 0}</td><td className="row-actions">{canEnterMarks ? <button type="button" className="ghost" disabled={!canOpenRoster} onClick={() => void chooseMarksAssessment(item.id)}>{canOpenRoster ? "Open Roster" : "Closed"}</button> : canReviewMarks && item.status === "SUBMITTED" ? <><button type="button" onClick={() => void decideAssessment(item.id, "APPROVED")}>Approve</button><button className="ghost" type="button" onClick={() => void decideAssessment(item.id, "RETURNED")}>Return</button><button className="ghost" type="button" onClick={() => void decideAssessment(item.id, "PUBLISHED")}>Publish</button></> : "-"}</td></tr>;
      })}
      {assessments.length === 0 && <tr><td colSpan={5} className="empty">No assessments created yet.</td></tr>}
    </tbody></DataTable>
    <DataTable label="Report cards"><thead><tr><th>Student</th><th>Grade</th><th>Average</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {cards.slice(0, 20).map((card) => <tr key={card.id}><td>{card.student?.firstName ?? ""} {card.student?.lastName ?? ""}</td><td>{card.grade}</td><td>{String(card.averageScore)}</td><td><span className="pill">{card.status}</span></td><td className="row-actions"><button type="button" className="ghost no-print" onClick={() => void downloadAuthenticatedPdf(apiBaseUrl, `/academics/report-cards/${card.id}/pdf`, session.accessToken, `report-card-${card.student?.admissionNo ?? card.id}.pdf`).catch((error) => setMessage(userMessage(error, "Could not download report card PDF.")))}>PDF</button>{canPublishReports && card.status === "PREPARED" && <button type="button" onClick={() => void publishReport(card.id)}>Approve & Publish</button>}</td></tr>)}
      {cards.length === 0 && <tr><td colSpan={5} className="empty">No report cards to display.</td></tr>}
    </tbody></DataTable>
  </section>;
}

export function TimetableAdminView({ api, config, scope, session, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; config: SchoolConfig | null; scope: WorkspaceScopeSummary | null; session: Session; setMessage: (message: string) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ classId: "", streamId: "", subjectId: "", teacherId: "", room: "", dayOfWeek: "1", periodNumber: "1", startsAt: "08:00", endsAt: "08:40" });
  const [filters, setFilters] = useState({ classId: "", teacherId: "", dayOfWeek: "" });
  const [mode, setMode] = useState<"grid" | "list">("grid");
  async function load() { setRows(asArray<any>(await api("/timetable"))); }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Timetable unavailable."))); }, []);
  useEffect(() => {
    if (!config) return;
    setForm((current) => ({
      ...current,
      classId: current.classId || config.classes[0]?.id || "",
      streamId: current.streamId || config.classes[0]?.streams[0]?.id || "",
      subjectId: current.subjectId || config.subjects[0]?.id || "",
      teacherId: current.teacherId || config.teachers?.[0]?.id || ""
    }));
  }, [config]);
  async function createEntry(event: React.FormEvent) {
    event.preventDefault();
    if (clientTimetableConflict) {
      setMessage(clientTimetableConflict);
      return;
    }
    await api("/timetable", {
      method: "POST",
      body: JSON.stringify({
        academicYearId: config?.school.currentAcademicYearId,
        termId: config?.school.currentTermId,
        classId: form.classId,
        streamId: form.streamId || null,
        subjectId: form.subjectId,
        teacherId: form.teacherId,
        room: form.room || null,
        dayOfWeek: Number(form.dayOfWeek),
        periodNumber: Number(form.periodNumber),
        startsAt: form.startsAt,
        endsAt: form.endsAt
      })
    });
    setMessage("Timetable entry created.");
    await load();
  }
  const subjects = new Map((config?.subjects ?? []).map((subject) => [subject.id, subject.name]));
  const teachers = new Map((config?.teachers ?? []).map((teacher) => [teacher.id, `${teacher.staffId} - ${teacher.firstName} ${teacher.lastName}`]));
  const classes = new Map((config?.classes ?? []).map((klass) => [klass.id, klass.name]));
  const streams = new Map((config?.classes ?? []).flatMap((klass) => klass.streams.map((stream) => [stream.id, stream.name])));
  const currentClass = config?.classes.find((klass) => klass.id === form.classId);
  const filteredRows = rows.filter((row) =>
    (!filters.classId || row.classId === filters.classId) &&
    (!filters.teacherId || row.teacherId === filters.teacherId) &&
    (!filters.dayOfWeek || String(row.dayOfWeek) === filters.dayOfWeek)
  );
  const clientTimetableConflict = timetableConflictMessage(rows, form);
  const canManageTimetable = session.user.permissions.includes(PermissionKey.TimetableManage);
  const days = [1, 2, 3, 4, 5, 6, 7];
  return <section className="operation-panel wide-panel">
    <div className="section-heading"><h3>Timetable</h3><div className="row-actions"><button type="button" className="ghost no-print" onClick={printPage}>Print</button><button type="button" onClick={() => void load()}>Refresh</button></div></div>
    {scope && <WorkspaceScopePanel summary={scope} />}
    <div className="timetable-command">
      <div>
        <p className="eyebrow">Weekly planning</p>
        <h3>Class and Teacher Timetable</h3>
        <p>Create lessons for the current term, then scan by day, class, teacher, or room before publishing the demo schedule.</p>
      </div>
      <div className="timetable-mode-toggle" role="group" aria-label="Timetable view mode">
        <button type="button" className={mode === "grid" ? "active" : "ghost"} onClick={() => setMode("grid")}>Grid</button>
        <button type="button" className={mode === "list" ? "active" : "ghost"} onClick={() => setMode("list")}>List</button>
      </div>
    </div>
    <div className="timetable-filters no-print">
      <label>Class<select value={filters.classId} onChange={(event) => setFilters({ ...filters, classId: event.target.value })}><option value="">All classes</option>{config?.classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}</select></label>
      <label>Teacher<select value={filters.teacherId} onChange={(event) => setFilters({ ...filters, teacherId: event.target.value })}><option value="">All teachers</option>{config?.teachers?.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.staffId} - {teacher.firstName} {teacher.lastName}</option>)}</select></label>
      <label>Day<select value={filters.dayOfWeek} onChange={(event) => setFilters({ ...filters, dayOfWeek: event.target.value })}><option value="">All days</option>{days.map((day) => <option key={day} value={String(day)}>{weekdayLabel(day)}</option>)}</select></label>
    </div>
    {canManageTimetable ? <form className="workflow-form" onSubmit={(event) => void createEntry(event)}>
      <label>Class<select value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value, streamId: config?.classes.find((klass) => klass.id === event.target.value)?.streams[0]?.id ?? "" })}><option value="">Class</option>{config?.classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}</select></label>
      <label>Stream<select value={form.streamId} onChange={(event) => setForm({ ...form, streamId: event.target.value })}><option value="">All streams</option>{currentClass?.streams.map((stream) => <option key={stream.id} value={stream.id}>{stream.name}</option>)}</select></label>
      <label>Subject<select value={form.subjectId} onChange={(event) => setForm({ ...form, subjectId: event.target.value })}><option value="">Subject</option>{config?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
      <label>Teacher<select value={form.teacherId} onChange={(event) => setForm({ ...form, teacherId: event.target.value })}><option value="">Teacher</option>{config?.teachers?.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.staffId} - {teacher.firstName} {teacher.lastName}</option>)}</select></label>
      <label>Day<select value={form.dayOfWeek} onChange={(event) => setForm({ ...form, dayOfWeek: event.target.value })}>{days.map((day) => <option key={day} value={String(day)}>{weekdayLabel(day)}</option>)}</select></label>
      <label>Period<input type="number" min="1" placeholder="Period" value={form.periodNumber} onChange={(event) => setForm({ ...form, periodNumber: event.target.value })} /></label>
      <label>Starts<input type="time" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} /></label>
      <label>Ends<input type="time" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} /></label>
      <label>Room<input placeholder="Room" value={form.room} onChange={(event) => setForm({ ...form, room: event.target.value })} /></label>
      <button type="submit" disabled={Boolean(clientTimetableConflict)}>Add Lesson</button>
    </form> : <p className="panel-copy">You can review timetable entries. Lesson creation is available to staff with timetable management permission.</p>}
    {canManageTimetable && clientTimetableConflict && <p className="setup-warning">Conflict warning: {clientTimetableConflict}</p>}
    {mode === "grid" ? (
      <div className="weekly-timetable">
        {days.map((day) => {
          const dayRows = filteredRows.filter((row) => Number(row.dayOfWeek) === day).sort((left, right) => Number(left.periodNumber) - Number(right.periodNumber));
          return <article key={day} className="timetable-day-card"><h4>{weekdayLabel(day)}</h4>{dayRows.length === 0 ? <p>No lessons scheduled.</p> : dayRows.map((row) => <div key={row.id} className="lesson-card"><span>Period {row.periodNumber} - {row.startsAt}-{row.endsAt}</span><strong>{subjects.get(row.subjectId) ?? "Subject not found"}</strong><small>{classes.get(row.classId) ?? "Class not found"}{row.streamId ? ` - ${streams.get(row.streamId) ?? "Stream"}` : ""}</small><small>{teachers.get(row.teacherId) ?? "Teacher not found"}{row.room ? ` - ${row.room}` : ""}</small></div>)}</article>;
        })}
      </div>
    ) : (
      <DataTable label="Timetable entries"><thead><tr><th scope="col">Day</th><th scope="col">Period</th><th scope="col">Class</th><th scope="col">Subject</th><th scope="col">Teacher</th><th scope="col">Time</th><th scope="col">Room</th></tr></thead><tbody>
        {filteredRows.map((row) => <tr key={row.id}><td>{weekdayLabel(row.dayOfWeek)}</td><td>{row.periodNumber}</td><td>{classes.get(row.classId) ?? "Class not found"}</td><td>{subjects.get(row.subjectId) ?? "Subject not found"}</td><td>{teachers.get(row.teacherId) ?? "Teacher not found"}</td><td>{row.startsAt}-{row.endsAt}</td><td>{row.room ?? "Not assigned"}</td></tr>)}
        {filteredRows.length === 0 && <tr><td colSpan={7} className="empty">No timetable entries match this view.</td></tr>}
      </tbody></DataTable>
    )}
  </section>;
}
