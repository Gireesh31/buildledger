import { HardHat } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { UserMenu, UserMenuFor } from "@/components/auth/UserMenu";
import type { User } from "@/lib/types";

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <Link href="/" className={`font-display group flex items-center gap-2 font-bold tracking-tight ${size === "lg" ? "text-xl" : "text-base"}`}>
      <span
        aria-hidden
        className={`flex items-center justify-center rounded-lg bg-brand text-white ${
          size === "lg" ? "h-10 w-10" : "h-8 w-8"
        }`}
      >
        <HardHat className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} strokeWidth={2.2} />
      </span>
      <span>
        Build<span className="text-brand">Ledger</span>
      </span>
    </Link>
  );
}

const menuPlaceholder = <span className="skeleton h-8 w-28 rounded-lg" />;

/**
 * Normally the menu loads by itself. A page that looks up the user anyway passes them in, so the header and the
 * page appear together: pieces that arrive separately are shown one after another, with a pause between them.
 * `user="loading"` is for that page's placeholder.
 */
export function AppHeader({ user }: { user?: User | null | "loading" } = {}) {
  return (
    <header className="no-print sticky top-0 z-30 bg-surface">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        {user === "loading" ? (
          menuPlaceholder
        ) : user !== undefined ? (
          <UserMenuFor user={user} />
        ) : (
          <Suspense fallback={menuPlaceholder}>
            <UserMenu />
          </Suspense>
        )}
      </div>
      {/* Hazard tape, with a measuring tape pulled out over it as you scroll down the page. */}
      <div className="relative" aria-hidden>
        <div className="hazard-tape" />
        <div className="tape-measure" />
      </div>
    </header>
  );
}
