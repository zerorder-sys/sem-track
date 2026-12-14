"use client";
import { useState } from "react";
import { exampleAssessment, exampleScheme } from "@/lib/example-scheme";
import { examTypes, subjectTypes } from "@/lib/validation";
import { human } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { itemName, source, type Options } from "./filters";
export type Values = Record<string, unknown>;
type Field = {
  key: string;
  type?: "number" | "check" | "date" | "select" | "json" | "long" | "secret";
  choices?: readonly string[];
  optional?: boolean;
  initial?: unknown;
  label?: string;
  hideOnEdit?: boolean;
};
const field = (key: string, type?: Field["type"], initial?: unknown): Field => ({ key, type, initial });
const optional = (key: string, type?: Field["type"]): Field => ({ key, type, optional: true });
const choose = (key: string, choices: readonly string[]): Field => ({
  key,
  type: "select",
  choices,
  initial: choices[0],
});
const active = field("isActive", "check", true),
  dept = field("departmentId"),
  batch = field("batchId"),
  scheme = field("curriculumSchemeId"),
  cls = field("classId"),
  sem = field("semesterId"),
  sub = field("subjectId"),
  name = field("name"),
  reason = field("reason", "long");
const optionSections: Record<string, string> = {
  departments: "Departments",
  batches: "Classes and batches",
  classes: "Classes and batches",
  schemes: "Academic settings",
  semesters: "Semesters",
  subjects: "Subjects",
  examinations: "Examinations",
};
export const fieldSets: Record<string, Field[]> = {
  departments: [name, field("code"), active],
  batches: [
    name,
    field("admissionYear", "number", 2026),
    field("graduationYear", "number", 2030),
    scheme,
    active,
  ],
  classes: [name, dept, batch, optional("currentSemesterId"), active],
  semesters: [
    { ...field("semesterNumber", "number", 1), choices: ["1", "2", "3", "4", "5", "6", "7", "8"] },
    field("academicYear"),
    batch,
    scheme,
    optional("startDate", "date"),
    optional("endDate", "date"),
    choose("status", ["ACTIVE", "PLANNED", "ARCHIVED"]),
  ],
  subjects: [
    name,
    field("code"),
    field("credits", "number", 3),
    choose("type", subjectTypes),
    dept,
    scheme,
    field("assessmentRules", "json", exampleAssessment),
    optional("passCriteria", "json"),
    optional("gradingRules", "json"),
    active,
  ],
  schemes: [
    name,
    field("regulationYear", "number", 2026),
    field("gradingScale", "json", exampleScheme.gradingScale),
    field("passCriteria", "json", exampleScheme.passCriteria),
    field("calculationRules", "json", exampleScheme.calculationRules),
    optional("sourceReference"),
    field("isVerified", "check", false),
    active,
  ],
  examinations: [
    field("examinationName"),
    cls,
    sem,
    sub,
    choose("examinationType", examTypes),
    choose("group", ["INTERNAL", "EXTERNAL"]),
    field("maximumMarks", "number", 50),
    field("weightage", "number", 20),
    field("allowDecimals", "check", false),
    field("attemptNumber", "number", 1),
    optional("examDate", "date"),
    optional("opensAt", "date"),
    optional("deadline", "date"),
    field("submissionsEnabled", "check", true),
    field("isLocked", "check", false),
  ],
  students: [
    field("fullName"),
    field("username"),
    field("rollNumber"),
    optional("registrationNumber"),
    dept,
    batch,
    cls,
    field("currentSemesterId"),
    active,
    optional("initialPassword", "secret"),
  ],
  accounts: [
    field("fullName"),
    { ...field("username"), hideOnEdit: true },
    choose("role", ["MANAGER", "ADMIN"]),
    active,
    optional("initialPassword", "secret"),
  ],
  announcements: [
    field("title"),
    field("content", "long"),
    choose("priority", ["NORMAL", "IMPORTANT", "URGENT"]),
    optional("departmentId"),
    optional("batchId"),
    optional("classId"),
    field("publishedAt", "date"),
    optional("expiresAt", "date"),
    active,
  ],
  offerings: [cls, sem, sub],
  promote: [cls, sem],
  clone: [cls, field("toClassId"), sem],
  "issue-codes": [cls],
  "reset-password": [optional("password", "secret")],
  reject: [reason],
  editMark: [
    optional("marksObtained", "number"),
    choose("attendanceStatus", ["PRESENT", "ABSENT", "PENDING"]),
    reason,
  ],
  correction: [field("requestedMarks", "number"), reason],
  review: [reason],
  official: [
    field("enrollmentId"),
    field("attemptNumber", "number", 1),
    field("internalMarks", "number"),
    field("externalMarks", "number"),
    field("grade"),
    field("gradePoint", "number"),
    choose("resultStatus", ["PASS", "FAIL"]),
    field("sourceReference"),
  ],
  settings: [field("institutionName"), field("appName"), optional("logo", "long")],
};
const utcInput = (v: unknown) =>
  new Date(Number(new Date(String(v))) + 330 * 60000).toISOString().slice(0, 16);
