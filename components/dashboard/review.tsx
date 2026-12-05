"use client";
import { useState } from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { MarkRow } from "@/types/academic";
import { Button } from "@/components/ui/button";
import { Badge, Heading, LoadError, Loading } from "@/components/ui/common";
import { Modal } from "@/components/ui/dialog";
import { FilterBar, type FilterMap, type Item } from "@/components/forms/filters";
import { RecordForm, type Values } from "@/components/forms/fields";
import { DataTable, Pages } from "@/components/tables/data-table";
import { api, query, useResource } from "@/lib/client";
import { dateLabel, human } from "@/lib/utils";
import { Confirm } from "./admin-manager";
export function AdminMarks({ verification = false }: { verification?: boolean }) {
  const [tab, setTab] = useState("marks"),
    [filters, setFilters] = useState<FilterMap>({}),
    [pg, page] = useState(1),
    [selected, setSelected] = useState<MarkRow[]>([]);
  const [dialog, setDialog] = useState<{
    kind: string;
    row?: MarkRow;
    rows?: MarkRow[];
    request?: Item;
  } | null>(null);
  const list = useResource<{ items: MarkRow[]; total: number; limit: number }>(
    tab === "marks"
      ? "/api/admin/marks" +
          query({ ...filters, ...(verification && { status: "SUBMITTED" }), page: pg, limit: 20 })
      : null,
  );
  const requests = useResource<{ items: Item[]; total: number; limit: number }>(
    tab === "requests" ? "/api/admin/correction-requests" + query({ page: pg, limit: 20 }) : null,
  );
  const history = useResource<Values[]>(
    dialog?.kind === "History" ? `/api/admin/marks/${dialog.row?.markId}/history` : null,
  );
  function refresh() {
    list.refresh();
    requests.refresh();
    setDialog(null);
    setSelected([]);
    toast.success("Review saved");
  }
  async function save(v: Values = {}) {
    if (!dialog) return;
    const r = dialog.row;
    if (dialog.kind === "Bulk verify")
      await api("/api/admin/marks/bulk-verify", "POST", {
        items: dialog.rows!.map((r) => ({ id: r.markId, version: r.version })),
      });
    else if (dialog.request)
      await api(`/api/admin/correction-requests/${dialog.request._id}/review`, "POST", {
        approve: dialog.kind === "Approve",
        ...v,
      });
    else if (dialog.kind === "Official result") await api("/api/admin/official-results", "POST", v);
    else if (dialog.kind === "Enter")
      await api("/api/admin/marks", "POST", {
        enrollmentId: r?.enrollmentId,
        examinationId: r?.examinationId,
        ...v,
      });
    else
      await api(`/api/admin/marks/${r?.markId}`, "PATCH", {
        action: dialog.kind.toUpperCase(),
        version: r?.version,
        ...v,
      });
    refresh();
  }
  const columns: ColumnDef<MarkRow>[] = [
    {
      header: "Select",
      cell: ({ row: { original: r } }) => (
        <input
          aria-label={`Select ${r.studentName} ${r.examinationName}`}
          type="checkbox"
          disabled={r.submissionStatus !== "SUBMITTED"}
          checked={selected.some((s) => s.markId === r.markId)}
          onChange={(e) =>
            setSelected((old) => (e.target.checked ? [...old, r] : old.filter((s) => s.markId !== r.markId)))
          }
        />
      ),
    },
    { header: "Student", accessorKey: "studentName" },
    {
      header: "Assessment",
      cell: ({ row: { original: r } }) => (
        <>
          <strong>
            {r.code} · {r.examinationName}
          </strong>
          <p>
            {r.semester} · Attempt {r.attemptNumber}
          </p>
        </>
      ),
    },
    { header: "Marks", cell: ({ row: { original: r } }) => `${r.marksObtained ?? "—"} / ${r.maximumMarks}` },
    {
      header: "State",
      cell: ({ row: { original: r } }) => (
        <>
          <Badge>{r.submissionStatus}</Badge>
          <p>{r.attendanceStatus}</p>
        </>
      ),
    },
    {
      header: "Review",
      cell: ({ row: { original: r } }) => (
        <select
          value=""
          aria-label={`Review ${r.studentName} ${r.examinationName}`}
          onChange={(e) => setDialog({ kind: e.target.value, row: r })}
        >
          <option value="">Actions…</option>
          {(r.markId
            ? [
                ...(r.submissionStatus === "SUBMITTED" ? ["Verify", "Reject"] : []),
                "Edit",
                r.isLocked ? "Unlock" : "Lock",
                "History",
                "Official result",
              ]
            : ["Enter", "Official result"]
          ).map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      ),
    },
  ];
  const changeFilter = (v: FilterMap) => {
    setFilters(v);
    page(1);
    setSelected([]);
  };
  return (
    <>
      <Heading
        kicker="ADMINISTRATION / QUALITY CONTROL"
        title={verification ? "Verification requests" : "Marks management"}
        description="Review assessment evidence, correction requests and source records. Every review is audited."
      />
      <div className="tabs" role="tablist">
        {["marks", "requests"].map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              page(1);
              setSelected([]);
            }}
          >
            {t === "marks" ? "Examination marks" : "Correction requests"}
          </button>
        ))}
      </div>
      {tab === "marks" ? (
        <>
          <FilterBar
            value={filters}
            onChange={changeFilter}
            keys={["classId", "semesterId", "subjectId", "examinationId"]}
            search
          />
          <div className="toolbar">
            <Button
              disabled={!selected.length}
              onClick={() => setDialog({ kind: "Bulk verify", rows: [...selected] })}
            >
              Verify selected ({selected.length})
            </Button>
          </div>
          {list.error ? (
            <LoadError error={list.error} retry={list.refresh} />
          ) : list.data ? (
            <div className="table-panel">
              <DataTable rows={list.data.items} columns={columns} />
              <Pages
                {...list.data}
                page={pg}
                onPage={(p) => {
                  page(p);
                  setSelected([]);
                }}
              />
            </div>
          ) : (
            <Loading />
          )}
        </>
      ) : requests.error ? (
        <LoadError error={requests.error} retry={requests.refresh} />
      ) : requests.data ? (
        <div className="table-panel">
          <DataTable
            rows={requests.data.items}
            columns={[
              { header: "Request", accessorKey: "reason" },
              { header: "Requested marks", accessorKey: "requestedMarks" },
              { header: "State", accessorKey: "status" },
              { header: "Received", cell: ({ row }) => dateLabel(String(row.original.createdAt)) },
              {
                header: "Decision",
                cell: ({ row }) =>
                  row.original.status === "OPEN" ? (
                    <div className="actions">
                      {["Approve", "Deny"].map((k) => (
                        <Button
                          key={k}
                          variant="secondary"
                          onClick={() => setDialog({ kind: k, request: row.original })}
                        >
                          {k}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    String(row.original.reviewNote ?? "—")
                  ),
              },
            ]}
          />
          <Pages {...requests.data} page={pg} onPage={page} />
        </div>
      ) : (
        <Loading />
      )}
      {dialog && (
        <Modal
          open
          close={() => setDialog(null)}
          title={human(dialog.kind)}
          description={
            dialog.row
              ? `${dialog.row.studentName} · ${dialog.row.subject} · ${dialog.row.examinationName}`
              : dialog.rows
                ? `Verify ${dialog.rows.length} selected assessment(s).`
                : "Review the selected records before confirming."
          }
        >
          {dialog.kind === "History" ? (
            history.data ? (
              <pre className="code">{JSON.stringify(history.data, null, 2)}</pre>
            ) : history.error ? (
              <p className="error">{history.error}</p>
            ) : (
              <Loading />
            )
          ) : ["Approve", "Deny", "Reject", "Edit", "Enter", "Official result"].includes(dialog.kind) ? (
            <RecordForm
              kind={
                dialog.request
                  ? "review"
                  : ["Edit", "Enter"].includes(dialog.kind)
                    ? "editMark"
                    : dialog.kind === "Official result"
                      ? "official"
                      : "reject"
              }
              initial={dialog.row ? { ...dialog.row } : undefined}
              save={save}
            />
          ) : (
            <Confirm save={save} />
          )}
        </Modal>
      )}
    </>
  );
}
