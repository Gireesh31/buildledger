import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/primitives";
import { pageUser } from "@/lib/server/page-cache";
import type { User } from "@/lib/types";
import { SignOutButton } from "./SignOutButton";

export async function UserMenu() {
  return <UserMenuFor user={await pageUser()} />;
}

/** The menu for a user the page has already looked up (null when signed out). */
export function UserMenuFor({ user }: { user: User | null }) {
  if (!user) {
    return (
      <div className="animate-fade-in flex items-center gap-2 text-sm">
        <Link href="/login" className={buttonClass("ghost")}>
          Sign in
        </Link>
        <Link href="/register" className={buttonClass("primary")}>
          Create account
        </Link>
      </div>
    );
  }

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="animate-fade-in flex items-center gap-3 text-sm">
      {!user.onboardedAt && (
        <Link href="/onboarding" className={buttonClass("primary", "sm")}>
          Finish setup
        </Link>
      )}
      {/* Only admins get the link; the panel and its API check again on the server. */}
      {user.isAdmin && (
        <Link href="/admin" className={buttonClass("secondary", "sm")} title="Admin panel">
          <ShieldCheck className="h-4 w-4 text-brand" aria-hidden />
          <span className="hidden sm:inline">Admin</span>
          <span className="sr-only sm:hidden">Admin panel</span>
        </Link>
      )}
      <Link href="/profile" className="group flex items-center gap-2 rounded-full pr-2 transition-colors hover:bg-brand-soft" title="Your profile">
        <span
          aria-hidden
          className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-stone-700 text-xs font-semibold text-white transition-transform group-hover:scale-105"
        >
          {user.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            initials
          )}
        </span>
        <span className="hidden text-foreground/80 sm:inline">{user.name}</span>
        <span className="sr-only sm:hidden">Your profile</span>
      </Link>
      <SignOutButton />
    </div>
  );
}
