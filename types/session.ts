export type Role = "ADMIN" | "STUDENT";
export interface Actor {
  id: string;
  role: Role;
  fullName: string;
  username: string;
  sessionVersion: number;
  mustChangePassword: boolean;
  departmentId: string | null;
  batchId: string | null;
  classId: string | null;
  currentSemesterId: string | null;
}
