import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/server/access";

/** Changes whenever anything in the project does, so a page already on screen can tell if it's still the latest. */
export async function GET(_request: Request, { params }: RouteContext<"/api/projects/[projectId]/version">) {
  const { projectId } = await params;
  const result = await requireProjectAccess(projectId, "read");
  if (!result.ok) return result.response;
  return NextResponse.json({ version: result.access.project.updatedAt });
}
