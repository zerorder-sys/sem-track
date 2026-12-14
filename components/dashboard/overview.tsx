"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  ClipboardList,
  Layers,
  Sparkles,
} from "lucide-react";
import { api, query, useResource } from "@/lib/client";
import { dateLabel, human } from "@/lib/utils";
import { Badge, Empty, Heading, Loading, LoadError } from "@/components/ui/common";
import { Button } from "@/components/ui/button";
import { FilterBar, type FilterMap } from "@/components/forms/filters";
import { InternalTable } from "@/components/dashboard/internal-table";
import type { adminDashboard, studentDashboard } from "@/services/dashboard";
import type { InternalCourse, Point } from "@/types/academic";
import type { Series } from "@/components/charts/plot";
import { toast } from "sonner";
const Plot = dynamic(() => import("@/components/charts/plot"), { ssr: false, loading: Loading });
export function ChartCard({
  title,
  caption,
  data,
  series,
  line,
  ceiling,
}: {
  title: string;
  caption: string;
  data: Point[];
  series: Series[];
  line?: boolean;
  ceiling?: number;
}) {
  return (
    <section className="panel">
      <div className="panel-title">
        <BarChart3 size={17} />
        <h2>{title}</h2>
      </div>
      <p className="panel-sub">{caption}</p>
      <Plot {...{ data, series, line, ceiling }} />
    </section>
  );
}
export function Stats({ items }: { items: [string, number | string | null, string][] }) {
  const reduced = useReducedMotion();
  return (
    <div className="stats">
      {items.map(([name, value, hint], i) => (
        <motion.div
          className="stat glass-regular"
          data-glass="interactive"
          key={name}
          initial={reduced ? false : { opacity: 0.4, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: Math.min(i, 3) * 0.035 }}
        >
          <div className="stat-label">{name}</div>
          <strong className="stat-value">{value ?? "—"}</strong>
          <small>{hint}</small>
        </motion.div>
      ))}
    </div>
  );
}
const pct = (v: number | null) => (v === null ? null : `${v}%`);
const normalized = (value: number | null, maximum: number | null) =>
  value === null || !maximum ? null : Math.round((value / maximum) * 1000) / 10;
const meanOf = (values: (number | null)[]) => {
  const present = values.filter((value): value is number => value !== null);
  return present.length
    ? Math.round((present.reduce((total, value) => total + value, 0) / present.length) * 10) / 10
    : null;
};
const internalPoints = (courses: InternalCourse[], staff = false): Point[] =>
  courses.map((course) => ({
    name: course.courseCode,
    internal: normalized(course.internal, course.internalMaximum),
    internal1: normalized(course.internal1, course.internal1Maximum),
    internal2: normalized(course.internal2, course.internal2Maximum),
    attendance: course.attendancePercent,
    classAttendance: staff ? null : course.classAttendance,
  }));
