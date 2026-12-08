import type { Project } from "@/lib/types";

/** Changes whenever anything on the dashboard does: a project added or removed, or any entry in one saved or deleted. */
export const homeVersion = (projects: readonly { project: Project }[]) =>
  `${projects.length}:${projects.reduce((latest, { project }) => (project.updatedAt > latest ? project.updatedAt : latest), "")}`;
