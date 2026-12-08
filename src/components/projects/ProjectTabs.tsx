"use client";

import {
  BarChart3,
  ChevronDown,
  Images,
  LayoutDashboard,
  MoreHorizontal,
  NotebookPen,
  Package,
  Settings,
  Users,
  Truck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type MouseEventHandler } from "react";
import type { FeatureKey, Features } from "@/lib/app-config";

interface Tab {
  href: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  short?: string;
  icon: LucideIcon;
  color: string;
  /** Hidden when an admin switches this feature off. */
  feature?: FeatureKey;
}

// The everyday sections are always visible; the rest sit in the "More" menu at the corner.
// Icons share one quiet colour; the open section is marked in green.
const allMainTabs: Tab[] = [
  { href: "", label: "Overview", icon: LayoutDashboard, color: "text-foreground/55" },
  { href: "/materials", label: "Materials", icon: Package, color: "text-foreground/55" },
  { href: "/labour", label: "Labour", icon: Users, color: "text-foreground/55", feature: "labour" },
  { href: "/transport", label: "Transport", icon: Truck, color: "text-foreground/55", feature: "transport" },
];

const allMoreTabs: Tab[] = [
  { href: "/daily-log", label: "Daily log", icon: NotebookPen, color: "text-foreground/55", feature: "dailyLog" },
  { href: "/files", label: "Bills & photos", icon: Images, color: "text-foreground/55", feature: "files" },
  { href: "/reports", label: "Reports", icon: BarChart3, color: "text-foreground/55", feature: "reports" },
  { href: "/team", label: "Team", icon: UsersRound, color: "text-foreground/55", feature: "team" },
  { href: "/settings", label: "Settings", icon: Settings, color: "text-stone-500" },
];

export function ProjectTabs({ projectId, features }: { projectId: string; features: Features }) {
  const path = usePathname();
  // The tab just tapped lights up at once, without waiting for its page to be drawn.
  const [tapped, setTapped] = useState<{ from: string; to: string } | null>(null);
  if (tapped && tapped.from !== path) setTapped(null); // arrived (or went somewhere else)
  const pathname = tapped?.to ?? path;
  const onTap = (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) setTapped({ from: path, to });
  };
  const on = (tab: Tab) => !tab.feature || features[tab.feature] !== false;
  const mainTabs = allMainTabs.filter(on);
  const moreTabs = allMoreTabs.filter(on);
  const base = `/projects/${projectId}`;
  const isActive = (path: string) => (path === "" ? pathname === base : pathname.startsWith(`${base}${path}`));
  const activeMore = moreTabs.find((tab) => isActive(tab.href));

  return (
    <nav aria-label="Project sections" className="no-print">
      {/* Phones: five equal cells, icon over label. Wider screens: pills, with "More" at the right corner. */}
      <ul className="grid auto-cols-fr grid-flow-col gap-1 py-2 sm:flex sm:items-center sm:gap-1">
        {mainTabs.map((tab) => (
          <li key={tab.label}>
            <TabLink tab={tab} href={`${base}${tab.href}`} active={isActive(tab.href)} onTap={onTap(`${base}${tab.href}`)} />
          </li>
        ))}
        <li className="sm:ml-auto">
          <MoreMenu base={base} tabs={moreTabs} active={activeMore} isActive={isActive} />
        </li>
      </ul>
    </nav>
  );
}

function TabLink({ tab, href, active, onTap }: { tab: Tab; href: string; active: boolean; onTap: MouseEventHandler<HTMLAnchorElement> }) {
  const Icon = tab.icon;
  return (
    <Link
      href={href}
      prefetch // with its entries, so the section opens the moment it's tapped
      onClick={onTap}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] transition duration-200 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:py-2 sm:text-sm ${
        active ? "bg-foreground font-medium text-background" : "text-foreground/70 hover:bg-brand-soft hover:text-foreground"
      }`}
    >
      <Icon className={`h-5 w-5 sm:h-4 sm:w-4 ${active ? "text-white" : tab.color}`} aria-hidden />
      <span className="whitespace-nowrap">{tab.short ?? tab.label}</span>
    </Link>
  );
}

/** Corner dropdown for the less-used sections. Shows the current section's name when one of them is open. */
function MoreMenu({ base, tabs: moreTabs, active, isActive }: { base: string; tabs: Tab[]; active?: Tab; isActive: (path: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on a click outside or with Escape (choosing an item closes it too).
  useEffect(() => {
    if (!open) return;
    const onClick = (e: globalThis.MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const Icon = active?.icon ?? MoreHorizontal;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex w-full flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] transition duration-200 sm:flex-row sm:gap-1.5 sm:rounded-full sm:border sm:px-3.5 sm:py-2 sm:text-sm ${
          active
            ? "bg-foreground font-medium text-background sm:border-foreground"
            : "text-foreground/70 hover:bg-brand-soft hover:text-foreground sm:border-foreground/15"
        }`}
      >
        <Icon className={`h-5 w-5 sm:h-4 sm:w-4 ${active ? "text-white" : "text-foreground/60"}`} aria-hidden />
        <span className="flex items-center gap-0.5 whitespace-nowrap">
          {active ? <span className="max-w-16 truncate sm:max-w-none">{active.label}</span> : "More"}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      {open && (
        <ul
          role="menu"
          className="animate-scale-in absolute right-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-xl border border-foreground/[0.08] bg-surface p-1.5 shadow-xl"
        >
          {moreTabs.map((tab) => {
            const TabIcon = tab.icon;
            const current = isActive(tab.href);
            return (
              <li key={tab.label} role="none">
                <Link
                  role="menuitem"
                  href={`${base}${tab.href}`}
                  prefetch
                  onClick={() => setOpen(false)}
                  aria-current={current ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                    current ? "bg-brand-soft font-medium text-brand" : "text-foreground/80 hover:bg-brand-soft"
                  }`}
                >
                  <TabIcon className={`h-4 w-4 ${tab.color}`} aria-hidden />
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
