import type { Actor } from "./session";
declare module "next-auth" {
  interface Session {
    actor?: Actor;
  }
  interface User {
    sessionVersion?: number;
    loginId?: string;
    workspace?: string;
  }
}
declare module "next-auth/jwt" {
  interface JWT {
    sessionVersion?: number;
    loginId?: string;
    loginAt?: number;
    workspace?: string;
  }
}
