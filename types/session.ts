export type Role = "ADMIN" | "MANAGER" | "STUDENT";
export interface Actor {
  id: string;
  role: Role;
  fullName: string;
  username: string;
  sessionVersion: number;
  workspace?: string;
  mustChangePassword: boolean;
  canSkipPasswordChange: boolean;
  departmentId: string | null;
  batchId: string | null;
  classId: string | null;
  currentSemesterId: string | null;
}