export function RecordForm({
  kind,
  initial = {},
  options = {},
  save,
  label = "Save changes",
  edit = false,
}: {
  kind: string;
  initial?: Values;
  options?: Options;
  save: (v: Values) => Promise<void>;
  label?: string;
  edit?: boolean;
}) {
  const fields = fieldSets[kind].filter(
    (f) => !(edit && (f.key === "initialPassword" || f.hideOnEdit)),
  );
  const missingRequiredOptions = fields.some(
    (f) => source[f.key] && !f.optional && !(options[source[f.key]]?.length),
  );
  const [values, setValues] = useState<Values>(() => {
    const sourceValues =
      kind === "announcements" ? { ...initial, ...((initial.audience as Values) ?? {}) } : initial;
    return Object.fromEntries(
      fields.map((f) => {
        let v = sourceValues[f.key] ?? f.initial ?? (f.key === "publishedAt" ? new Date().toISOString() : "");
        if (f.type === "json" && v !== "") v = JSON.stringify(v, null, 2);
        if (f.type === "date" && v) v = utcInput(v);
        return [f.key, v];
      }),
    );
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const change = (k: string, v: unknown) => setValues((old) => ({ ...old, [k]: v }));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const v: Values = {};
          for (const f of fields) {
            const raw = values[f.key];
            if (raw === "" && f.optional) {
              if (f.type === "date" || f.type === "number" || f.type === "json" || source[f.key])
                v[f.key] = null;
              else if (!["password", "initialPassword"].includes(f.key)) v[f.key] = "";
              continue;
            }
            if (f.type === "date") v[f.key] = new Date(String(raw) + "+05:30").toISOString();
            else if (f.type === "number") v[f.key] = Number(raw);
            else if (f.type === "json") {
              try {
                v[f.key] = JSON.parse(String(raw));
              } catch {
                throw Error(`Invalid JSON in ${human(f.key)}`);
              }
            } else v[f.key] = raw;
          }
          if (kind === "announcements") {
            v.audience = { departmentId: v.departmentId, batchId: v.batchId, classId: v.classId };
            delete v.departmentId;
            delete v.batchId;
            delete v.classId;
          }
          await save(v);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Save failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-grid">
        {fields.map((f) => {
          const key = f.key,
            caption = f.label ?? human(key.replace(/Id$/, "")) + (f.type === "date" ? " (IST)" : ""),
            collection = source[key],
            noOptions = !!collection && !(options[collection]?.length);
          if (f.type === "check")
            return (
              <label className="check" key={key}>
                <input
                  type="checkbox"
                  checked={!!values[key]}
                  onChange={(e) => change(key, e.target.checked)}
                />
                {caption}
              </label>
            );
          const attrs = {
            value: String(values[key] ?? ""),
            required: !f.optional,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
              change(key, e.target.value),
          };
          if (f.type === "secret")
            return (
              <PasswordField
                key={key}
                name={key}
                label={caption}
                autoComplete="new-password"
                hint="Use at least 12 characters or leave empty to generate a secure temporary password."
                {...attrs}
              />
            );
          return (
            <label className={["json", "long"].includes(f.type ?? "") ? "wide" : ""} key={key}>
              {caption}
              {collection || f.type === "select" || f.choices ? (
                <select {...attrs} disabled={noOptions}>
                  <option value="">
                    {noOptions ? `No ${human(collection).toLowerCase()} available` : f.optional ? "Not set" : "Select…"}
                  </option>
                  {f.choices
                    ? f.choices.map((c) => <option key={c} value={c}>{key === "semesterNumber" ? `S${c}` : c}</option>)
                    : (options[collection] ?? []).map((o) => (
                        <option key={o._id} value={o._id}>
                          {itemName(o)}
                        </option>
                      ))}
                </select>
              ) : f.type === "json" || f.type === "long" ? (
                <textarea
                  {...attrs}
                  rows={f.type === "json" ? 6 : 3}
                  className={f.type === "json" ? "json-field" : ""}
                />
              ) : (
                <input
                  {...attrs}
                  step={f.type === "number" ? "any" : undefined}
                  type={f.type === "date" ? "datetime-local" : f.type === "number" ? "number" : "text"}
                  autoComplete="off"
                />
              )}
              {noOptions && (
                <small>
                  No {human(collection).toLowerCase()} have been created yet. Add them in {optionSections[collection]}.
                  {f.optional ? " This field can be left empty." : " Then reopen this form."}
                </small>
              )}
              {f.type === "json" && (
                <small>
                  {key === "assessmentRules"
                    ? "Weightage is the contribution in scaled points. Initial values are unverified examples."
                    : f.optional
                      ? "Leave empty to inherit the scheme."
                      : "Review the example configuration against your curriculum."}
                </small>
              )}
              {key === "logo" && <small>Optional PNG or WebP data URL, up to 100 KB encoded.</small>}
            </label>
          );
        })}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-end">
        <Button type="submit" disabled={busy || missingRequiredOptions}>
          {busy ? "Saving…" : label}
        </Button>
      </div>
    </form>
  );
}
