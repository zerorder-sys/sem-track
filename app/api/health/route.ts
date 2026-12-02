import { connect } from "@/lib/db";
import { User } from "@/models";
import { privateHeaders } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const mongoose = await connect();
    await mongoose.connection.db!.command({ ping: 1 });
    if (!(await User.exists({ role: "ADMIN", isActive: true }))) throw new Error("Not initialized");
    return Response.json({ success: true, data: { status: "ready" } }, { headers: privateHeaders });
  } catch {
    return Response.json(
      { success: false, error: { code: 503, message: "Service not ready" } },
      { status: 503, headers: privateHeaders },
    );
  }
}
