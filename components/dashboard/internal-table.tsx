import { Badge, Empty } from "@/components/ui/common";
import type { InternalCourse } from "@/types/academic";

function Mark({ value, maximum, estimated = false }: {
  value: number | null;
  maximum: number | null;
  estimated?: boolean;
}) {
  if (value === null) return <span title="Not reported on the source sheet">—</span>;
  return (
    <>
      {value}
      {maximum !== null && <small> / {maximum}</small>}
      {estimated && <small> est.</small>}
    </>
  );
}
function Attendance({ course }: { course: InternalCourse }) {
  if (course.attendancePercent === null) return <span>—</span>;
  return (
    <>
      {course.attendancePercent}%
      {course.attended !== null && course.held !== null && (
        <small> ({course.attended}/{course.held})</small>
      )}
    </>
  );
}
function Semester({ course }: { course: InternalCourse }) {
  if (course.semesterStatus === "PENDING")
    return <Badge tone="warn">Pending</Badge>;
  return <Mark value={course.semesterMarks} maximum={course.semesterMaximum} />;
}
function Subject({ course }: { course: InternalCourse }) {
  return (
    <div className="internal-subject">
      <strong>{course.courseCode}</strong>
      <small>{[course.term, course.courseName ?? "Unidentified course"].filter(Boolean).join(" · ")}</small>
      {(course.credits !== null || course.ltpCredits) && (
        <small>
          {course.credits !== null ? `${course.credits} credits` : "Credits unavailable"}
          {course.ltpCredits && ` · L-T-P ${course.ltpCredits}`}
        </small>
      )}
    </div>
  );
}

/**
 * Internal marks and attendance in the source order. Marks stay on the maximum
 * printed on the sheet; the series split is shown as unavailable when the sheet
 * only reports a single internal total. The end-semester examination is marked
 * pending until a verified ESE mark exists.
 */
export function InternalTable({ courses, scope }: {
  courses: InternalCourse[];
  scope: "student" | "staff";
}) {
  if (!courses.length)
    return (
      <Empty title="No internal marks reported">
        Internal marks and attendance appear after the college assessment sheets are imported.
      </Empty>
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Subject</th>
            {scope === "staff" && <th scope="col" className="num">Students</th>}
            <th scope="col" className="num">
              {scope === "staff" ? "Internal 1 avg" : "Internal 1"}
            </th>
            <th scope="col" className="num">
              {scope === "staff" ? "Internal 2 avg" : "Internal 2"}
            </th>
            <th scope="col" className="num">
              {scope === "staff" ? "Internal avg" : "Internal total"}
            </th>
            <th scope="col">Attendance</th>
            {scope === "student" && <th scope="col">Class average</th>}
            {scope === "staff" && <th scope="col" className="num">Highest</th>}
            {scope === "staff" && <th scope="col" className="num">Lowest</th>}
            <th scope="col">{scope === "staff" ? "Semester exam avg" : "Semester exam"}</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((course) => (
            <tr key={`${course.semesterId}:${course.courseCode}`}>
              <td><Subject course={course} /></td>
              {scope === "staff" && <td className="num">{course.students}</td>}
              <td className="num">
                <Mark value={course.internal1} maximum={course.internal1Maximum} />
              </td>
              <td className="num">
                <Mark value={course.internal2} maximum={course.internal2Maximum} />
              </td>
              <td className="num">
                <Mark
                  value={course.internal}
                  maximum={course.internalMaximum}
                  estimated={course.inferredMaximum}
                />
              </td>
              <td><Attendance course={course} /></td>
              {scope === "student" && (
                <td>
                  {course.students && course.classAverage !== null ? (
                    <>
                      <Mark value={course.classAverage} maximum={course.internalMaximum} />
                      {course.classAttendance !== null && (
                        <small> · {course.classAttendance}% attendance</small>
                      )}
                    </>
                  ) : (
                    <span title="A class comparison is shown only for classes with at least five students">
                      —
                    </span>
                  )}
                </td>
              )}
              {scope === "staff" && (
                <td className="num"><Mark value={course.highest} maximum={course.internalMaximum} /></td>
              )}
              {scope === "staff" && (
                <td className="num"><Mark value={course.lowest} maximum={course.internalMaximum} /></td>
              )}
              <td><Semester course={course} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
