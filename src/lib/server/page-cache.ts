import { cacheLife } from "next/cache";
import type { CollectionName } from "@/lib/collections";
import { homeVersion } from "@/lib/version";
import { getProjectAccess, listAccessibleProjects } from "./access";
import { listLiveAnnouncements, loadAppConfig } from "./app-settings";
import { listAttachments } from "./attachment-store";
import { LEDGER_COLLECTIONS } from "@/lib/ledger";
import { listRecordsForProjects, loadRecords } from "./record-store";
import { getCurrentUser } from "./session";

/**
 * Data for pages. "use cache: private" lets the browser prepare a page before it's tapped and reuse one you've
 * just seen, so moving around is instant. Nothing is kept on the server, and nothing is shared between people.
 * So that a reused page never leaves old totals on screen, each one carries a version, and KeepFresh asks the
 * server whether it's still the latest every time the page is shown.
 *
 * Only for pages: API routes check the session and read the database directly.
 */
const PAGE_LIFE = { stale: 300, revalidate: 300, expire: 3600 };

export async function pageUser() {
  "use cache: private";
  cacheLife(PAGE_LIFE);
  return getCurrentUser();
}

/** The signed-in user, their access to the project (null without any) and the admin's settings. */
export async function pageAccess(projectId: string) {
  "use cache: private";
  cacheLife(PAGE_LIFE);
  const [user, access, config] = await Promise.all([getCurrentUser(), getProjectAccess(projectId), loadAppConfig()]);
  return { user, access, config };
}

export async function pageRecords<const T extends CollectionName>(projectId: string, names: readonly T[]) {
  "use cache: private";
  cacheLife(PAGE_LIFE);
  return loadRecords(projectId, names);
}

export async function pageAttachments(projectId: string) {
  "use cache: private";
  cacheLife(PAGE_LIFE);
  return listAttachments(projectId);
}

/** Everything on the dashboard: every project with its entries, announcements and settings. */
export async function pageHome() {
  "use cache: private";
  cacheLife(PAGE_LIFE);
  const user = await getCurrentUser();
  if (!user) return null;
  const [projects, announcements, config] = await Promise.all([listAccessibleProjects(user), listLiveAnnouncements(), loadAppConfig()]);
  const records = await listRecordsForProjects(projects.map((p) => p.project.id), LEDGER_COLLECTIONS);
  return { user, announcements, config, version: homeVersion(projects), projects: projects.map((p) => ({ ...p, records: records[p.project.id] })) };
}
