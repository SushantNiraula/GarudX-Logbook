"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import AuthGate, { useProfile } from "./AuthGate";
import { subscribeSaving } from "@/lib/saving";
import { unreadMessageCount, unreadNoticeCount } from "@/lib/data";
import { personName } from "@/lib/types";

const MEMBER_NAV = [
  { href: "/notices", label: "Notices", match: ["/notices"] },
  { href: "/messages", label: "Messages", match: ["/messages"] },
  { href: "/today", label: "My day", match: ["/today", "/day"] },
  { href: "/tasks", label: "Tasks", match: ["/tasks"] },
  { href: "/history", label: "My log", match: ["/history"] },
  { href: "/expenses", label: "Expenses", match: ["/expenses"] },
  { href: "/calendar", label: "Calendar", match: ["/calendar"] },
  { href: "/issues", label: "Issues", match: ["/issues"] },
];
const ADMIN_NAV = [
  { href: "/admin", label: "Dashboard", match: ["/admin"], exact: true },
  { href: "/finance", label: "Finance", match: ["/finance"] },
  { href: "/admin/reports", label: "Reports", match: ["/admin/reports"] },
  { href: "/admin/team", label: "Team", match: ["/admin/team"] },
  { href: "/admin/projects", label: "Projects", match: ["/admin/projects"] },
];

function SaveStatus() {
  const [s, setS] = useState({ pending: 0, error: "" });
  useEffect(() => subscribeSaving(setS), []);
  if (s.error) return <span className="text-xs text-red-600" title={s.error}>Not saved: {s.error.slice(0, 40)}</span>;
  if (s.pending) return <span className="text-xs text-muted">Saving…</span>;
  return <span className="text-xs text-muted" title="Everything saves automatically">✓ Saved</span>;
}

function Nav({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = useProfile();
  const items = me.role === "admin" ? [...ADMIN_NAV, ...MEMBER_NAV] : MEMBER_NAV;
  const [badges, setBadges] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    const load = () =>
      Promise.all([unreadNoticeCount(), unreadMessageCount()]).then(
        ([n, m]) => live && setBadges({ "/notices": n, "/messages": m }),
        () => {},
      );
    load();
    const t = setInterval(load, 60000);
    for (const ev of ["notices-read", "messages-read", "focus"]) window.addEventListener(ev, load);
    return () => {
      live = false;
      clearInterval(t);
      for (const ev of ["notices-read", "messages-read", "focus"]) window.removeEventListener(ev, load);
    };
  }, [path]);
  return (
    <>
      <header className="sticky top-0 z-20 bg-bg/90 backdrop-blur border-b border-line print:hidden">
        <div className="mx-auto max-w-6xl flex items-center gap-1 px-3 h-12">
          <Link href={me.role === "admin" ? "/admin" : "/today"} className="font-bold text-accent mr-2 tracking-tight whitespace-nowrap">
            GarudX Log
          </Link>
          <nav className="flex items-center gap-0.5 overflow-x-auto">
            {items.map((n) => {
              const on = "exact" in n && n.exact ? path === n.href : n.match.some((m) => path === m || path.startsWith(m + "/"));
              return (
                <Link key={n.href} href={n.href} className={`navlink ${on ? "navlink-on" : ""}`}>
                  {n.label}
                  {(badges[n.href] ?? 0) > 0 && (
                    <span className="ml-1 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-accent text-white text-[11px] font-bold">{badges[n.href]}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <SaveStatus />
            <Link href="/account" className={`navlink ${path === "/account" ? "navlink-on" : ""}`} title="Account">
              {personName(me)}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl w-full px-3 sm:px-4 py-4 pb-24">{children}</main>
    </>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path.startsWith("/join")) return <>{children}</>; // invite page works signed-out
  return (
    <AuthGate>
      <Nav>{children}</Nav>
    </AuthGate>
  );
}
