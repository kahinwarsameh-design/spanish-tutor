"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const LINKS = [
  { href: "/", label: "Home", icon: "◐" },
  { href: "/vocabulary", label: "Vocab", icon: "▤" },
  { href: "/flashcards", label: "Cards", icon: "▯" },
  { href: "/practice", label: "Practice", icon: "◉" },
  { href: "/sessions", label: "Sessions", icon: "≡" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export function NavBar() {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <>
      {/* Top bar (all screens) */}
      <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-base font-semibold tracking-tight">
            Tutor <span className="text-accent">·</span> Español
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                  isActive(l.href)
                    ? "bg-surface-2 font-medium text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {l.label}
              </Link>
            ))}
            <button
              onClick={signOut}
              className="ml-2 rounded-lg px-3 py-1.5 text-sm text-muted transition-colors hover:text-foreground cursor-pointer"
            >
              Sign out
            </button>
          </nav>
          <button
            onClick={signOut}
            className="text-sm text-muted md:hidden cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around pb-[env(safe-area-inset-bottom)]">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] ${
                isActive(l.href) ? "font-medium text-accent" : "text-muted"
              }`}
            >
              <span className="text-base leading-none">{l.icon}</span>
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
