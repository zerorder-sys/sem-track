import { Subject } from "@/models";
import type { SubjectReference } from "@/types/academic";

export async function subjectReference(departmentId: string | null): Promise<SubjectReference[]> {
  const subjects = await Subject.find({
    isActive: true,
    ...(departmentId ? { departmentId } : {}),
  })
    .select("code name credits")
    .sort("code")
    .lean();
  return subjects.map((subject) => ({
    code: subject.code,
    name: subject.name,
    credits: subject.credits ?? 0,
  }));
}
