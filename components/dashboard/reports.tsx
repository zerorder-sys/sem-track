"use client";
import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/common";
import { FilterBar, type FilterMap } from "@/components/forms/filters";
import { TermSelect, type Term } from "@/components/forms/student-marks";
import { message, query, useResource } from "@/lib/client";
import { human } from "@/lib/utils";
export function Reports({
  admin = false,
  initialStudent = "",
}: {
  admin?: boolean;
  initialStudent?: string;
}) {
  const [filters, setFilters] = useState<FilterMap>(initialStudent ? { studentId: initialStudent } : {}),
    [kind, setKind] = useState("marks"),
    [format, setFormat] = useState("pdf"),
    [busy, setBusy] = useState(false);
  const terms = useResource<Term[]>(admin ? null : "/api/student/semesters");
  async function download() {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/${admin ? "admin" : "student"}/reports` + query({ ...filters, report: kind, format }),
        { cache: "no-store" },
      );
      if (!res.ok) throw Error((await res.json()).error?.message ?? "Report unavailable");
      const url = URL.createObjectURL(await res.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = `semtrack-${kind}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast.success("Report downloaded");
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {admin && (
        <Heading
          kicker="ADMINISTRATION / EXPORTS"
          title="Report studio"
          description="Generate private academic reports for the selected records."
        />
      )}
      <section className="panel stack">
        <div className="panel-title">
          <FileSpreadsheet size={19} />
          <h2>{admin ? "Report scope" : "Export my report"}</h2>
        </div>
        {admin ? (
          <>
            <FilterBar
              value={filters}
              onChange={setFilters}
              keys={["departmentId", "batchId", "classId", "semesterId", "subjectId", "examinationId"]}
            />
            {initialStudent && <small>Individual student report · {initialStudent}</small>}
          </>
        ) : (
          <TermSelect
            terms={terms.data ?? []}
            value={filters.semesterId ?? ""}
            onChange={(semesterId) => setFilters({ ...filters, semesterId })}
          />
        )}
        <div className="form-grid">
          <label>
            Report
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {["marks", "results", "performance", "gpa", ...(admin ? ["pending"] : [])].map((k) => (
                <option value={k} key={k}>
                  {k === "gpa" ? "Estimated SGPA and CGPA" : human(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Format
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {["pdf", "csv", "xlsx"].map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>
          Reports include institution details, active scope and the generation time in IST. Downloaded
          academic records are private.
        </small>
        <Button className="start" disabled={busy} onClick={download}>
          <Download size={15} />
          {busy ? "Generating…" : "Download report"}
        </Button>
      </section>
    </>
  );
}
