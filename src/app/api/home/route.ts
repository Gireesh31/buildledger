import { NextResponse, type NextRequest } from "next/server";
import { LEDGER_COLLECTIONS } from "@/lib/ledger";
import { listAccessibleProjects } from "@/lib/server/access";
import { listRecordsForProjects } from "@/lib/server/record-store";
import { getCurrentUser } from "@/lib/server/session";
import { homeVersion } from "@/lib/version";

/**
 * The app's dashboard in one request: every project with its entries. With `?v=` set to the version the phone
 * already has, the answer is just "unchanged" when nothing is new.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const projects = await listAccessibleProjects(user);
  const version = homeVersion(projects);
  if (request.nextUrl.searchParams.get("v") === version) return NextResponse.json({ unchanged: true });
  const records = await listRecordsForProjects(projects.map((p) => p.project.id), LEDGER_COLLECTIONS);
  return NextResponse.json({ version, projects: projects.map(({ project, role }) => ({ project: { ...project, role }, records: records[project.id] })) });
}
