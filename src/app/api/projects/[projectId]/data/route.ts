import { NextResponse, type NextRequest } from "next/server";
import { LEDGER_COLLECTIONS } from "@/lib/ledger";
import { requireProjectAccess } from "@/lib/server/access";
import { loadRecords } from "@/lib/server/record-store";

/**
 * A project with the entries every app tab needs, in one request. With `?v=` set to the version the phone
 * already has (the project's updatedAt), the answer is just "unchanged" when nothing is new.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/projects/[projectId]/data">) {
  const { projectId } = await params;
  const have = request.nextUrl.searchParams.get("v");
  const load = () => loadRecords(projectId, LEDGER_COLLECTIONS);
  // A phone that has nothing yet certainly needs the entries, so they load alongside the access check.
  const early = have ? null : load();
  early?.catch(() => {}); // reported below, unless access is refused first
  const result = await requireProjectAccess(projectId, "read");
  if (!result.ok) return result.response;
  const { project, role } = result.access;
  if (have === project.updatedAt) return NextResponse.json({ unchanged: true });
  return NextResponse.json({ project: { ...project, role }, records: await (early ?? load()) });
}
