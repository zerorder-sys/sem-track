import { z } from "zod";
import { body, protectedRoute, success } from "@/lib/http";
import { filterInput, id } from "@/lib/validation";
import { check, Problem, requireValue } from "@/lib/errors";
import { Correction, User } from "@/models";
import { accountAction, createStudent, editStudent, listStudents, studentFields } from "@/services/accounts";
import {
  assign,
  catalogItem,
  cloneSemester,
  isResource,
  listCatalog,
  options,
  otherList,
  promote,
  readSettings,
  saveCatalog,
  saveSettings,
} from "@/services/catalog";
import { importCsv, studentHeader, subjectHeader } from "@/services/imports";
import {
  bulkVerify,
  enterAdministrativeMark,
  markHistory,
  resolveCorrection,
  reviewMark,
} from "@/services/marks";
import { adminDashboard } from "@/services/dashboard";
import { pagedMarks } from "@/services/ledger";
import { exportReport } from "@/services/reports";
import { attest } from "@/services/official";
import { issueCodes } from "@/services/cohort";
import { createStaff, editStaff, listStaff, staffAction, staffFields } from "@/services/staff";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
async function handle(req: Request, ctx: Context) {
  return protectedRoute(req, ["ADMIN", "MANAGER"], async (actor) => {
    const parts = (await ctx.params).path,
      [resource, key, action] = parts;
    check(
      !["accounts", "settings"].includes(resource) || actor.role === "ADMIN",
      "Access denied",
      403,
    );
    if (parts.length > 3) throw new Problem(404, "Route not found");
    const f = filterInput.parse(Object.fromEntries(new URL(req.url).searchParams)),
      method = req.method;
    if (method === "GET") {
      if (!key) {
        if (resource === "dashboard" || resource === "analytics") return adminDashboard(actor, f);
        if (resource === "students") return listStudents(f);
        if (resource === "accounts") return listStaff(actor, f);
        if (resource === "options") return options();
        if (resource === "settings") return readSettings();
        if (resource === "reports") return exportReport(actor, f);
        if (resource === "marks") return pagedMarks(actor, f);
        if (isResource(resource)) return listCatalog(resource, f);
        return otherList(resource, f);
      }
      if (["students", "subjects"].includes(resource) && key === "template" && !action)
        return new Response((resource === "students" ? studentHeader : subjectHeader) + "\r\n", {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="${resource}-template.csv"`,
            "Cache-Control": "private, no-store",
          },
        });
      if (resource === "marks" && action === "history") return markHistory(actor, key);
      if (resource === "correction-requests" && !action)
        return requireValue(await Correction.findById(id.parse(key)).lean());
      if (resource === "students" && !action)
        return requireValue(await User.findOne({ _id: id.parse(key), role: "STUDENT" }).select(studentFields).lean());
      if (resource === "accounts" && !action)
        return requireValue(
          await User.findOne({ _id: id.parse(key), role: { $in: ["ADMIN", "MANAGER"] } }).select(staffFields).lean(),
        );
      if (isResource(resource) && !action) return catalogItem(resource, key);
    } else if (method === "DELETE" && key && !action) {
      if (resource === "students") return accountAction(actor, key, "archive", {});
      if (resource === "accounts") return staffAction(actor, key, "archive", {});
      if (resource === "examinations")
        return saveCatalog(actor, resource, { isLocked: true, submissionsEnabled: false }, key);
      if (isResource(resource))
        return saveCatalog(
          actor,
          resource,
          resource === "semesters" ? { status: "ARCHIVED" } : { isActive: false },
          key,
        );
    } else {
      const value = await body(req);
      if (method === "POST") {
        if (!key) {
          if (resource === "marks") return success(await enterAdministrativeMark(actor, value), 201);
          if (resource === "students") return success(await createStudent(actor, value), 201);
          if (resource === "accounts") return success(await createStaff(actor, value), 201);
          if (resource === "offerings") return success(await assign(actor, value), 201);
          if (resource === "official-results") return success(await attest(actor, value), 201);
          if (isResource(resource)) return success(await saveCatalog(actor, resource, value), 201);
        }
        if ((resource === "students" || resource === "subjects") && key === "import" && !action)
          return importCsv(actor, resource, value);
        if (resource === "classes" && key === "promote" && !action) return promote(actor, value);
        if (resource === "classes" && key === "issue-codes" && !action) return issueCodes(actor, value);
        if (resource === "semesters" && action === "clone") return cloneSemester(actor, key, value);
        if (
          resource === "students" &&
          (action === "reset-password" || action === "revoke" || action === "archive")
        )
          return accountAction(actor, key, action, value);
        if (
          resource === "accounts" &&
          (action === "reset-password" || action === "revoke" || action === "archive")
        )
          return staffAction(actor, key, action, value);
        if (resource === "examinations" && action === "lock")
          return saveCatalog(actor, resource, z.strictObject({ isLocked: z.boolean() }).parse(value), key);
        if (resource === "marks" && key === "bulk-verify" && !action) return bulkVerify(actor, value);
        if (resource === "marks" && action === "verify")
          return reviewMark(actor, key, {
            ...z.strictObject({ version: z.number().int() }).parse(value),
            action: "VERIFY",
          });
        if (resource === "correction-requests" && action === "review")
          return resolveCorrection(actor, key, value);
      }
      if (method === "PATCH" && !action) {
        if (resource === "settings" && !key) return saveSettings(actor, value);
        if (key) {
          if (resource === "correction-requests") return resolveCorrection(actor, key, value);
          if (resource === "students") return editStudent(actor, key, value);
          if (resource === "accounts") return editStaff(actor, key, value);
          if (resource === "marks") return reviewMark(actor, key, value);
          if (isResource(resource)) return saveCatalog(actor, resource, value, key);
        }
      }
    }
    throw new Problem(404, "Route not found");
  });
}
export { handle as GET, handle as PATCH, handle as POST, handle as DELETE };
