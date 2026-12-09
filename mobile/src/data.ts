import { File, Paths } from "expo-file-system";
import { useFocusEffect, useGlobalSearchParams, useLocalSearchParams } from "expo-router";
import { createContext, useCallback, useContext, useRef, useState, useSyncExternalStore } from "react";
import type { CollectionName } from "@/lib/collections";
import { getCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/format";
import type { LEDGER_COLLECTIONS } from "@/lib/ledger";
import type { LedgerRecord, Project, ProjectRole } from "@/lib/types";
import { api, errorMessage } from "./api";

/** The open project's id, set once by the project layout so every tab sees it (tab screens can lose route params). */
export const ProjectIdContext = createContext("");

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The id from the route, for the project layout itself. */
export function useRouteProjectId() {
  const local = useLocalSearchParams<{ id?: string | string[] }>();
  const global = useGlobalSearchParams<{ id?: string | string[] }>();
  return first(local.id) || first(global.id);
}

/** The open project's id, inside any screen of a project. */
export function useProjectId() {
  const fromLayout = useContext(ProjectIdContext);
  const fromRoute = useRouteProjectId();
  return fromLayout || fromRoute;
}

export type ProjectWithRole = Project & { role: ProjectRole };

/**
 * Last data each screen showed, so coming back to it is instant, and saved in the app's own storage
 * so the next launch opens straight onto it too (then refreshes). Cleared on sign-out.
 */
const loadCache = new Map<string, unknown>();
const CACHE_VERSION = 3;

const cacheFile = (() => {
  try {
    return new File(Paths.document, "buildledger-cache.json");
  } catch {
    return null; // e.g. the web preview: in-memory only
  }
})();

// Read once at startup, before the first screen draws.
try {
  if (cacheFile?.exists) {
    const saved = JSON.parse(cacheFile.textSync()) as { v?: number; entries?: Record<string, unknown> };
    if (saved.v === CACHE_VERSION && saved.entries) for (const [key, value] of Object.entries(saved.entries)) loadCache.set(key, value);
  }
} catch {
  // A damaged cache only costs one normal load.
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveSoon() {
  if (!cacheFile) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    cacheFile.write(JSON.stringify({ v: CACHE_VERSION, entries: Object.fromEntries(loadCache) })).catch(() => {});
  }, 1500); // once things are quiet, not while a screen is opening
}

export function getCached<T>(key: string): T | undefined {
  return loadCache.get(key) as T | undefined;
}

export function setCached(key: string, value: unknown) {
  loadCache.set(key, value);
  announce();
}

/** Tells the screens something saved has changed, and writes it to the phone. */
function announce() {
  listeners.forEach((changed) => changed());
  saveSoon();
}

const listeners = new Set<() => void>();
const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};

/** A saved value that keeps the screen up to date when it changes, whichever screen changed it. */
function useCached<T>(key: string): T | undefined {
  const read = () => loadCache.get(key) as T | undefined;
  return useSyncExternalStore(subscribe, read, read);
}

export function clearLoadCache() {
  loadCache.clear();
  clearTimeout(saveTimer);
  try {
    if (cacheFile?.exists) cacheFile.delete();
  } catch {
    // Nothing saved, or already gone.
  }
}

/**
 * Loads data when a screen opens and again each time you come back to it, so it's never stale.
 * With a `cacheKey`, the screen first shows what it showed last time and refreshes in the background.
 * `reload` also drives pull-to-refresh.
 */
export function useLoad<T>(load: () => Promise<T>, cacheKey?: string) {
  const [data, setData] = useState<T | undefined>(() => (cacheKey ? (loadCache.get(cacheKey) as T | undefined) : undefined));
  const keyRef = useRef(cacheKey);
  keyRef.current = cacheKey;
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      const fresh = await loadRef.current();
      if (keyRef.current) setCached(keyRef.current, fresh);
      setData(fresh);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { data, error, refreshing, reload, onRefresh: () => reload(true) };
}

/** A project with the entries its tabs and totals are worked out from. */
export interface ProjectData {
  project: ProjectWithRole;
  records: Record<(typeof LEDGER_COLLECTIONS)[number], LedgerRecord[]>;
}
const projectKey = (projectId: string) => `project:${projectId}`;

