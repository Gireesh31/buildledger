import { NextResponse } from "next/server";
import { featureForCollection } from "@/lib/app-config";
import { featureOff } from "@/lib/server/app-settings";
import { isCollectionName } from "@/lib/collections";
import { requireProjectAccess } from "@/lib/server/access";
import { updateProject } from "@/lib/server/project-store";
import { deleteRecord, getRecord, recordExists, replaceRecord } from "@/lib/server/record-store";
import { parseRecord } from "@/lib/validation";

type Context = RouteContext<"/api/projects/[projectId]/records/[collection]/[recordId]">;

const notFound = (what: string) => NextResponse.json({ error: `${what} not found.` }, { status: 404 });

export async function PUT(request: Request, { params }: Context) {
  const { projectId, collection, recordId } = await params;
  if (!isCollectionName(collection)) return notFound("Collection");
  const result = await requireProjectAccess(projectId, "write");
  if (!result.ok) return result.response;
  const off = await featureOff(featureForCollection(collection));
  if (off) return off;

  const [body, saved] = await Promise.all([request.json().catch(() => null), getRecord(collection, projectId, recordId)]);
  if (!saved) return notFound("Record");
  // With the entry as saved, so its earlier payments stay as they were.
  const parsed = await parseRecord(collection, body, (ref, id) => recordExists(ref, projectId, id), saved);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const record = await replaceRecord(collection, projectId, recordId, parsed.values);
  if (!record) return notFound("Record");
  await updateProject(projectId, {});
  return NextResponse.json(record);
}

export async function DELETE(_request: Request, { params }: Context) {
  const { projectId, collection, recordId } = await params;
  if (!isCollectionName(collection)) return notFound("Collection");
  const result = await requireProjectAccess(projectId, "write");
  if (!result.ok) return result.response;
  const off = await featureOff(featureForCollection(collection));
  if (off) return off;

  if (!(await deleteRecord(collection, projectId, recordId))) return notFound("Record");
  await updateProject(projectId, {});
  return new NextResponse(null, { status: 204 });
}
