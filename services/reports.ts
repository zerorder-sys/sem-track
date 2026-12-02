import path from "node:path";
import { Batch, Classroom, Department } from "@/models";
import { csvCell } from "@/lib/security";
import { dateLabel, human } from "@/lib/utils";
import { cgpa, effective, summarize, termHistory } from "@/lib/summary";
import type { Actor } from "@/types/session";
import type { Filters } from "@/lib/validation";
import { ledger } from "./ledger";
import { readSettings } from "./catalog";

type Cell = string | number | null | undefined;
export async function exportReport(actor: Actor, f: Filters) {
  const data = await ledger(actor, f),
    settings = await readSettings(),
    kind = f.report ?? "marks",
    format = f.format ?? "csv";
  const classes = await Classroom.find({
    _id: { $in: [...data.courses.map((c) => c.classId), ...(f.classId ? [f.classId] : [])] },
  }).lean();
  const [departments, batches] = await Promise.all([
    Department.find({
      _id: { $in: [...classes.map((c) => c.departmentId), ...(f.departmentId ? [f.departmentId] : [])] },
    })
      .select("name")
      .lean(),
    Batch.find({ _id: { $in: [...classes.map((c) => c.batchId), ...(f.batchId ? [f.batchId] : [])] } })
      .select("name")
      .lean(),
  ]);
  const summary = summarize(data);
  const meta = [
    [settings.institutionName, `${settings.appName} · ${human(kind)} report`],
    [
      "Classification",
      "Private · unofficial academic estimates; mark verification is separate from university certification.",
    ],
    ["Generated", `${dateLabel(new Date())} IST`],
    ["Department", departments.map((d) => d.name).join(", ") || "—"],
    ["Batch / Class", `${batches.map((b) => b.name).join(", ")} / ${classes.map((c) => c.name).join(", ")}`],
    ["Semester", [...new Set(data.courses.map((c) => c.semester))].join(", ") || "—"],
    ["Examinations", [...new Set(data.rows.map((r) => r.examinationName))].join(", ") || "—"],
    [
      "Statistics",
      `Expected: ${summary.expected} · Verified: ${summary.verified} · Pending submission: ${summary.pending} · Average: ${summary.classAverage === null ? "—" : summary.classAverage + "%"}`,
    ],
  ];
  let header: string[], rows: Cell[][];
  if (kind === "marks" || kind === "pending") {
    header = [
      "Student",
      "Semester",
      "Subject",
      "Examination",
      "Attempt",
      "Obtained",
      "Maximum",
      "Attendance",
      "State",
    ];
    rows = data.rows
      .filter((r) => kind === "marks" || ["DRAFT", "MISSING", "REJECTED"].includes(r.submissionStatus))
      .map((r) => [
        r.studentName,
        r.semester,
        r.subject,
        r.examinationName,
        r.attemptNumber,
        r.marksObtained,
        r.maximumMarks,
        r.attendanceStatus,
        r.submissionStatus,
      ]);
  } else if (kind === "results") {
    header = [
      "Student",
      "Semester",
      "Subject",
      "Attempt",
      "Credits",
      "Internal",
      "External",
      "Grade",
      "Points",
      "Standing",
      "Basis",
      "Curriculum",
    ];
    rows = data.courses.flatMap((c) =>
      (c.results.length ? c.results : [undefined]).map((r) => [
        c.studentName,
        c.semester,
        c.policy.subjectName,
        r?.attemptNumber ?? 1,
        c.policy.credits,
        r?.internalMarks,
        r?.externalMarks,
        r?.grade,
        r?.gradePoint,
        r?.resultStatus ?? "INCOMPLETE",
        r?.isOfficial ? "University record" : r?.allVerified ? "Verified inputs" : "Estimate",
        `${c.policy.schemeName} v${c.policy.version}${c.policy.isVerified ? "" : " (unverified)"}`,
      ]),
    );
  } else {
    // A filter selects report rows, never the denominator of a student's semester GPA.
    const transcript =
      f.subjectId || f.examinationId
        ? await ledger(actor, {
            ...f,
            subjectId: undefined,
            examinationId: undefined,
            status: undefined,
            q: undefined,
          })
        : data;
    const transcripts = Map.groupBy(transcript.courses, (c) => c.studentId);
    header =
      kind === "performance"
        ? [
            "Student",
            "Semester",
            "Subject",
            "Credits",
            "Estimated grade",
            "Standing",
            "Estimated semester GPA",
            "Estimated CGPA (selected terms)",
          ]
        : [
            "Student",
            "Semester",
            "Counted credits",
            "Estimated SGPA",
            "Estimated CGPA (selected terms)",
            "Passed subjects",
            "Courses",
          ];
    rows = [...Map.groupBy(data.courses, (c) => c.studentId)].flatMap(([, selected]) => {
      const courses = transcripts.get(selected[0].studentId) ?? selected;
      const history = termHistory(courses),
        cumulative = cgpa(courses);
      if (kind === "performance")
        return selected.map((c) => [
          c.studentName,
          c.semester,
          c.policy.subjectName,
          c.policy.credits,
          effective(c)?.grade,
          effective(c)?.resultStatus ?? "INCOMPLETE",
          history.find((t) => t.id === c.semesterId)?.gpa,
          cumulative,
        ]);
      const selectedTerms = new Set(selected.map((c) => c.semesterId));
      return history
        .filter((t) => selectedTerms.has(t.id))
        .map((t) => [
          selected[0].studentName,
          t.name,
          t.credits,
          t.gpa,
          cumulative,
          courses.filter((c) => c.semesterId === t.id && effective(c)?.resultStatus === "PASS").length,
          courses.filter((c) => c.semesterId === t.id).length,
        ]);
    });
  }
  let bytes: Uint8Array | string, mime: string;
  if (format === "csv") {
    mime = "text/csv; charset=utf-8";
    bytes = "\ufeff" + [...meta, [], header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  } else if (format === "xlsx") {
    const { default: Excel } = await import("exceljs");
    const wb = new Excel.Workbook();
    wb.creator = settings.appName;
    const cover = wb.addWorksheet("Report details");
    cover.addRows(meta);
    cover.columns[0].width = 23;
    cover.columns[1].width = 100;
    const sheet = wb.addWorksheet("Academic records", { views: [{ state: "frozen", ySplit: 1 }] });
    sheet.addRows([header, ...rows]);
    sheet.columns.forEach((c) => {
      c.width = 23;
    });
    sheet.autoFilter = { from: "A1", to: { row: 1, column: header.length } };
    for (const tab of [sheet, cover]) {
      const top = tab.getRow(1);
      top.font = { bold: true, color: { argb: "FFFFFFFF" } };
      top.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF103E59" } };
      top.height = 25;
    }
    mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  } else {
    const { default: PDF } = await import("pdfkit");
    const doc = new PDF({
      size: "A4",
      layout: "landscape",
      margin: 34,
      info: { Title: `${settings.appName} academic report` },
    });
    const chunks: Buffer[] = [];
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
    });
    doc.font(path.join(process.cwd(), "assets/fonts/NotoSans-Regular.ttf"));
    doc.fillColor("#1d667b").fontSize(11).text(settings.appName.toUpperCase());
    doc
      .fillColor("#172b43")
      .fontSize(22)
      .text(`${human(kind)} report`);
    for (const [label, value] of meta) doc.fillColor("#2a3f50").fontSize(9).text(`${label}  ·  ${value}`);
    doc.moveDown();
    const width = (doc.page.width - 68) / header.length;
    function line(row: Cell[], heading = false) {
      const font = heading ? 8 : 7.5;
      doc.fontSize(font);
      const height = Math.max(
        24,
        ...row.map((v) => doc.heightOfString(String(v ?? "—"), { width: width - 8 }) + 10),
      );
      if (doc.y + height > doc.page.height - 38) {
        doc.addPage();
        if (!heading) line(header, true);
      }
      const y = doc.y;
      doc.rect(34, y, width * header.length, height).fill(heading ? "#173b50" : "#f1f5f7");
      row.forEach((v, i) =>
        doc
          .fillColor(heading ? "#ffffff" : "#162a38")
          .fontSize(font)
          .text(String(v ?? "—"), 38 + i * width, y + 5, { width: width - 8 }),
      );
      doc.x = 34;
      doc.y = y + height + 1;
    }
    line(header, true);
    rows.forEach((r) => line(r));
    if (!rows.length) doc.moveDown().text("No records match the selected filters.");
    doc.end();
    bytes = await done;
    mime = "application/pdf";
  }
  return new Response(typeof bytes === "string" ? bytes : new Uint8Array(bytes).buffer, {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="semtrack-${kind}-${new Date().toISOString().slice(0, 10)}.${format}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
