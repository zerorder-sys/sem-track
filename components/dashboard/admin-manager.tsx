"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Upload, Download } from "lucide-react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { api, message, query, useResource } from "@/lib/client";
import { human, dateLabel } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, Heading, LoadError, Loading } from "@/components/ui/common";
import { Modal } from "@/components/ui/dialog";
import { PasswordField } from "@/components/ui/password-field";
import { DataTable, Pages } from "@/components/tables/data-table";
import { RecordForm, type Values } from "@/components/forms/fields";
import {
  FilterBar,
  itemName,
  source,
  type Options,
  type Item,
  type FilterMap,
} from "@/components/forms/filters";
const labels: Record<string, string> = {
  accounts: "Staff accounts",
  classes: "Classes and batches",
  schemes: "Academic settings",
  "audit-logs": "Activity logs",
  offerings: "Subject assignments",
};
const columns: Record<string, string[]> = {
  students: ["fullName", "username", "rollNumber", "classId", "isActive"],
  accounts: ["fullName", "username", "role", "isActive", "lastLoginAt"],
  classes: ["name", "departmentId", "batchId", "currentSemesterId", "isActive"],
  batches: ["name", "admissionYear", "graduationYear", "curriculumSchemeId"],
  departments: ["name", "code", "isActive"],
  semesters: ["semesterNumber", "academicYear", "batchId", "status"],
  subjects: ["code", "name", "type", "credits", "isActive"],
  offerings: ["subjectId", "classId", "semesterId"],
  examinations: [
    "examinationName",
    "subjectId",
    "classId",
    "maximumMarks",
    "attemptNumber",
    "deadline",
    "isLocked",
  ],
  schemes: ["name", "version", "regulationYear", "isVerified", "isActive"],
  announcements: ["title", "priority", "publishedAt", "expiresAt", "isActive"],
  "audit-logs": ["action", "entityType", "reason", "createdAt"],
};
type Dialog = { kind: string; title: string; item?: Item };
type IssuedCredential = { username: string } & ({ temporaryPassword: string } | { accessCode: string });
type SaveResult = { username?: string; temporaryPassword?: string; credentials?: IssuedCredential[] };
export function display(v: unknown) {
  if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return JSON.stringify(v, null, 2);
  return String(v);
}
export function AdminManager({ section, reportsPath }: { section: string; reportsPath: string }) {
  const router = useRouter();
  const [resource, setResource] = useState(section),
    [filters, setFilters] = useState<FilterMap>(
      section === "students" ? { sort: "rollNumber" } : {},
    ),
    [page, setPage] = useState(1),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [issuedCredentials, setIssuedCredentials] = useState<IssuedCredential[] | null>(null);
  const [edition, setEdition] = useState(0);
  const base = "/api/admin/" + resource,
    list = useResource<{ items: Item[]; total: number; limit: number }>(
      base + query({ ...filters, page, limit: 20 }),
    ),
    opt = useResource<Options>(resource === "accounts" ? null : "/api/admin/options");
  const readonly = resource === "audit-logs" || resource === "offerings";
  function done(result: SaveResult) {
    setDialog(null);
    list.refresh();
    opt.refresh();
    setEdition((i) => i + 1);
    if (result.credentials) setIssuedCredentials(result.credentials);
    else if (result.username && result.temporaryPassword)
      setIssuedCredentials([{ username: result.username, temporaryPassword: result.temporaryPassword }]);
    toast.success("Changes saved");
  }
  function show(kind: string, title: string, item?: Item) {
    setDialog({ kind, title, item });
  }
  function act(item: Item, action: string) {
    const names: Record<string, string> = {
      edit: "Edit record",
      view: "Record details",
      "reset-password": "Reset student password",
      revoke: "Revoke all sessions",
      archive: "Archive student",
      lock: "Change examination lock",
      clone: "Clone semester configuration",
    };
    if (action === "report") {
      router.push(reportsPath + query({ studentId: item._id }));
      return;
    }
    if (resource === "accounts") {
      names["reset-password"] = "Reset staff password";
      names.archive = "Archive staff account";
    }
    show(action, names[action] ?? human(action), item);
  }
  const defs: ColumnDef<Item>[] = (columns[resource] ?? []).map((k) => ({
    accessorKey: k,
    header: human(k.replace(/Id$/, "")),
    cell: ({ row }) => {
      const v = row.original[k];
      if (source[k]) {
        const item = opt.data?.[source[k]]?.find((o) => o._id === v);
        return item ? itemName(item) : "—";
      }
      if (["createdAt", "publishedAt", "deadline", "expiresAt", "lastLoginAt"].includes(k))
        return dateLabel(v as string);
      if (k === "status" || typeof v === "boolean")
        return <Badge tone={v === true ? "cyan" : ""}>{display(v)}</Badge>;
      return display(v);
    },
  }));
  defs.push({
    id: "actions",
    header: "Actions",
    cell: ({ row }) => (
      <select
        aria-label={`Actions for ${itemName(row.original)}`}
        value=""
        onChange={(e) => act(row.original, e.target.value)}
      >
        <option value="">Actions…</option>
        <option value="view">Details</option>
        {!readonly && <option value="edit">Edit</option>}
        {resource === "students" &&
          ["reset-password", "report", "revoke", "archive"].map((a) => (
            <option key={a} value={a}>
              {human(a)}
            </option>
          ))}
        {resource === "accounts" &&
          ["reset-password", "revoke", "archive"].map((a) => (
            <option key={a} value={a}>
              {human(a)}
            </option>
          ))}
        {resource === "examinations" && (
          <option value="lock">{row.original.isLocked ? "Unlock" : "Lock"}</option>
        )}
        {resource === "semesters" && <option value="clone">Clone configurations</option>}
      </select>
    ),
  });
  const setFilter = (f: FilterMap) => {
    setFilters(f);
    setPage(1);
  };
  async function save(v: Values) {
    if (!dialog) return;
    const key = dialog.item ? `/${dialog.item._id}` : "";
    let path = base,
      method = "POST";
    switch (dialog.kind) {
      case "edit":
        path += key;
        method = "PATCH";
        break;
      case "assign":
        path = "/api/admin/offerings";
        break;
      case "promote":
      case "issue-codes":
        path = "/api/admin/classes/" + dialog.kind;
        break;
      case "clone":
      case "reset-password":
      case "revoke":
      case "archive":
        path += key + "/" + dialog.kind;
        break;
      case "lock":
        path += key + "/lock";
        v = { isLocked: !dialog.item?.isLocked };
        break;
    }
    done(await api<SaveResult>(path, method, v));
  }
  const tabNames =
    section === "classes" ? ["classes", "batches"] : section === "subjects" ? ["subjects", "offerings"] : [];
  const filterKeys: Record<string, string[]> = {
    students: ["departmentId", "batchId", "classId", "semesterId"],
    accounts: [],
    classes: ["departmentId", "batchId"],
    semesters: ["batchId"],
    subjects: ["departmentId"],
    examinations: ["classId", "semesterId", "subjectId"],
    offerings: ["classId", "semesterId", "subjectId"],
  };
  return (
    <>
      <Heading
        kicker="ADMINISTRATION / RECORDS"
        title={labels[section] ?? human(section)}
        description={
          section === "schemes"
            ? "Versioned curricula, grade boundaries and calculation rules."
            : "Manage institutional records and their academic assignments."
        }
      >
        <div className="actions">
          {["students", "subjects"].includes(resource) && (
            <Button variant="secondary" onClick={() => show("import", "Import CSV")}>
              <Upload size={15} />
              Import CSV
            </Button>
          )}
          {resource !== "audit-logs" && (
            <Button
              onClick={() =>
                show(
                  resource === "offerings" ? "assign" : "create",
                  resource === "offerings"
                    ? "Assign subject"
                    : `Create ${resource === "classes" ? "class" : resource.replace(/s$/, "")}`,
                )
              }
            >
              <Plus size={15} />
              {resource === "offerings" ? "Assign" : "Create"}
            </Button>
          )}
        </div>
      </Heading>
      {tabNames.length > 0 && (
        <div className="tabs" role="tablist">
          {tabNames.map((t) => (
            <button
              role="tab"
              aria-selected={resource === t}
              key={t}
              onClick={() => {
                setResource(t);
                setPage(1);
                setFilters({});
              }}
            >
              {human(t)}
            </button>
          ))}
        </div>
      )}
      {resource === "classes" && (
        <div className="toolbar">
          <Button variant="secondary" onClick={() => show("promote", "Promote eligible students")}>
            Promote class
          </Button>
          <Button variant="secondary" onClick={() => show("issue-codes", "Issue private class access codes")}>
            Issue class access codes
          </Button>
        </div>
      )}
      {resource === "subjects" && (
        <div className="toolbar">
          <Button variant="secondary" onClick={() => show("assign", "Assign subject to class and semester")}>
            Assign subject
          </Button>
        </div>
      )}
      <FilterBar
        value={filters}
        onChange={setFilter}
        keys={filterKeys[resource] ?? []}
        search={resource !== "offerings"}
        sortOptions={
          resource === "students"
            ? [
                { value: "rollNumber", label: "Roll number (A–Z)" },
                { value: "recent", label: "Newest first" },
              ]
            : undefined
        }
      />
      {list.error ? (
        <LoadError error={list.error} retry={list.refresh} />
      ) : !list.data ? (
        <Loading />
      ) : (
        <section className="table-panel">
          <DataTable rows={list.data.items} columns={defs} />
          <Pages {...list.data} page={page} onPage={setPage} />
        </section>
      )}
      {dialog && (
        <Modal
          open
          close={() => setDialog(null)}
          title={dialog.title}
          description={
            dialog.kind === "view"
              ? "Persisted record and configuration."
              : dialog.kind === "clone"
                ? "Copy assignments into a different, existing semester. Dates and locks are not copied."
                : dialog.kind === "promote"
                  ? "Move active students in the class’s current semester to the next active semester."
                  : "Changes apply to the selected records."
          }
        >
          {dialog.kind === "view" ? (
            <pre className="code">{JSON.stringify(dialog.item, null, 2)}</pre>
          ) : dialog.kind === "import" ? (
            <CsvImport base={base} done={done} />
          ) : ["revoke", "archive", "lock"].includes(dialog.kind) ? (
            <Confirm save={() => save({})} />
          ) : opt.error ? (
            <LoadError error={opt.error} retry={opt.refresh} />
          ) : resource !== "accounts" && !opt.data ? (
            <Loading />
          ) : (
            <RecordForm
              key={`${dialog.kind}-${edition}`}
              kind={
                ["edit", "create"].includes(dialog.kind)
                  ? resource
                  : dialog.kind === "assign"
                    ? "offerings"
                    : dialog.kind
              }
              edit={dialog.kind === "edit"}
              initial={["edit", "clone"].includes(dialog.kind) ? dialog.item : {}}
              options={opt.data}
              save={save}
              label={dialog.kind === "create" ? "Create record" : "Confirm changes"}
            />
          )}
        </Modal>
      )}
      {issuedCredentials !== null && (
        <Modal
          open
          close={() => setIssuedCredentials(null)}
          title="Private credentials"
          description="Available until you close this dialog. Reveal each credential only for its account owner."
        >
          <div className="stack">
            {issuedCredentials.map((credential) => {
              const isPassword = "temporaryPassword" in credential;
              return (
                <PasswordField
                  key={credential.username}
                  label={`${isPassword ? "Temporary password" : "Access code"} for ${credential.username}`}
                  value={isPassword ? credential.temporaryPassword : credential.accessCode}
                  autoComplete="off"
                  readOnly
                />
              );
            })}
            {!issuedCredentials.length && <p>No new credentials were issued.</p>}
            <Button onClick={() => setIssuedCredentials(null)}>Done</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Confirm({ save }: { save: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <p>This action takes effect immediately.</p>
      {error && <p className="error">{error}</p>}
      <div className="form-end">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await save();
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Confirm
        </Button>
      </div>
    </>
  );
}
function CsvImport({ base, done }: { base: string; done: (v: SaveResult) => void }) {
  const [csv, setCsv] = useState(""),
    [preview, setPreview] = useState<{
      preview: Values[];
      errors: { row: number; message: string }[];
      valid: number;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="stack">
      <Link prefetch={false} href={base + "/template"} className="btn btn-secondary" download>
        <Download size={14} /> Download template
      </Link>
      <label>
        CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            setPreview(null);
            setCsv(file ? await file.text() : "");
          }}
        />
      </label>
      {preview && (
        <>
          <Badge>{preview.valid} valid rows</Badge>
          <pre className="code">{preview.preview.map((r) => Object.values(r).join(" · ")).join("\n")}</pre>
          {preview.errors.map((e) => (
            <p className="error" key={e.row}>
              Row {e.row}: {e.message}
            </p>
          ))}
        </>
      )}
      {error && <p className="error">{error}</p>}
      <Button
        disabled={busy || !csv || !!preview?.errors.length}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            if (preview) done(await api(base + "/import", "POST", { csv, commit: true }));
            else setPreview(await api(base + "/import", "POST", { csv, commit: false }));
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {preview ? "Create validated records" : "Validate and preview"}
      </Button>
    </div>
  );
}
