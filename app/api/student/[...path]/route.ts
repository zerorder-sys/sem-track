import { z } from "zod";
import { body, protectedRoute, success } from "@/lib/http";
import { filterInput, id } from "@/lib/validation";
import { Problem } from "@/lib/errors";
import { page } from "@/lib/query";
import { Correction, User } from "@/models";
import { backlogList, cgpa, termHistory } from "@/lib/summary";
import { ledger, pagedMarks, profile, studentSemesters } from "@/services/ledger";
import { studentDashboard } from "@/services/dashboard";
import { markHistory, requestCorrection, saveMarks, withdrawCorrection } from "@/services/marks";
import { markRead, notices } from "@/services/notices";
import { exportReport } from "@/services/reports";
export const dynamic = "force-dynamic";
async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  return protectedRoute(req, "STUDENT", async (actor) => {
    const parts = (await ctx.params).path,
      [resource, key, action] = parts,
      f = filterInput.parse(Object.fromEntries(new URL(req.url).searchParams));
    if (parts.length > 3) throw new Problem(404, "Route not found");
    if (req.method === "GET") {
      if (resource === "semesters" && key && action === "subjects")
        return (await ledger(actor, { ...f, semesterId: id.parse(key) })).courses;
      if (resource === "marks" && action === "history") return markHistory(actor, key);
      if (!key) {
        if (resource === "dashboard" || resource === "performance") return studentDashboard(actor, f);
        if (resource === "profile") return profile(actor);
        if (resource === "semesters") return studentSemesters(actor);
        if (resource === "announcements" || resource === "notifications")
          return notices(actor, f, resource === "notifications");
        if (resource === "reports") return exportReport(actor, f);
        if (resource === "correction-requests") return page(Correction, { studentId: actor.id }, f);
        if (resource === "marks") return pagedMarks(actor, f);
        if (["results", "backlogs", "calculator"].includes(resource)) {
          const data = await ledger(actor, f);
          if (resource === "backlogs") return backlogList(data.courses);
          if (resource === "calculator") return data;
          return { courses: data.courses, history: termHistory(data.courses), cgpa: cgpa(data.courses) };
        }
      }
    } else if (req.method === "DELETE" && resource === "correction-requests" && key && !action) {
      return withdrawCorrection(actor, key);
    } else {
      const v = await body(req);
      if (req.method === "POST") {
        if (resource === "marks" && !action && (!key || key === "submit"))
          return saveMarks(actor, v, key === "submit");
        if (resource === "correction-requests" && !key)
          return success(await requestCorrection(actor, v), 201);
        if (resource === "notifications" && action === "read")
          return markRead(actor, key, z.strictObject({ announcement: z.boolean() }).parse(v).announcement);
      }
      if (req.method === "PATCH") {
        if (resource === "welcome" && !key) {
          z.strictObject({ skip: z.literal(true) }).parse(v);
          await User.updateOne({ _id: actor.id }, { suggestPasswordChange: false });
          return { skipped: true };
        }
        if (resource === "marks" && key && !action) return saveMarks(actor, v, false, id.parse(key));
        if (resource === "goal" && !key) {
          const goal = z.strictObject({ goal: z.number().min(0).max(10).nullable() }).parse(v);
          await User.updateOne({ _id: actor.id }, goal);
          return goal;
        }
      }
    }
    throw new Problem(404, "Route not found");
  });
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