/** Saves a project's entries, unless the phone already has newer ones (replies can arrive out of order). */
function keepProject(entry: ProjectData) {
  const have = getCached<ProjectData>(projectKey(entry.project.id));
  if (!have || entry.project.updatedAt >= have.project.updatedAt) loadCache.set(projectKey(entry.project.id), entry);
}

/** Requests under way. Opening a project asks from its header and its tab at the same moment: one request serves both. */
const underWay = new Map<string, Promise<void>>();

/**
 * Refreshes when a screen opens, when you come back to it, and on pull-to-refresh; what's saved shows meanwhile.
 * `reload` (after saving something) always asks again, as a request already under way may have missed the change.
 */
function useRefresh(key: string, load: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(load);
  latest.current = load;
  const refresh = useCallback(async (pull: boolean, share: boolean) => {
    if (pull) setRefreshing(true);
    try {
      let request = share ? underWay.get(key) : undefined;
      if (!request) {
        request = latest.current().finally(() => underWay.get(key) === request && underWay.delete(key));
        underWay.set(key, request);
      }
      await request;
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (pull) setRefreshing(false);
    }
  }, [key]);
  const reload = useCallback((pull = false) => refresh(pull, false), [refresh]);
  useFocusEffect(
    useCallback(() => {
      void refresh(false, true);
    }, [refresh]),
  );
  return { error, refreshing, reload, onRefresh: () => reload(true) };
}

/**
 * The open project. The phone keeps one copy, shared by the dashboard and every tab, so a tab opens at once and a
 * saved entry shows in every total straight away. Refreshing asks only "anything newer than what I have?".
 */
export function useProjectData(projectId: string) {
  const data = useCached<ProjectData>(projectKey(projectId));
  const state = useRefresh(projectKey(projectId), async () => {
    if (!projectId) return;
    const have = getCached<ProjectData>(projectKey(projectId))?.project.updatedAt;
    const fresh = await api<ProjectData | { unchanged: true }>(`/api/projects/${projectId}/data${have ? `?v=${encodeURIComponent(have)}` : ""}`);
    if ("unchanged" in fresh) return;
    keepProject(fresh);
    announce();
  });
  return { data, ...state };
}

/** Every project for the dashboard, in one request, which also fills each project's saved copy. */
export function useHome() {
  const home = useCached<{ version: string; ids: string[] }>("home");
  // Redraws when any of the projects changes too.
  const versions = () => home?.ids.map((id) => getCached<ProjectData>(projectKey(id))?.project.updatedAt).join();
  useSyncExternalStore(subscribe, versions, versions);
  const state = useRefresh("home", async () => {
    const have = getCached<{ version: string }>("home")?.version;
    const fresh = await api<{ version: string; projects: ProjectData[] } | { unchanged: true }>(`/api/home${have ? `?v=${encodeURIComponent(have)}` : ""}`);
    if ("unchanged" in fresh) return;
    fresh.projects.forEach(keepProject);
    setCached("home", { version: fresh.version, ids: fresh.projects.map((p) => p.project.id) });
  });
  const projects = home?.ids.flatMap((id) => getCached<ProjectData>(projectKey(id)) ?? []);
  return { projects, ...state };
}

/** The open project's currency code, from the saved copy (rupees until it has loaded). */
export function useProjectCurrency(): string | undefined {
  return useCached<ProjectData>(projectKey(useProjectId()))?.project.currency;
}

/** Formats amounts in the open project's currency: money(1200) → "₹1,200", money(12.5, true) → "₹12.50". */
export function useMoney(): (value: number | undefined, precise?: boolean) => string {
  const currency = useProjectCurrency();
  return (value, precise = false) => formatMoney(value, currency, precise);
}

/** The symbol for amount boxes in the open project ("₹", "$", "AED"). */
export function useCurrencySymbol(): string {
  return getCurrency(useProjectCurrency()).symbol;
}

export const loadProject = (projectId: string) => api<ProjectWithRole>(`/api/projects/${projectId}`);

/** The project for screens that only need its name and your role: the saved copy when there is one. */
export const knownProject = async (projectId: string) => getCached<ProjectData>(projectKey(projectId))?.project ?? loadProject(projectId);

export const loadRecords = (projectId: string, collection: CollectionName) => api<LedgerRecord[]>(`/api/projects/${projectId}/records/${collection}`);

export const canWrite = (role: ProjectRole | undefined) => role === "owner" || role === "editor";
