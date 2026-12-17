import React, { useEffect, useState } from "react";
import type { SchoolConfig, WorkspaceScopeSummary } from "../types.js";
import { dateOnly, gradeBoundaryOverlaps, sameText, setupDuplicateSummary, withIsoDates } from "../helpers.js";
import { userMessage } from "../ui.js";
import { ConfigList } from "../components/DataTable.js";

export function SetupCommandPanel({ config, scope }: { config: SchoolConfig; scope: WorkspaceScopeSummary | null }) {
  const duplicateSummary = setupDuplicateSummary(config);
  const bandCounts = [
    { label: "Lower S1-S2", count: config.classes.filter((klass) => klass.level >= 1 && klass.level <= 2).length },
    { label: "Middle S3-S4", count: config.classes.filter((klass) => klass.level >= 3 && klass.level <= 4).length },
    { label: "Upper S5-S6", count: config.classes.filter((klass) => klass.level >= 5 && klass.level <= 6).length }
  ];
  return (
    <section className="setup-command-panel wide-panel">
      <div>
        <p className="eyebrow">Academic setup control</p>
        <h3>{scope?.title ?? "Whole School Setup"}</h3>
        <p>{scope?.description ?? "Manage the academic structure, class streams, subjects, teacher allocations, class teachers, and grading boundaries."}</p>
      </div>
      <div className="setup-command-cards">
        {bandCounts.map((band) => <span key={band.label}><strong>{band.count}</strong>{band.label}</span>)}
        <span><strong>{config.subjects.length}</strong>Subjects</span>
        <span><strong>{config.teacherSubjectAssignments?.length ?? 0}</strong>Subject allocations</span>
        <span><strong>{config.classTeacherAssignments?.length ?? 0}</strong>Class teachers</span>
      </div>
      {duplicateSummary.length > 0 ? (
        <div className="setup-warning setup-wide-warning">{duplicateSummary.join(" ")}</div>
      ) : (
        <div className="setup-ok setup-wide-warning">No obvious duplicate setup records found in the current workspace view.</div>
      )}
    </section>
  );
}