export function StudentOverview({
  name,
  analytics = false,
  suggest = false,
}: {
  name: string;
  analytics?: boolean;
  suggest?: boolean;
}) {
  const [term, setTerm] = useState(""),
    [welcome, setWelcome] = useState(suggest);
  const {
    data: d,
    error,
    refresh,
  } = useResource<Awaited<ReturnType<typeof studentDashboard>>>(
    "/api/student/dashboard" + query({ semesterId: term }),
  );
  const internals = d?.internals ?? [];
  const points = internalPoints(internals);
  const internalAverage = meanOf(
    internals.map((course) => normalized(course.internal, course.internalMaximum)),
  );
  const attendanceAverage = meanOf(internals.map((course) => course.attendancePercent));
  return (
    <>
      <Heading
        kicker={analytics ? "ANALYTICS / PERSONAL" : "STUDENT WORKSPACE"}
        title={analytics ? "Performance analytics" : `Welcome, ${name.split(" ")[0]}.`}
        description={
          analytics
            ? "Compare assessments across your assigned subjects and semesters."
            : "Your semester at a glance, from marks entry to academic progress."
        }
      >
        {!analytics && (
          <Link className="btn btn-primary" href="/student/marks">
            Open my marks <ArrowUpRight size={15} />
          </Link>
        )}
      </Heading>
      {welcome && (
        <div className="mini-banner">
          <div>
            <strong>Make this account yours</strong>
            <p>Set a personal password, or keep using your password and class access code.</p>
          </div>
          <div className="actions">
            <Link className="btn btn-primary" href="/student/settings">
              Change password
            </Link>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await api("/api/student/welcome", "PATCH", { skip: true });
                  setWelcome(false);
                } catch {
                  toast.error("Could not save preference");
                }
              }}
            >
              Skip for now
            </Button>
          </div>
        </div>
      )}
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !d ? (
        <Loading />
      ) : (
        <div className="stack">
          <div className="row between">
            <label>
              Selected semester
              <select value={d.semesterId ?? ""} onChange={(e) => setTerm(e.target.value)}>
                {!d.semesters.length && <option value="">No assigned terms</option>}
                {d.semesters.map((s) => (
                  <option key={String(s._id)} value={String(s._id)}>
                    S{s.semesterNumber} · {s.academicYear}
                  </option>
                ))}
              </select>
            </label>
            <Badge tone="cyan">UNOFFICIAL ESTIMATES</Badge>
          </div>
          <Stats
            items={[
              ["Internal average", pct(internalAverage), "Reported totals · percent of maximum"],
              ["Attendance", pct(attendanceAverage), "Mean across reported subjects"],
              ["Reported subjects", d.internals.length, `${d.subjectCount} ledger subjects`],
              ["Semester exam", "Pending", "Awaiting verified ESE marks"],
            ]}
          />
          <div className="grid2">
            <ChartCard
              title="Internal assessments"
              caption="Internal 1, Internal 2 and total internal · percent of each maximum"
              data={points}
              series={[
                { key: "internal1", label: "Internal 1" },
                { key: "internal2", label: "Internal 2" },
                { key: "internal", label: "Total internal" },
              ]}
              ceiling={100}
            />
            <ChartCard
              title="Attendance"
              caption="Your attendance against the class average · percent"
              data={points}
              series={[
                { key: "attendance", label: "Your attendance" },
                { key: "classAttendance", label: "Class average" },
              ]}
              ceiling={100}
            />
          </div>
          <section className="panel">
            <div className="panel-title">
              <ClipboardList size={17} />
              <h2>Internal marks and attendance</h2>
            </div>
            <p className="panel-sub">
              Marks stay on the maximum printed on the college sheet. The printed internal total
              applies the course weightings, so series marks are not added directly. A dash means the
              source does not report that value; the semester examination stays pending until a
              verified ESE mark exists.
            </p>
            <InternalTable courses={d.internals} scope="student" />
          </section>
          {d.submitted + d.verified > 0 && (
            <>
              <Stats
                items={[
                  ["Estimated SGPA", d.sgpa, "Selected semester"],
                  ["Estimated CGPA", d.cgpa, "All enrolled semesters"],
                  ["Passed subjects", `${d.passed} / ${d.subjectCount}`, `${d.backlogs} possible backlogs`],
                  ["Pending entries", d.pending, `${d.verified} verified assessments`],
                ]}
              />
              <div className="grid2">
                <ChartCard
                  title="Subject performance"
                  caption="Normalized marks · percent of examination maximum"
                  data={d.subjects}
                  series={[
                    { key: "average", label: "Your average" },
                    { key: "classAverage", label: "Anonymous class average" },
                  ]}
                  ceiling={100}
                />
                <ChartCard
                  title="Series comparison"
                  caption="Series 1 and Series 2 · submitted or verified marks"
                  data={d.subjects}
                  series={[
                    { key: "series1", label: "Series 1" },
                    { key: "series2", label: "Series 2" },
                  ]}
                  ceiling={100}
                />
              </div>
              <Stats
                items={[
                  ["Series 1 average", pct(d.series1), "Normalized scores"],
                  ["Series 2 average", pct(d.series2), "Normalized scores"],
                  ["Semester exam", pct(d.ese), "Average across ESE entries"],
                  ["Academic goal", d.goal, "Your private CGPA target"],
                ]}
              />
              <div className="grid2">
                <ChartCard
                  title="SGPA history"
                  caption="Credit-weighted grade points · incomplete terms may be withheld"
                  data={d.history.map((t) => ({ name: t.name, gpa: t.gpa }))}
                  series={[{ key: "gpa", label: "Estimated SGPA" }]}
                  line
                  ceiling={10}
                />
                <ChartCard
                  title="Subject improvement"
                  caption="Percentage-point change between series examinations"
                  data={d.subjects}
                  series={[{ key: "improvement", label: "Change (pp)" }]}
                />
              </div>
              {analytics && (
                <ChartCard
                  title="Semester progress"
                  caption="Average normalized score over time"
                  data={d.progress}
                  series={[{ key: "average", label: "Average" }]}
                  line
                  ceiling={100}
                />
              )}
            </>
          )}
          {d.goal !== null && (
            <div className="mini-banner">
              <div>
                <strong>My CGPA goal · {d.goal}</strong>
                <p>
                  {d.cgpa === null
                    ? "Waiting for sufficient results."
                    : d.cgpa >= d.goal
                      ? "Your current estimate meets your goal."
                      : `${(d.goal - d.cgpa).toFixed(2)} grade points to your goal.`}
                </p>
              </div>
              <Link href="/student/settings">Edit goal →</Link>
            </div>
          )}
          <div className="grid2">
            <section className="panel">
              <div className="panel-title">
                <Sparkles size={17} />
                <h2>Academic insights</h2>
              </div>
              {d.sgpa === null && (
                <p className="list-item">More assessment results are needed to estimate SGPA.</p>
              )}
              {d.insights.map((s) => (
                <p className="list-item" key={s}>
                  {s}
                </p>
              ))}
              {!d.insights.length && d.sgpa !== null && <p>All eligible marks are up to date.</p>}
            </section>
            <section className="panel">
              <div className="panel-title">
                <CalendarClock size={17} />
                <h2>Upcoming deadlines</h2>
              </div>
              {d.deadlines.length ? (
                d.deadlines.map((r) => (
                  <div className="list-item" key={r.examinationId}>
                    <div>
                      <strong>{r.subject}</strong>
                      <p>{r.examinationName}</p>
                    </div>
                    <small>{dateLabel(r.deadline)}</small>
                  </div>
                ))
              ) : (
                <Empty title="No upcoming submissions" />
              )}
            </section>
          </div>
          <section className="panel">
            <div className="row between">
              <h2>Workspace notices</h2>
              <Link href="/student/announcements">View announcements ↗</Link>
            </div>
            {d.notices.items.length ? (
              d.notices.items.map((n) => (
                <div className="list-item" key={n.id}>
                  <strong>{n.title}</strong>
                  <small>{dateLabel(n.date)}</small>
                </div>
              ))
            ) : (
              <Empty title="You're up to date" />
            )}
          </section>
        </div>
      )}
    </>
  );
}
export function AdminOverview({ analytics = false, reportsPath }: { analytics?: boolean; reportsPath: string }) {
  const [filters, setFilters] = useState<FilterMap>({});
  const {
    data: d,
    error,
    refresh,
  } = useResource<Awaited<ReturnType<typeof adminDashboard>>>("/api/admin/analytics" + query(filters));
  const internals = d?.internals ?? [];
  const points = internalPoints(internals, true);
  const internalAverage = meanOf(
    internals.map((course) => normalized(course.internal, course.internalMaximum)),
  );
  const attendanceAverage = meanOf(internals.map((course) => course.attendancePercent));
  return (
    <>
      <Heading
        kicker="INSTITUTION / ACADEMIC OPERATIONS"
        title={analytics ? "Class analytics" : "Administration overview"}
        description="Internal marks, attendance and live academic records across classes."
      >
        <Link className="btn btn-secondary" href={reportsPath}>
          <Layers size={15} /> Reports
        </Link>
      </Heading>
      <FilterBar value={filters} onChange={setFilters} />
      {error ? (
        <LoadError error={error} retry={refresh} />
      ) : !d ? (
        <Loading />
      ) : (
        <div className="stack">
          <Stats
            items={[
              ["Students", d.students, `${d.activeStudents} active accounts`],
              ["Reported subjects", d.internals.length, `${d.totalSubjects} active subjects`],
              ["Internal average", pct(internalAverage), "Class means · percent of maximum"],
              ["Attendance", pct(attendanceAverage), "Mean across reported classes"],
            ]}
          />
          <div className="grid2">
            <ChartCard
              title="Internal marks and attendance"
              caption="Class means · percent of each maximum"
              data={points}
              series={[
                { key: "internal", label: "Internal total" },
                { key: "attendance", label: "Attendance" },
              ]}
              ceiling={100}
            />
            <ChartCard
              title="Series assessments"
              caption="Internal 1 and Internal 2 class means · percent"
              data={points}
              series={[
                { key: "internal1", label: "Internal 1" },
                { key: "internal2", label: "Internal 2" },
              ]}
              ceiling={100}
            />
          </div>
          <section className="panel">
            <div className="panel-title">
              <ClipboardList size={17} />
              <h2>Internal marks and attendance</h2>
            </div>
            <p className="panel-sub">
              Marks stay on the maximum printed on the college sheet. The printed internal total
              applies the course weightings, so series marks are not added directly. Internal 1 and
              Internal 2 are shown only when the source reports a series split; the semester
              examination stays pending until a verified ESE mark exists.
            </p>
            <InternalTable courses={d.internals} scope="staff" />
          </section>
          {d.submitted + d.verified > 0 && (
            <>
              <Stats
                items={[
                  ["Submissions", d.submitted + d.verified, `${d.submitted} awaiting verification`],
                  ["Class average", pct(d.classAverage), "Submitted and verified scores"],
                  ["Active subjects", d.totalSubjects, `${d.expected} expected entries`],
                  ["Active backlogs", d.backlogs, `${d.passed} passed subject records`],
                ]}
              />
              <div className="grid2">
                <ChartCard
                  title="Subject performance"
                  caption="Marks normalized across assessment maxima"
                  data={d.subjects}
                  series={[
                    { key: "average", label: "Mean" },
                    { key: "median", label: "Median" },
                  ]}
                  ceiling={100}
                />
                <ChartCard
                  title="Examination comparison"
                  caption="Class means by assessment category"
                  data={d.subjects}
                  series={[
                    { key: "series1", label: "Series 1" },
                    { key: "series2", label: "Series 2" },
                    { key: "ese", label: "ESE" },
                  ]}
                  ceiling={100}
                />
              </div>
              <div className="grid2">
                <ChartCard
                  title="Submission completion"
                  caption="All expected examination records"
                  data={d.completion}
                  series={[{ key: "count", label: "Entries" }]}
                />
                <ChartCard
                  title="Marks distribution"
                  caption="Percentage bands for scored submissions"
                  data={d.distribution}
                  series={[{ key: "count", label: "Entries" }]}
                />
              </div>
              <div className="grid2">
                <ChartCard
                  title="Semester trends"
                  caption="Average normalized score by academic term"
                  data={d.progress}
                  series={[{ key: "average", label: "Average" }]}
                  line
                  ceiling={100}
                />
                <section className="panel">
                  <h2>Subject detail</h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Subject",
                            "Lowest %",
                            "Highest %",
                            "Median %",
                            "Change (pp)",
                            "Failure %",
                            "Missing",
                          ].map((t) => (
                            <th key={t}>{t}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {d.subjects.map((s, i) => (
                          <tr key={i}>
                            {["subject", "lowest", "highest", "median", "improvement", "failure", "missing"].map(
                              (k) => (
                                <td key={k}>{s[k] ?? "—"}</td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </>
          )}
          <section className="panel">
            <div className="panel-title">
              <Activity size={18} />
              <h2>Recent administrative activity</h2>
            </div>
            {d.recent.length ? (
              d.recent.map((r) => (
                <div className="list-item" key={String(r._id)}>
                  <span>
                    {human(r.action)} · {r.entityType}
                  </span>
                  <small>{dateLabel(r.createdAt)}</small>
                </div>
              ))
            ) : (
              <Empty title="No administrative activity yet" />
            )}
          </section>
        </div>
      )}
    </>
  );
}
