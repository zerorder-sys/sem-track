"use client";
import { useEffect, useState } from "react";
import { useResource } from "@/lib/client";
import { human } from "@/lib/utils";
export type Item = Record<string, unknown> & { _id: string };
export type Options = Record<string, Item[]>;
export type FilterMap = Record<string, string>;
export const source: Record<string, string> = {
  departmentId: "departments",
  batchId: "batches",
  classId: "classes",
  semesterId: "semesters",
  currentSemesterId: "semesters",
  subjectId: "subjects",
  curriculumSchemeId: "schemes",
  examinationId: "examinations",
  toClassId: "classes",
};
export function itemName(v: Item) {
  if (v.semesterNumber) return `S${v.semesterNumber} · ${v.academicYear}`;
  if (v.examinationName) return `${v.examinationName} · attempt ${v.attemptNumber}`;
  return [v.code, v.name ?? v.fullName, v.version ? `v${v.version}` : ""].filter(Boolean).join(" · ");
}
export function FilterBar({
  value,
  onChange,
  keys = ["departmentId", "batchId", "classId", "semesterId", "examinationId"],
  search = false,
  sortOptions,
}: {
  value: FilterMap;
  onChange: (f: FilterMap) => void;
  keys?: string[];
  search?: boolean;
  sortOptions?: { value: string; label: string }[];
}) {
  const { data } = useResource<Options>(keys.length ? "/api/admin/options" : null),
    [term, setTerm] = useState(value.q ?? "");
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (term !== (value.q ?? "")) onChange({ ...value, q: term });
    }, 300);
    return () => clearTimeout(timeout);
  }, [term, value, onChange]);
  return (
    <div className="toolbar">
      {search && (
        <label className="search">
          Search
          <input
            type="search"
            placeholder="Search records…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
      )}
      {sortOptions && (
        <label>
          Sort by
          <select
            value={value.sort ?? ""}
            onChange={(e) => onChange({ ...value, sort: e.target.value })}
          >
            {sortOptions.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {keys.map((k) => (
        <label key={k}>
          {human(k.replace(/Id$/, ""))}
          <select value={value[k] ?? ""} onChange={(e) => onChange({ ...value, [k]: e.target.value })}>
            <option value="">All</option>
            {(data?.[source[k]] ?? [])
              .filter((item) =>
                ["classId", "batchId", "departmentId", "semesterId", "subjectId"].every(
                  (key) => !value[key] || !item[key] || item[key] === value[key],
                ),
              )
              .map((it) => (
                <option value={it._id} key={it._id}>
                  {itemName(it)}
                  {k === "examinationId"
                    ? ` · ${data?.subjects.find((s) => s._id === it.subjectId)?.code ?? ""}`
                    : ""}
                </option>
              ))}
          </select>
        </label>
      ))}
    </div>
  );
}