export function SchoolConfigView({ config, scope, api, refreshAll, setMessage }: { config: SchoolConfig | null; scope: WorkspaceScopeSummary | null; api: (path: string, init?: RequestInit) => Promise<any>; refreshAll: () => Promise<void>; setMessage: (message: string) => void }) {
  const [profile, setProfile] = useState({ name: "", code: "", phone: "", email: "", address: "", admissionNumberPrefix: "AET" });
  const [academicYear, setAcademicYear] = useState({ name: "", startsAt: "2026-01-01", endsAt: "2026-12-31", isActive: true });
  const [term, setTerm] = useState({ academicYearId: "", name: "Term 1", startsAt: "2026-01-01", endsAt: "2026-04-30", isCurrent: true });
  const [classForm, setClassForm] = useState({ name: "", level: "1" });
  const [stream, setStream] = useState({ classId: "", name: "" });
  const [subject, setSubject] = useState({ code: "", name: "" });
  const [subjectAssignment, setSubjectAssignment] = useState({ teacherId: "", subjectId: "", classId: "", streamId: "" });
  const [classTeacherAssignment, setClassTeacherAssignment] = useState({ teacherId: "", classId: "", streamId: "", academicYearId: "", termId: "" });
  const [boundary, setBoundary] = useState({ grade: "", minScore: "0", maxScore: "100", remark: "" });

  useEffect(() => {
    if (!config) return;
    setProfile({
      name: config.school.name ?? "",
      code: config.school.code ?? "",
      phone: config.school.phone ?? "",
      email: config.school.email ?? "",
      address: config.school.address ?? "",
      admissionNumberPrefix: config.school.admissionNumberPrefix ?? "AET"
    });
    setTerm((current) => ({ ...current, academicYearId: current.academicYearId || config.school.currentAcademicYearId || config.academicYears[0]?.id || "" }));
    setStream((current) => ({ ...current, classId: current.classId || config.classes[0]?.id || "" }));
    setSubjectAssignment((current) => ({
      ...current,
      teacherId: current.teacherId || config.teachers?.[0]?.id || "",
      subjectId: current.subjectId || config.subjects[0]?.id || "",
      classId: current.classId || config.classes[0]?.id || "",
      streamId: current.streamId || config.classes[0]?.streams[0]?.id || ""
    }));
    setClassTeacherAssignment((current) => ({
      ...current,
      teacherId: current.teacherId || config.teachers?.[0]?.id || "",
      classId: current.classId || config.classes[0]?.id || "",
      streamId: current.streamId || config.classes[0]?.streams[0]?.id || "",
      academicYearId: current.academicYearId || config.school.currentAcademicYearId || config.academicYears[0]?.id || "",
      termId: current.termId || config.school.currentTermId || config.academicYears[0]?.terms[0]?.id || ""
    }));
  }, [config]);

  async function submit(path: string, body: Record<string, unknown>, success: string) {
    try {
      await api(path, { method: path === "/school-config/profile" ? "PUT" : "POST", body: JSON.stringify(withIsoDates(body)) });
      setMessage(success);
      await refreshAll();
    } catch (error) {
      setMessage(userMessage(error, "Configuration update failed."));
    }
  }

  if (!config) {
    return <div className="empty-state"><h3>Configuration unavailable</h3><p>Start the API to manage school setup records.</p></div>;
  }

  const classDuplicate = config.classes.some((item) => sameText(item.name, classForm.name));
  const selectedStreamClass = config.classes.find((item) => item.id === stream.classId);
  const streamDuplicate = Boolean(selectedStreamClass?.streams.some((item) => sameText(item.name, stream.name)));
  const subjectDuplicate = config.subjects.some((item) => sameText(item.code, subject.code) || sameText(item.name, subject.name));
  const subjectAssignmentDuplicate = (config.teacherSubjectAssignments ?? []).some((item) =>
    item.teacherId === subjectAssignment.teacherId &&
    item.subjectId === subjectAssignment.subjectId &&
    item.classId === subjectAssignment.classId &&
    (item.streamId ?? "") === (subjectAssignment.streamId || "")
  );
  const classTeacherDuplicate = (config.classTeacherAssignments ?? []).some((item) =>
    item.teacherId === classTeacherAssignment.teacherId &&
    item.classId === classTeacherAssignment.classId &&
    (item.streamId ?? "") === (classTeacherAssignment.streamId || "") &&
    item.academicYearId === classTeacherAssignment.academicYearId
  );
  const gradeBoundaryConflict = gradeBoundaryOverlaps(config.gradeBoundaries, Number(boundary.minScore), Number(boundary.maxScore), boundary.grade);

  function guardedSubmit(event: React.FormEvent, blocked: boolean, warning: string, path: string, body: Record<string, unknown>, success: string) {
    event.preventDefault();
    if (blocked) {
      setMessage(warning);
      return;
    }
    void submit(path, body, success);
  }

  return (
    <section className="setup-grid">
      <SetupCommandPanel config={config} scope={scope} />
      <form className="setup-panel wide-panel" onSubmit={(event) => { event.preventDefault(); void submit("/school-config/profile", profile, "School profile updated."); }}>
        <div className="section-heading"><h3>School Profile</h3><button type="submit">Save</button></div>
        <div className="setup-form profile-form">
          <label>Name<input required value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
          <label>Code<input required value={profile.code} onChange={(event) => setProfile({ ...profile, code: event.target.value })} /></label>
          <label>Phone<input value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label>
          <label>Email<input type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} /></label>
          <label>Admission prefix<input value={profile.admissionNumberPrefix} onChange={(event) => setProfile({ ...profile, admissionNumberPrefix: event.target.value })} /></label>
          <label className="wide">Address<textarea value={profile.address} onChange={(event) => setProfile({ ...profile, address: event.target.value })} /></label>
        </div>
      </form>

      <form className="setup-panel" onSubmit={(event) => { event.preventDefault(); void submit("/school-config/academic-years", academicYear, "Academic year created."); }}>
        <div className="section-heading"><h3>Academic Years</h3><button type="submit">Add</button></div>
        <div className="setup-form">
          <label>Name<input required value={academicYear.name} onChange={(event) => setAcademicYear({ ...academicYear, name: event.target.value })} placeholder="2027" /></label>
          <label>Starts<input type="date" value={academicYear.startsAt} onChange={(event) => setAcademicYear({ ...academicYear, startsAt: event.target.value })} /></label>
          <label>Ends<input type="date" value={academicYear.endsAt} onChange={(event) => setAcademicYear({ ...academicYear, endsAt: event.target.value })} /></label>
          <label className="check-row"><input type="checkbox" checked={academicYear.isActive} onChange={(event) => setAcademicYear({ ...academicYear, isActive: event.target.checked })} /> Active year</label>
        </div>
        <ConfigList items={config.academicYears.map((item) => `${item.name}${item.isActive ? " active" : ""}`)} />
      </form>

      <form className="setup-panel" onSubmit={(event) => { event.preventDefault(); void submit("/school-config/terms", term, "Term created."); }}>
        <div className="section-heading"><h3>Terms</h3><button type="submit">Add</button></div>
        <div className="setup-form">
          <label>Academic year<select value={term.academicYearId} onChange={(event) => setTerm({ ...term, academicYearId: event.target.value })}>{config.academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
          <label>Name<input required value={term.name} onChange={(event) => setTerm({ ...term, name: event.target.value })} /></label>
          <label>Starts<input type="date" value={term.startsAt} onChange={(event) => setTerm({ ...term, startsAt: event.target.value })} /></label>
          <label>Ends<input type="date" value={term.endsAt} onChange={(event) => setTerm({ ...term, endsAt: event.target.value })} /></label>
          <label className="check-row"><input type="checkbox" checked={term.isCurrent} onChange={(event) => setTerm({ ...term, isCurrent: event.target.checked })} /> Current term</label>
        </div>
        <ConfigList items={config.academicYears.flatMap((year) => year.terms.map((item) => `${year.name}: ${item.name}${item.isCurrent ? " current" : ""}`))} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, classDuplicate, "That class already exists in this school setup.", "/school-config/classes", { name: classForm.name, level: Number(classForm.level) }, "Class created.")}>
        <div className="section-heading"><h3>Classes</h3><button type="submit" disabled={classDuplicate}>Add</button></div>
        <div className="setup-form two-col">
          <label>Name<input required value={classForm.name} onChange={(event) => setClassForm({ ...classForm, name: event.target.value })} /></label>
          <label>Level<input required type="number" min="1" value={classForm.level} onChange={(event) => setClassForm({ ...classForm, level: event.target.value })} /></label>
        </div>
        {classDuplicate && <p className="setup-warning">This class name already exists. Use the existing class or choose a different name.</p>}
        <ConfigList items={config.classes.map((item) => `${item.name} (${item.streams.length} streams)`)} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, streamDuplicate, "That stream already exists for the selected class.", "/school-config/streams", stream, "Stream created.")}>
        <div className="section-heading"><h3>Streams</h3><button type="submit" disabled={streamDuplicate}>Add</button></div>
        <div className="setup-form two-col">
          <label>Class<select value={stream.classId} onChange={(event) => setStream({ ...stream, classId: event.target.value })}>{config.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Name<input required value={stream.name} onChange={(event) => setStream({ ...stream, name: event.target.value })} /></label>
        </div>
        {streamDuplicate && <p className="setup-warning">This stream already exists for {selectedStreamClass?.name ?? "the selected class"}.</p>}
        <ConfigList items={config.classes.flatMap((item) => item.streams.map((streamItem) => `${item.name}: ${streamItem.name}`))} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, subjectDuplicate, "That subject code or name already exists.", "/school-config/subjects", subject, "Subject created.")}>
        <div className="section-heading"><h3>Subjects</h3><button type="submit" disabled={subjectDuplicate}>Add</button></div>
        <div className="setup-form two-col">
          <label>Code<input required value={subject.code} onChange={(event) => setSubject({ ...subject, code: event.target.value.toUpperCase() })} /></label>
          <label>Name<input required value={subject.name} onChange={(event) => setSubject({ ...subject, name: event.target.value })} /></label>
        </div>
        {subjectDuplicate && <p className="setup-warning">Subject codes and names should be unique for clear timetable and marks workflows.</p>}
        <ConfigList items={config.subjects.map((item) => `${item.code} - ${item.name}`)} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, subjectAssignmentDuplicate, "This teacher already has that subject allocation.", "/school-config/teacher-subject-assignments", { ...subjectAssignment, streamId: subjectAssignment.streamId || null }, "Teacher subject allocation saved.")}>
        <div className="section-heading"><h3>Subject Allocation</h3><button type="submit" disabled={subjectAssignmentDuplicate}>Assign</button></div>
        <div className="setup-form">
          <label>Teacher<select value={subjectAssignment.teacherId} onChange={(event) => setSubjectAssignment({ ...subjectAssignment, teacherId: event.target.value })}>{config.teachers?.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>)}</select></label>
          <label>Subject<select value={subjectAssignment.subjectId} onChange={(event) => setSubjectAssignment({ ...subjectAssignment, subjectId: event.target.value })}>{config.subjects.map((item) => <option key={item.id} value={item.id}>{item.code} - {item.name}</option>)}</select></label>
          <label>Class<select value={subjectAssignment.classId} onChange={(event) => setSubjectAssignment({ ...subjectAssignment, classId: event.target.value, streamId: config.classes.find((item) => item.id === event.target.value)?.streams[0]?.id || "" })}>{config.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Stream<select value={subjectAssignment.streamId} onChange={(event) => setSubjectAssignment({ ...subjectAssignment, streamId: event.target.value })}><option value="">Whole class</option>{config.classes.find((item) => item.id === subjectAssignment.classId)?.streams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        </div>
        {subjectAssignmentDuplicate && <p className="setup-warning">This allocation already exists. Reassign only when the class, stream, subject, or teacher changes.</p>}
        <ConfigList items={(config.teacherSubjectAssignments ?? []).map((item) => `${item.teacher?.firstName ?? "Teacher"} ${item.teacher?.lastName ?? ""}: ${config.subjects.find((subject) => subject.id === item.subjectId)?.name ?? item.subjectId}`)} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, classTeacherDuplicate, "This class-teacher allocation already exists for the current academic year.", "/school-config/class-teacher-assignments", { ...classTeacherAssignment, streamId: classTeacherAssignment.streamId || null, termId: classTeacherAssignment.termId || null }, "Class teacher allocation saved.")}>
        <div className="section-heading"><h3>Class Teachers</h3><button type="submit" disabled={classTeacherDuplicate}>Assign</button></div>
        <div className="setup-form">
          <label>Teacher<select value={classTeacherAssignment.teacherId} onChange={(event) => setClassTeacherAssignment({ ...classTeacherAssignment, teacherId: event.target.value })}>{config.teachers?.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>)}</select></label>
          <label>Class<select value={classTeacherAssignment.classId} onChange={(event) => setClassTeacherAssignment({ ...classTeacherAssignment, classId: event.target.value, streamId: config.classes.find((item) => item.id === event.target.value)?.streams[0]?.id || "" })}>{config.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Stream<select value={classTeacherAssignment.streamId} onChange={(event) => setClassTeacherAssignment({ ...classTeacherAssignment, streamId: event.target.value })}><option value="">Whole class</option>{config.classes.find((item) => item.id === classTeacherAssignment.classId)?.streams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Academic year<select value={classTeacherAssignment.academicYearId} onChange={(event) => setClassTeacherAssignment({ ...classTeacherAssignment, academicYearId: event.target.value })}>{config.academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
          <label>Term<select value={classTeacherAssignment.termId} onChange={(event) => setClassTeacherAssignment({ ...classTeacherAssignment, termId: event.target.value })}><option value="">All terms</option>{config.academicYears.flatMap((year) => year.terms).map((termItem) => <option key={termItem.id} value={termItem.id}>{termItem.name}</option>)}</select></label>
        </div>
        {classTeacherDuplicate && <p className="setup-warning">This class teacher is already assigned for that class or stream in the selected academic year.</p>}
        <ConfigList items={(config.classTeacherAssignments ?? []).map((item) => `${item.teacher?.firstName ?? "Teacher"} ${item.teacher?.lastName ?? ""}: ${item.class?.name ?? item.classId}${item.stream ? ` ${item.stream.name}` : ""}`)} />
      </form>

      <form className="setup-panel" onSubmit={(event) => guardedSubmit(event, gradeBoundaryConflict, "That grade boundary overlaps an existing boundary.", "/school-config/grade-boundaries", { ...boundary, minScore: Number(boundary.minScore), maxScore: Number(boundary.maxScore) }, "Grade boundary created.")}>
        <div className="section-heading"><h3>Grade Boundaries</h3><button type="submit" disabled={gradeBoundaryConflict}>Add</button></div>
        <div className="setup-form two-col">
          <label>Grade<input required value={boundary.grade} onChange={(event) => setBoundary({ ...boundary, grade: event.target.value.toUpperCase() })} /></label>
          <label>Min<input type="number" value={boundary.minScore} onChange={(event) => setBoundary({ ...boundary, minScore: event.target.value })} /></label>
          <label>Max<input type="number" value={boundary.maxScore} onChange={(event) => setBoundary({ ...boundary, maxScore: event.target.value })} /></label>
          <label>Remark<input value={boundary.remark} onChange={(event) => setBoundary({ ...boundary, remark: event.target.value })} /></label>
        </div>
        {gradeBoundaryConflict && <p className="setup-warning">Grade score ranges should not overlap existing boundaries.</p>}
        <ConfigList items={config.gradeBoundaries.map((item) => `${item.grade}: ${item.minScore}-${item.maxScore}`)} />
      </form>
    </section>
  );
}
