"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, History, Save } from "lucide-react";
import type { MarkRow } from "@/types/academic";
import { api, message, query, useResource } from "@/lib/client";
import { dateLabel, human } from "@/lib/utils";
import { Badge, Empty, Heading, Loading, LoadError } from "@/components/ui/common";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Pages } from "@/components/tables/data-table";
import { RecordForm } from "./fields";
export interface Term {
  _id: string;
  semesterNumber: number;
  academicYear: string;
}
export function TermSelect({
  terms,
  value,
  onChange,
  all = true,
}: {
  terms: Term[];
  value: string;
  onChange: (v: string) => void;
  all?: boolean;
}) {
  return (
    <label>
      Semester
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {all && <option value="">All assigned semesters</option>}
        {terms.map((t) => (
          <option key={t._id} value={t._id}>
            S{t.semesterNumber} · {t.academicYear}
          </option>
        ))}
      </select>
    </label>
  );
}
type Draft = { score: string; attendance: MarkRow["attendanceStatus"] };
const draftFor = (r: MarkRow): Draft => ({
  score: r.marksObtained === null ? "" : String(r.marksObtained),
  attendance: r.attendanceStatus,
});
function payload(row: MarkRow, d: Draft, version: number, submit: boolean) {
  return {
    examinationId: row.examinationId,
    marksObtained: d.attendance === "PRESENT" && d.score !== "" ? Number(d.score) : null,
    attendanceStatus: d.attendance,
    version,
    submit,
  };
}
export function StudentMarks() {
  const [term, setTerm] = useState(""),
    [page, setPage] = useState(1),
    [edition, setEdition] = useState(0);
  const terms = useResource<Term[]>("/api/student/semesters"),
    list = useResource<{ items: MarkRow[]; total: number; limit: number }>(
      "/api/student/marks" + query({ semesterId: term, page, limit: 15 }),
    );
  function refresh() {
    list.refresh();
    setEdition((v) => v + 1);
  }
  return (
    <>
      <Heading
        kicker="ASSESSMENTS / MARKS ENTRY"
        title="My marks"
        description="Drafts save automatically. Submit an entry when it’s ready for review."
      />
      <div className="toolbar">
        <TermSelect
          terms={terms.data ?? []}
          value={term}
          onChange={(v) => {
            setTerm(v);
            setPage(1);
          }}
        />
      </div>
      {list.error ? (
        <LoadError error={list.error} retry={refresh} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <>
          <MarkEditor key={`${term}:${page}:${edition}`} records={list.data.items} refresh={refresh} />
          <Pages {...list.data} page={page} onPage={setPage} />
        </>
      )}
      <MyCorrections key={edition} />
    </>
  );
}
function MyCorrections() {
  const [pg, setPage] = useState(1),
    res = useResource<{
      items: { _id: string; reason: string; requestedMarks: number; status: string; reviewNote?: string }[];
      total: number;
      limit: number;
    }>("/api/student/correction-requests?page=" + pg);
  return (
    <section className="panel section-gap">
      <h2>My correction requests</h2>
      {res.error ? (
        <LoadError error={res.error} retry={res.refresh} />
      ) : !res.data ? (
        <Loading />
      ) : !res.data.total ? (
        <Empty title="No correction requests" />
      ) : (
        <>
          {res.data.items.map((r) => (
            <div className="list-item" key={r._id}>
              <div>
                <Badge>{r.status}</Badge>
                <p>
                  {r.reason} · Requested {r.requestedMarks}
                </p>
                <small>{r.reviewNote}</small>
              </div>
              {r.status === "OPEN" && (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await api("/api/student/correction-requests/" + r._id, "DELETE");
                      res.refresh();
                    } catch (e) {
                      toast.error(message(e));
                    }
                  }}
                >
                  Withdraw
                </Button>
              )}
            </div>
          ))}
          <Pages {...res.data} page={pg} onPage={setPage} />
        </>
      )}
    </section>
  );
}
function MarkEditor({ records, refresh }: { records: MarkRow[]; refresh: () => void }) {
  const [rows, setRows] = useState(records),
    [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [saving, setSaving] = useState(false);
  const [modal, setModal] = useState<{
      mode: "history" | "correction" | "bulk";
      row?: MarkRow;
      ids?: string[];
    } | null>(null),
    [selected, setSelected] = useState<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>()),
    versions = useRef(new Map(records.map((r) => [r.examinationId, r.version]))),
    queue = useRef<Promise<unknown>>(Promise.resolve());
  const history = useResource<
    { action: string; createdAt: string; reason?: string; newValue?: { marksObtained?: number } }[]
  >(modal?.mode === "history" ? `/api/student/marks/${modal.row?.markId}/history` : null);
  const pending = useRef(new Map<string, () => void>());
  useEffect(() => {
    const timeouts = timers.current,
      flush = pending.current;
    return () => {
      timeouts.forEach(clearTimeout);
      flush.forEach((fn) => fn());
      flush.clear();
    };
  }, []);
  const serial = <T,>(fn: () => Promise<T>) => {
    const task = queue.current.then(fn, fn);
    queue.current = task.catch(() => {});
    return task;
  };
  function cancel(key: string) {
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    pending.current.delete(key);
  }
  function persist(r: MarkRow, d: Draft, submit = false, manual = false) {
    const key = r.examinationId;
    cancel(key);
    return serial(async () => {
      try {
        const updated = await api<{
          _id: string;
          version: number;
          submissionStatus: MarkRow["submissionStatus"];
          submittedAt: string | null;
        }>("/api/student/marks", "POST", payload(r, d, versions.current.get(key)!, submit));
        versions.current.set(key, updated.version);
        setRows((old) =>
          old.map((row) =>
            row.examinationId === key
              ? {
                  ...row,
                  markId: updated._id,
                  version: updated.version,
                  submissionStatus: updated.submissionStatus,
                  submittedAt: updated.submittedAt,
                  editable: !submit,
                }
              : row,
          ),
        );
        if (manual) toast.success(submit ? "Mark submitted" : "Draft saved");
      } catch (e) {
        toast.error(message(e));
      }
    });
  }
  function change(r: MarkRow, d: Draft) {
    setDrafts((old) => ({ ...old, [r.examinationId]: d }));
    cancel(r.examinationId);
    const task = () => {
      void persist(r, d);
    };
    pending.current.set(r.examinationId, task);
    timers.current.set(r.examinationId, setTimeout(task, 900));
  }
  async function submit(ids: string[]) {
    setSaving(true);
    ids.forEach(cancel);
    try {
      await serial(() =>
        api("/api/student/marks/submit", "POST", {
          items: rows
            .filter((r) => ids.includes(r.examinationId))
            .map((r) =>
              payload(
                r,
                drafts[r.examinationId] ?? draftFor(r),
                versions.current.get(r.examinationId)!,
                true,
              ),
            ),
        }),
      );
      toast.success("Selected assessments submitted");
      setModal(null);
      refresh();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setSaving(false);
    }
  }
  if (!rows.length)
    return (
      <section className="panel">
        <Empty title="No examinations assigned">
          Your class administrator can assign subjects and open marks entry.
        </Empty>
      </section>
    );
  return (
    <>
      <div className="toolbar">
        <Button
          variant="secondary"
          disabled={!selected.length}
          onClick={() => setModal({ mode: "bulk", ids: selected })}
        >
          Submit selected ({selected.length})
        </Button>
        <small>Blank marks remain missing. Times are IST.</small>
      </div>
      <div className="marks-list">
        {rows.map((r) => {
          const key = r.examinationId,
            d = drafts[key] ?? draftFor(r);
          return (
            <article className="panel mark-card" key={key}>
              <div>
                <div className="row">
                  <Badge tone="cyan">{r.code}</Badge>
                  <span className="subtle">{r.semester}</span>
                </div>
                <h3>{r.subject}</h3>
                <small>
                  {r.examinationName} · Attempt {r.attemptNumber}
                </small>
              </div>
              <label>
                Attendance
                <select
                  value={d.attendance}
                  disabled={!r.editable || saving}
                  onChange={(e) =>
                    change(r, {
                      ...d,
                      attendance: e.target.value as Draft["attendance"],
                      score: e.target.value === "PRESENT" ? d.score : "",
                    })
                  }
                >
                  {["PRESENT", "ABSENT", "PENDING"].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                Marks / {r.maximumMarks}
                <input
                  type="number"
                  min={0}
                  max={r.maximumMarks}
                  step={r.allowDecimals ? ".01" : "1"}
                  placeholder="Missing"
                  disabled={!r.editable || saving || d.attendance !== "PRESENT"}
                  value={d.score}
                  onChange={(e) => change(r, { ...d, score: e.target.value })}
                />
              </label>
              <div className="actions">
                {r.editable ? (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={selected.includes(key)}
                        onChange={(e) =>
                          setSelected((old) =>
                            e.target.checked ? [...old, key] : old.filter((k) => k !== key),
                          )
                        }
                      />
                      Select
                    </label>
                    <Button variant="secondary" disabled={saving} onClick={() => persist(r, d, false, true)}>
                      <Save size={14} />
                      Save
                    </Button>
                    <Button disabled={saving} onClick={() => setModal({ mode: "bulk", ids: [key] })}>
                      <Check size={14} />
                      Submit
                    </Button>
                  </>
                ) : r.markId ? (
                  <Button variant="secondary" onClick={() => setModal({ mode: "correction", row: r })}>
                    Request correction
                  </Button>
                ) : (
                  <Badge>Closed</Badge>
                )}
              </div>
              <div className="meta">
                <Badge
                  tone={
                    r.submissionStatus === "VERIFIED"
                      ? "good"
                      : r.submissionStatus === "REJECTED"
                        ? "warn"
                        : ""
                  }
                >
                  {r.submissionStatus}
                </Badge>
                {(r.isLocked || r.examLocked) && <span>Entry locked</span>}
                {r.deadline && <span>Due {dateLabel(r.deadline)}</span>}
                {r.submittedAt && <span>Submitted {dateLabel(r.submittedAt)}</span>}
                {r.correctionNote && <span>Review: {r.correctionNote}</span>}
                {r.markId && (
                  <button className="link-btn" onClick={() => setModal({ mode: "history", row: r })}>
                    <History size={13} />
                    History
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {modal && (
        <Modal
          open
          close={() => {
            if (!saving) setModal(null);
          }}
          title={
            modal.mode === "bulk"
              ? "Submit assessments?"
              : modal.mode === "history"
                ? "Edit history"
                : "Request a correction"
          }
          description={
            modal.mode === "bulk"
              ? "After submission, further changes require review."
              : (modal.row?.examinationName ?? "")
          }
        >
          {modal.mode === "bulk" ? (
            <Button disabled={saving} onClick={() => submit(modal.ids!)}>
              Submit {modal.ids?.length} assessment(s)
            </Button>
          ) : modal.mode === "history" ? (
            history.error ? (
              <LoadError error={history.error} retry={history.refresh} />
            ) : history.data ? (
              history.data.map((h, i) => (
                <div className="list-item" key={i}>
                  <div>
                    <strong>{human(h.action)}</strong>
                    <p>
                      {h.newValue?.marksObtained ?? "—"} {h.reason}
                    </p>
                  </div>
                  <small>{dateLabel(h.createdAt)}</small>
                </div>
              ))
            ) : (
              <Loading />
            )
          ) : (
            <RecordForm
              kind="correction"
              save={async (v) => {
                await api("/api/student/correction-requests", "POST", { ...v, markId: modal.row?.markId });
                toast.success("Correction sent for review");
                setModal(null);
                refresh();
              }}
              label="Send request"
            />
          )}
        </Modal>
      )}
    </>
  );
}
