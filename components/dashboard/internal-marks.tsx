import { Badge, Empty, Heading } from "@/components/ui/common";
import { Button } from "@/components/ui/button";
import { AssessmentDetails } from "@/components/dashboard/assessment-details";
import {
  staffAssessmentSheets,
  studentAssessmentSheets,
  type AssessmentRow,
  type StudentSheet,
} from "@/services/assessment-sheets";
import type { Actor } from "@/types/session";

type StaffSheet = StudentSheet & {
  statistics: { highest: number; lowest: number; average: number } | null;
};

function mark(value: number | "NA" | null, maximum: number | null) {
  const printed = value ?? "—";
  return maximum === null ? String(printed) : `${printed} / ${maximum}`;
}
function attendance(row: AssessmentRow) {
  if (row.absent) return "Ab";
  const percent = row.attendancePercent === null ? "—" : `${row.attendancePercent}%`;
  return row.held === null ? percent : `${percent} (${row.attended}/${row.held})`;
}
function Score({ sheet, row }: { sheet: StudentSheet; row: AssessmentRow }) {
  if (row.absent) return <Badge tone="warn">Ab</Badge>;
  return (
    <span className="score">
      <strong>{row.total ?? "—"}</strong>
      {sheet.maximum !== null && <small> / {sheet.maximum}</small>}
    </span>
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
function detailsFor(sheet: StudentSheet, row: AssessmentRow) {
  return {
    name: row.sourceName,
    roll: row.roll,
    attendance: attendance(row),
    total: row.absent ? "Ab (absent)" : mark(row.total, sheet.maximum),
    summary: row.summary
      ? [
          { label: "Attendance", value: mark(row.summary.attendance, sheet.summaryMaxima?.attendance ?? null) },
          { label: "Assessments", value: mark(row.summary.assessments, sheet.summaryMaxima?.assessments ?? null) },
          { label: "Assignments", value: mark(row.summary.assignments, sheet.summaryMaxima?.assignments ?? null) },
        ]
      : null,
    activities: sheet.activities.map((activity, index) => {
      const score = row.scores[index];
      const weights = [
        score.percent !== null ? `WT ${score.percent}%` : null,
        activity.weightPercent !== null ? `Weightage ${activity.weightPercent}%` : null,
      ].filter(Boolean);
      return {
        label: `${activity.group} · ${activity.name}`,
        score: mark(score.notation ?? score.score, activity.maximum),
        weight: weights.join(" · "),
      };
    }),
  };
}
function Breakdown({ sheet, row }: { sheet: StudentSheet; row: AssessmentRow }) {
  if (!row.summary && !sheet.activities.length) return null;
  const { summary, activities } = detailsFor(sheet, row);
  return (
    <details className="breakdown">
      <summary>Assessment breakdown</summary>
      <dl>
        {summary?.map((item) => (
          <div className="list-item" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
        {activities.map((activity, index) => (
          <div className="list-item" key={index}>
            <dt>{activity.label}</dt>
            <dd>{[activity.score, activity.weight].filter(Boolean).join(" · ")}</dd>
          </div>
        ))}
      </dl>
      <small>NA is printed on the sheet. A dash means the field was blank.</small>
    </details>
  );
}
function SheetFacts({ sheet }: { sheet: StaffSheet }) {
  const facts: { label: string; value: number }[] = [
    { label: "Source rows", value: sheet.rows.length },
    { label: "Marks recorded", value: sheet.rows.filter((row) => row.total !== null).length },
    { label: "Absent", value: sheet.rows.filter((row) => row.absent).length },
  ];
  if (sheet.statistics) {
    facts.push(
      { label: "Highest", value: sheet.statistics.highest },
      { label: "Lowest", value: sheet.statistics.lowest },
      { label: "Average", value: sheet.statistics.average },
    );
  }
  return (
    <dl className="sheet-facts">
      {facts.map((fact) => (
        <div key={fact.label} className="liquid-glass">
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
export async function StudentInternalMarks({ actor }: { actor: Actor }) {
  const sheets = await studentAssessmentSheets(actor);
  return (
    <>
      <Heading kicker="STUDENT / ACADEMIC RECORD" title="Internal marks"
        description="Your attendance and internal marks as reported by the college.">
        <span className="tag"><i /> Only your row</span>
      </Heading>
      {!sheets.length ? <section className="panel"><Empty title="No internal marks reported for your account" /></section> : (
        <div className="sheet-cards">
          {sheets.map((sheet) => {
            const row = sheet.rows[0];
            return (
              <section className="panel sheet-card" key={String(sheet._id)}>
                <SheetHeading sheet={sheet} />
                <p className="sheet-mark">
                  Internal marks: <strong>{row.absent ? "Ab (absent)" : mark(row.total, sheet.maximum)}</strong>
                </p>
                <div className="sheet-card-meta">
                  <span className="badge">Attendance: {attendance(row)}</span>
                  <span className="badge">Sheet roll: {row.roll}</span>
                </div>
                <Breakdown sheet={sheet} row={row} />
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
export async function StaffInternalMarks({ actor, selected }: { actor: Actor; selected?: string }) {
  const { options, sheet } = await staffAssessmentSheets(actor, selected);
  const hasBreakdown = sheet ? sheet.activities.length > 0 || sheet.rows.some((row) => row.summary) : false;
  return (
    <>
      <Heading kicker="ADMINISTRATION / ACADEMIC RECORD" title="Internal marks"
        description="College assessment sheets, in printed roll-number order.">
        <span className="tag"><i /> Read-only source</span>
      </Heading>
      {options.length > 0 && (
        <section className="panel sheet-controls">
          <div className="sheet-controls-head">
            <h2>Choose a sheet</h2>
            <small>{options.length} available</small>
          </div>
          <form className="toolbar sheet-toolbar" action="/admin/internal-marks" method="get">
            <label className="sheet-picker">
              <span id="sheet-picker-label">Assessment sheet</span>
              <select name="sheet" aria-labelledby="sheet-picker-label" defaultValue={sheet ? String(sheet._id) : ""}>
                {!sheet && <option value="">Select a sheet</option>}
                {options.map((s) => (
                  <option key={String(s._id)} value={String(s._id)}>
                    {[s.courseCode, s.courseName].filter(Boolean).join(" — ") || "Unidentified course"} · {s.term} · {s.className}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit">View sheet</Button>
          </form>
        </section>
      )}
      {sheet ? (
        <section className="table-panel">
          <SheetHeading sheet={sheet} table />
          {!sheet.courseCode && <p className="sheet-note">Staff only. The source does not identify the course.</p>}
          <SheetFacts sheet={sheet} />
          <div className="table-wrap sheet-table-wrap" role="region" aria-label="Student rows in printed roll order" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col" className="col-roll">Sheet roll</th>
                  <th scope="col">Student</th>
                  <th scope="col">Attendance</th>
                  <th scope="col" className="num">Marks</th>
                  {hasBreakdown && <th scope="col" className="col-details">Details</th>}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((row) => (
                  <tr key={row.roll}>
                    <td className="col-roll"><span className="roll-number">{row.roll}</span></td>
                    <td><strong className="student-name">{row.sourceName}</strong></td>
                    <td>{row.absent ? <Badge tone="warn">Ab</Badge> : <span className="attendance-cell">{attendance(row)}</span>}</td>
                    <td className="num"><Score sheet={sheet} row={row} /></td>
                    {hasBreakdown && (
                      <td className="col-details">
                        {(sheet.activities.length > 0 || row.summary) && <AssessmentDetails {...detailsFor(sheet, row)} />}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="sheet-foot">
            <span>Printed roll order</span>
            <span>{hasBreakdown ? "View opens the assessment breakdown" : "Totals as printed on the source"}</span>
          </footer>
        </section>
      ) : <section className="panel"><Empty title={options.length ? "Select an assessment sheet" : "No assessment sheets imported"} /></section>}
    </>
  );
}
