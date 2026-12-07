import { Empty, Heading } from "@/components/ui/common";
import { Button } from "@/components/ui/button";
import {
  staffAssessmentSheets,
  studentAssessmentSheets,
  type AssessmentRow,
  type StudentSheet,
} from "@/services/assessment-sheets";
import type { Actor } from "@/types/session";

function mark(value: number | "NA" | null, maximum: number | null) {
  const printed = value ?? "—";
  return maximum === null ? String(printed) : `${printed} / ${maximum}`;
}
function attendance(row: AssessmentRow) {
  if (row.absent) return "Ab";
  const percent = row.attendancePercent === null ? "—" : `${row.attendancePercent}%`;
  return row.held === null ? percent : `${percent} (${row.attended}/${row.held})`;
}
function Breakdown({ sheet, row }: { sheet: StudentSheet; row: AssessmentRow }) {
  if (!row.summary && !sheet.activities.length) return null;
  return (
    <details>
      <summary>Assessment breakdown</summary>
      {row.summary && (
        <p className="list-item">
          Attendance: {mark(row.summary.attendance, sheet.summaryMaxima?.attendance ?? null)} ·
          {" "}Assessments: {mark(row.summary.assessments, sheet.summaryMaxima?.assessments ?? null)} ·
          {" "}Assignments: {mark(row.summary.assignments, sheet.summaryMaxima?.assignments ?? null)}
        </p>
      )}
      <dl>
        {sheet.activities.map((activity, index) => {
          const score = row.scores[index];
          return (
            <div className="list-item" key={index}>
              <dt>{activity.group} · {activity.name}</dt>
              <dd>
                {mark(score.notation ?? score.score, activity.maximum)}
                {score.percent !== null && ` · WT ${score.percent}%`}
                {activity.weightPercent !== null && ` · Weightage ${activity.weightPercent}%`}
              </dd>
            </div>
          );
        })}
      </dl>
      <small>NA is printed on the sheet. A dash means the field was blank.</small>
    </details>
  );
}
function SheetHeading({ sheet, table = false }: { sheet: StudentSheet; table?: boolean }) {
  return (
    <header className={table ? "sheet-heading" : undefined}>
      <div className="eyebrow">{[sheet.term, sheet.className, sheet.courseCode].filter(Boolean).join(" / ")}</div>
      <h2>{sheet.courseName ?? sheet.courseCode ?? "Unidentified course"}</h2>
      <small>{sheet.source}{sheet.ltpCredits && ` · L-T-P Credits: ${sheet.ltpCredits}`}</small>
    </header>
  );
}
export async function StudentInternalMarks({ actor }: { actor: Actor }) {
  const sheets = await studentAssessmentSheets(actor);
  return (
    <>
      <Heading kicker="STUDENT / ACADEMIC RECORD" title="Internal marks"
        description="Your attendance and internal marks as reported by the college." />
      <div className="stack">
        {!sheets.length && <Empty title="No internal marks reported for your account" />}
        {sheets.map((sheet) => {
          const row = sheet.rows[0];
          return (
            <section className="panel stack" key={String(sheet._id)}>
              <SheetHeading sheet={sheet} />
              <div className="row between">
                <strong>Internal marks: {row.absent ? "Ab (absent)" : mark(row.total, sheet.maximum)}</strong>
                <span>Attendance: {attendance(row)}</span>
                <small>Sheet roll: {row.roll}</small>
              </div>
              <Breakdown sheet={sheet} row={row} />
            </section>
          );
        })}
      </div>
    </>
  );
}
export async function StaffInternalMarks({ actor, selected }: { actor: Actor; selected?: string }) {
  const { options, sheet } = await staffAssessmentSheets(actor, selected);
  return (
    <>
      <Heading kicker="ADMINISTRATION / ACADEMIC RECORD" title="Internal marks"
        description="College assessment sheets, in printed roll-number order." />
      {options.length > 0 && (
        <form className="toolbar sheet-toolbar" action="/admin/internal-marks" method="get">
          <label className="sheet-picker">
            Assessment sheet
            <select name="sheet" defaultValue={sheet ? String(sheet._id) : ""}>
              {!sheet && <option value="">Select a sheet</option>}
              {options.map((s) => (
                <option key={String(s._id)} value={String(s._id)}>
                  {s.courseCode ?? "Unidentified course"} · {s.term} · {s.className}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit">View sheet</Button>
        </form>
      )}
      {sheet ? (
        <section className="table-panel">
          <SheetHeading sheet={sheet} table />
          {!sheet.courseCode && <p className="sheet-note">Staff only. The source does not identify the course.</p>}
          <small className="sheet-summary">
            {sheet.rows.length} source rows
            {sheet.statistics && ` · Highest ${sheet.statistics.highest} · Lowest ${sheet.statistics.lowest} · Average ${sheet.statistics.average}`}
          </small>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Sheet roll</th><th scope="col">Student</th><th scope="col">Attendance</th>
                  <th scope="col">Marks{sheet.maximum !== null && ` / ${sheet.maximum}`}</th>
                  {sheet.activities.length > 0 && <th scope="col">Details</th>}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <tr key={row.roll}>
                    <td>{row.roll}</td><td>{row.sourceName}</td><td>{attendance(row)}</td>
                    <td>{row.absent ? "Ab" : row.total ?? "—"}</td>
                    {sheet.activities.length > 0 && <td><Breakdown sheet={sheet} row={row} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : <Empty title={options.length ? "Select an assessment sheet" : "No assessment sheets imported"} />}
    </>
  );
}
