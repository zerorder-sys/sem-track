import type { Actor } from "./session";
declare module "next-auth" {
  interface Session {
    actor?: Actor;
  }
  interface User {
    sessionVersion?: number;
  }
}
declare module "next-auth/jwt" {
  interface JWT {
    sessionVersion?: number;
  }
}
