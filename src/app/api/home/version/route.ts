import { NextResponse } from "next/server";
import { listAccessibleProjects } from "@/lib/server/access";
import { getCurrentUser } from "@/lib/server/session";
import { homeVersion } from "@/lib/version";

/** Like a project's version, for the dashboard. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  return NextResponse.json({ version: homeVersion(await listAccessibleProjects(user)) });
}
