"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { Course, Ledger, ResultView } from "@/types/academic";
import { api, query, message, useResource } from "@/lib/client";
import { dateLabel, human } from "@/lib/utils";
import { effective } from "@/lib/summary";
import { evaluate, semesterGpa, targetMarks } from "@/lib/calculations";
import { Badge, Empty, Heading, LoadError, Loading } from "@/components/ui/common";
import { Button } from "@/components/ui/button";
import { TermSelect, type Term } from "@/components/forms/student-marks";
import { Pages } from "@/components/tables/data-table";
import { PasswordForm } from "@/components/forms/login";
import { RecordForm, type Values } from "@/components/forms/fields";
import { Reports } from "./reports";
import { Stats } from "./overview";

export function ResultsPage({ mode }: { mode: "semesters" | "results" | "backlogs" }) {
  const [term, setTerm] = useState(""),
    terms = useResource<Term[]>("/api/student/semesters");
  const { data, error, refresh } = useResource<{
    courses: Course[];
    history: { id: string; name: string; credits: number; gpa: number | null }[];
    cgpa: number | null;
  }>("/api/student/results" + query({ semesterId: term }));
  const calendar = useResource<Ledger>(
    mode === "semesters" ? "/api/student/calculator" + query({ semesterId: term }) : null,
  );
  const courses =
    mode === "backlogs"
      ? data?.courses.filter((c) => c.results.some((r) => !r.isOfficial && r.resultStatus === "FAIL"))
      : data?.courses;
  return (
    <>
      <Heading
        kicker="STUDENT / ACADEMIC RECORD"
        title={mode === "results" ? "SGPA and CGPA" : human(mode)}
        description={
          mode === "backlogs"
            ? "Track possible backlogs and clearance across supplementary attempts."
            : "Browse assigned curricula, subject outcomes and credit-weighted estimates."
        }
      />
      <div className="toolbar">
        <TermSelect terms={terms.data ?? []} value={term} onChange={setTerm} />
      </div>
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className="stack">
          {mode !== "backlogs" && (
            <Stats
              items={[
                ["Estimated CGPA", data.cgpa, "Selected semesters"],
                [
                  "Counted credits",
                  data.history.reduce((n, s) => n + s.credits, 0),
                  "According to configured rules",
                ],
                ["Semesters", data.history.length, "With enrolled subjects"],
                ["Subjects", data.courses.length, "In selected scope"],
              ]}
            />
          )}
          {mode !== "backlogs" && (
            <section className="panel">
              <h2>Semester timeline</h2>
              {data.history.length ? (
                data.history.map((t) => (
                  <div className="list-item" key={t.id}>
                    <strong>{t.name}</strong>
                    <span>
                      {t.credits} counted credits · SGPA {t.gpa ?? "Pending"}
                    </span>
                  </div>
                ))
              ) : (
                <Empty title="No enrolled subjects" />
              )}
            </section>
          )}
          {courses?.length ? (
            courses.map((c) => {
              const result = effective(c);
              return (
                <section className="panel" key={c.id}>
                  <div className="row between">
                    <div>
                      <div className="eyebrow">
                        {c.policy.subjectCode} / {c.semester}
                      </div>
                      <h2>{c.policy.subjectName}</h2>
                    </div>
                    <Badge tone={result?.resultStatus === "PASS" ? "good" : "warn"}>
                      {mode === "backlogs"
                        ? result?.resultStatus === "PASS"
                          ? "CLEARED"
                          : "ACTIVE"
                        : (result?.resultStatus ?? "INCOMPLETE")}
                    </Badge>
                  </div>
                  <small>
                    {c.policy.credits} credits · {c.policy.schemeName} v{c.policy.version} ·{" "}
                    {c.policy.isVerified ? "Referenced curriculum" : "Unverified scheme"}
                  </small>
                  {c.results.length ? (
                    c.results.map((r) => <Attempt key={`${r.attemptNumber}-${r.isOfficial}`} r={r} />)
                  ) : (
                    <p className="list-item">Awaiting assessment results.</p>
                  )}
                </section>
              );
            })
          ) : (
            <Empty title={mode === "backlogs" ? "No backlogs identified" : "No subjects assigned"} />
          )}
          {mode === "semesters" && (
            <section className="panel">
              <h2>Examination calendar</h2>
              {calendar.data?.rows.some((r) => r.examDate || r.deadline) ? (
                calendar.data.rows
                  .filter((r) => r.examDate || r.deadline)
                  .sort((a, b) =>
                    (a.examDate ?? a.deadline ?? "").localeCompare(b.examDate ?? b.deadline ?? ""),
                  )
                  .map((r) => (
                    <div key={r.examinationId} className="list-item">
                      <strong>
                        {r.code} · {r.examinationName}
                      </strong>
                      <small>
                        Exam {dateLabel(r.examDate)} · Due {dateLabel(r.deadline)}
                      </small>
                    </div>
                  ))
              ) : (
                <Empty title="No scheduled dates" />
              )}
            </section>
          )}
          {mode === "results" && <Reports />}
        </div>
      )}
    </>
  );
}
function Attempt({ r }: { r: ResultView }) {
  return (
    <div className="list-item">
      <div>
        <strong>
          Attempt {r.attemptNumber} · {r.grade ?? "Pending"}
        </strong>
        <p>
          CIE {r.internalMarks ?? "—"} · ESE {r.externalMarks ?? "—"} · Points {r.gradePoint ?? "—"}
        </p>
        <small>
          {r.isOfficial
            ? `University record · ${r.sourceReference}`
            : r.allVerified
              ? "Estimate from verified marks"
              : "Unofficial estimate"}
          {r.clearedAt && ` · Cleared ${dateLabel(r.clearedAt)}`}
        </small>
      </div>
      <Badge>{r.resultStatus}</Badge>
    </div>
  );
}
export function Calculator() {
  const [term, setTerm] = useState(""),
    [subject, setSubject] = useState(""),
    terms = useResource<Term[]>("/api/student/semesters");
  const { data, error, refresh } = useResource<Ledger>(
    "/api/student/calculator" + query({ semesterId: term }),
  );
  const c = data?.courses.find((v) => v.id === subject) ?? data?.courses[0];
  return (
    <>
      <Heading
        kicker="PLANNING / WHAT-IF ANALYSIS"
        title="Target calculator"
        description="Explore possible outcomes without changing your academic records."
      />
      <div className="toolbar">
        <TermSelect
          terms={terms.data ?? []}
          value={term}
          onChange={(t) => {
            setTerm(t);
            setSubject("");
          }}
        />
        <label>
          Subject
          <select value={c?.id ?? ""} onChange={(e) => setSubject(e.target.value)}>
            {data?.courses.map((c) => (
              <option value={c.id} key={c.id}>
                {c.semester} · {c.policy.subjectName}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !data ? (
        <Loading />
      ) : !c ? (
        <Empty title="No subjects available" />
      ) : (
        <Scenario key={c.id} course={c} data={data} />
      )}
    </>
  );
}
function Scenario({ course: c, data }: { course: Course; data: Ledger }) {
  const pol = c.policy,
    ext = data.rows.filter((r) => r.enrollmentId === c.id && r.group === "EXTERNAL" && r.attemptNumber === 1);
  const [examId, setExamId] = useState(ext[0]?.examinationId ?? ""),
    e = ext.find((x) => x.examinationId === examId),
    [internal, setInternal] = useState(effective(c)?.internalMarks ?? 0),
    [other, setOther] = useState(0),
    [score, setScore] = useState(0),
    [grade, setGrade] = useState(pol.gradingScale[0].grade);
  if (!e)
    return (
      <Empty title="No external examination in this subject">
        This assessment structure has no semester-examination target.
      </Empty>
    );
  const target = targetMarks(pol, internal, grade, e, other),
    pass = targetMarks(pol, internal, null, e, other);
  const outcome = evaluate(pol, internal, other + (score / e.maximumMarks) * e.weightage);
  const gpa = semesterGpa(
    data.courses
      .filter((s) => s.semesterId === c.semesterId)
      .map((s) => ({
        credits: s.policy.credits,
        rules: s.policy.calculationRules,
        result: s.id === c.id ? outcome : effective(s),
      })),
  ).gpa;
  return (
    <div className="grid2">
      <section className="panel stack">
        <h2>Scenario inputs</h2>
        <label>
          Examination
          <select
            value={examId}
            onChange={(ev) => {
              setExamId(ev.target.value);
              setOther(0);
              setScore(0);
            }}
          >
            {ext.map((e) => (
              <option key={e.examinationId} value={e.examinationId}>
                {e.examinationName}
              </option>
            ))}
          </select>
        </label>
        <Range
          title="Existing scaled internal marks"
          maximum={pol.assessmentRules.internalMaximum}
          value={internal}
          change={setInternal}
        />
        {pol.assessmentRules.externalMaximum > e.weightage && (
          <Range
            title="Other external contributions (scaled)"
            maximum={pol.assessmentRules.externalMaximum - e.weightage}
            value={other}
            change={setOther}
          />
        )}
        <label>
          Target grade
          <select value={grade} onChange={(ev) => setGrade(ev.target.value)}>
            {pol.gradingScale.map((b) => (
              <option key={b.grade}>{b.grade}</option>
            ))}
          </select>
        </label>
        <Range
          title="Hypothetical exam marks"
          maximum={e.maximumMarks}
          value={score}
          change={setScore}
          step={e.allowDecimals ? 0.01 : 1}
        />
      </section>
      <section className="panel stack">
        <div className="eyebrow">LIVE ESTIMATE</div>
        <h2>Marks required</h2>
        <div className="metric-line">
          For grade {grade}
          <strong>
            {target.required ?? "Unreachable"} / {e.maximumMarks}
          </strong>
        </div>
        {target.reason && <p>{target.reason}</p>}
        <div className="metric-line">
          Minimum to pass<strong>{pass.required ?? "Unreachable"}</strong>
        </div>
        <div className="metric-line">
          Scenario grade<strong>{outcome.grade}</strong>
        </div>
        <div className="metric-line">
          Estimated semester GPA<strong>{gpa ?? "Incomplete"}</strong>
        </div>
        <small>
          {pol.schemeName} · {pol.isVerified ? "Referenced" : "Unverified"} ·{" "}
          {gpa === null
            ? "Other subject results are needed."
            : "Uses current outcomes in the other subjects."}
        </small>
      </section>
    </div>
  );
}
function Range({
  title,
  value,
  maximum,
  change,
  step = 0.01,
}: {
  title: string;
  value: number;
  maximum: number;
  change: (n: number) => void;
  step?: number;
}) {
  return (
    <div className="stack">
      <label>
        {title} / {maximum}
        <input
          type="number"
          min="0"
          max={maximum}
          step={step}
          value={value}
          onChange={(e) => change(Math.max(0, Math.min(maximum, Number(e.target.value))))}
        />
      </label>
      <input
        aria-label={`${title} slider`}
        type="range"
        min={0}
        max={maximum}
        step={step}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </div>
  );
}
export function Notices({ center = false }: { center?: boolean }) {
  const [pg, page] = useState(1);
  const { data, error, refresh } = useResource<{
    items: {
      id: string;
      title: string;
      message: string;
      priority: string;
      type: string;
      date: string;
      isRead: boolean;
    }[];
    unread: number;
    total: number;
    limit: number;
  }>(`/api/student/${center ? "notifications" : "announcements"}?page=${pg}`);
  return (
    <>
      <Heading
        kicker="WORKSPACE / INBOX"
        title={center ? "Notification center" : "Announcements"}
        description="Your class notices, academic updates and reminders."
      >
        <Link
          className="btn btn-secondary"
          href={center ? "/student/announcements" : "/student/notifications"}
        >
          {center ? "Announcements" : "All notifications"}
        </Link>
      </Heading>
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !data ? (
        <Loading />
      ) : (
        <section className="panel">
          <Badge tone="cyan">{data.unread} unread</Badge>
          {!data.items.length ? (
            <Empty title="No notices yet" />
          ) : (
            data.items.map((n) => (
              <article className="notice" key={n.id}>
                <div>
                  <small>
                    {dateLabel(n.date)} · {n.priority}
                  </small>
                  <h3>
                    {!n.isRead && <i className="dot" />}
                    {n.title}
                  </h3>
                  <p>{n.message}</p>
                </div>
                {!n.isRead && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      try {
                        await api(`/api/student/notifications/${n.id}/read`, "POST", {
                          announcement: n.type === "ANNOUNCEMENT",
                        });
                        refresh();
                        window.dispatchEvent(new Event("notices-read"));
                      } catch (e) {
                        toast.error(message(e));
                      }
                    }}
                  >
                    Mark read
                  </Button>
                )}
              </article>
            ))
          )}
          <Pages {...data} page={pg} onPage={page} />
        </section>
      )}
    </>
  );
}
export function Profile() {
  const { data, error, refresh } = useResource<Values>("/api/student/profile");
  return (
    <>
      <Heading
        kicker="STUDENT / ACCOUNT"
        title="Profile"
        description="Your institutional account and current academic assignment."
      />
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !data ? (
        <Loading />
      ) : (
        <section className="panel">
          {[
            "fullName",
            "username",
            "rollNumber",
            "registrationNumber",
            "className",
            "batchName",
            "semesterNumber",
            "lastLoginAt",
          ].map((k) => (
            <div className="metric-line" key={k}>
              <span>{human(k)}</span>
              <strong>{k === "lastLoginAt" ? dateLabel(data[k] as string) : String(data[k] ?? "—")}</strong>
            </div>
          ))}
          <small>Contact your administrator to correct profile information.</small>
        </section>
      )}
    </>
  );
}
export function SettingsPage({ admin = false }: { admin?: boolean }) {
  const res = useResource<Values>(admin ? "/api/admin/settings" : "/api/student/profile");
  return (
    <>
      <Heading
        kicker="WORKSPACE / PREFERENCES"
        title={admin ? "System settings" : "Settings"}
        description={
          admin
            ? "Manage institutional branding and your own credentials."
            : "Manage your personal goal and account password."
        }
      />
      <div className="grid2">
        <section className="panel">
          <h2>{admin ? "Institution branding" : "Private academic goal"}</h2>
          {res.error ? (
            <LoadError error={res.error} retry={res.refresh} />
          ) : !res.data ? (
            <Loading />
          ) : admin ? (
            <RecordForm
              kind="settings"
              initial={res.data}
              save={async (v) => {
                await api("/api/admin/settings", "PATCH", v);
                toast.success("Branding saved");
                window.location.reload();
              }}
            />
          ) : (
            <Goal initial={res.data.goal as number | null} />
          )}
        </section>
        <section className="panel">
          <h2>Change password</h2>
          <PasswordForm />
        </section>
      </div>
    </>
  );
}
function Goal({ initial }: { initial: number | null }) {
  const [v, setV] = useState(initial == null ? "" : String(initial));
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/student/goal", "PATCH", { goal: v === "" ? null : Number(v) });
          toast.success("Goal saved");
        } catch (e) {
          toast.error(message(e));
        }
      }}
    >
      <label>
        Target CGPA
        <input type="number" step=".01" min={0} max={10} value={v} onChange={(e) => setV(e.target.value)} />
      </label>
      <small>Only visible in your workspace. Leave empty to clear your goal.</small>
      <Button type="submit">Save goal</Button>
    </form>
  );
}
