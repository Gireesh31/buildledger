import { NextResponse } from "next/server";
import { featureOff } from "@/lib/server/app-settings";
import { requireProjectAccess } from "@/lib/server/access";
import { updateProject } from "@/lib/server/project-store";
import { deleteInvite } from "@/lib/server/invite-store";

export async function DELETE(_request: Request, { params }: RouteContext<"/api/projects/[projectId]/invites/[inviteId]">) {
  const { projectId, inviteId } = await params;
  const result = await requireProjectAccess(projectId, "owner");
  if (!result.ok) return result.response;
  const off = await featureOff("team");
  if (off) return off;
  const deleted = await deleteInvite(projectId, inviteId);
  await updateProject(projectId, {}); // so pages already open elsewhere see the change
  return deleted
    ? new NextResponse(null, { status: 204 })
    : NextResponse.json({ error: "Invite not found." }, { status: 404 });
}
