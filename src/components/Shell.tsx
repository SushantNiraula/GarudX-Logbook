"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import AuthGate, { useProfile } from "./AuthGate";
import { AlertBar, AlertPopup } from "./AdminAlerts";
import { useAdminAlerts } from "@/lib/alerts";
import { subscribeSaving } from "@/lib/saving";
import { unreadMessageCount, unreadNoticeCount } from "@/lib/data";
import { personName } from "@/lib/types";

type Item = { href: string; label: string; match: string[]; exact?: boolean };

const MEMBER_NAV: Item[] = [
  { href: "/notices", label: "Notices", match: ["/notices"] },
  { href: "/messages", label: "Messages", match: ["/messages"] },
  { href: "/today", label: "My day", match: ["/today", "/day"] },
  { href: "/tasks", label: "Tasks", match: ["/tasks"] },
  { href: "/history", label: "My log", match: ["/history"] },
  { href: "/expenses", label: "Expenses", match: ["/expenses"] },
  { href: "/calendar", label: "Calendar", match: ["/calendar"] },
  { href: "/issues", label: "Issues", match: ["/issues"] },
];
const byHref = (h: string) => MEMBER_NAV.find((x) => x.href === h)!;
// Admins: the pages used most days stay in the bar; the rest sit under ☰ More.
const ADMIN_MAIN: Item[] = [
  { href: "/admin", label: "Dashboard", match: ["/admin"], exact: true },
  byHref("/notices"),
  byHref("/messages"),
  byHref("/tasks"),
  byHref("/calendar"),
  { href: "/finance", label: "Finance", match: ["/finance"] },
];
const ADMIN_MORE: Item[] = [
  byHref("/today"),
  byHref("/history"),
  byHref("/expenses"),
  byHref("/issues"),
  { href: "/admin/reports", label: "Reports", match: ["/admin/reports"] },
  { href: "/admin/team", label: "Team", match: ["/admin/team"] },
  { href: "/admin/projects", label: "Projects", match: ["/admin/projects"] },
];

const isOn = (n: Item, path: string) => (n.exact ? path === n.href : n.match.some((m) => path === m || path.startsWith(m + "/")));

function Badge({ n }: { n?: number }) {
  return n && n > 0 ? (
    <span className="ml-1 inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-accent text-white text-[11px] font-bold">{n}</span>
  ) : null;
}

function More({ items, path, badges }: { items: Item[]; path: string; badges: Record<string, number> }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = items.find((n) => isOn(n, path));
  const count = items.reduce((s, n) => s + (badges[n.href] ?? 0), 0);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  return (
    <div ref={box} className="relative shrink-0">
      <button className={`navlink ${current ? "navlink-on" : ""}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        ☰ {current ? current.label : "More"}<Badge n={count} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-48 card p-1 shadow-lg z-30">
          {items.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
              className={`flex items-center px-3 py-2 rounded-lg text-sm hover:bg-accent-soft ${isOn(n, path) ? "font-semibold text-accent" : ""}`}>
              {n.label}<Badge n={badges[n.href]} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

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
  const admin = me.role === "admin";
  const items = admin ? ADMIN_MAIN : MEMBER_NAV;
  const alerts = useAdminAlerts(admin);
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
            {items.map((n) => (
              <Link key={n.href} href={n.href} className={`navlink shrink-0 ${isOn(n, path) ? "navlink-on" : ""}`}>
                {n.label}<Badge n={badges[n.href]} />
              </Link>
            ))}
          </nav>
          {admin && <More items={ADMIN_MORE} path={path} badges={badges} />}
          <div className="ml-auto flex items-center gap-3">
            <SaveStatus />
            <Link href="/account" className={`navlink ${path === "/account" ? "navlink-on" : ""}`} title="Account">
              {personName(me)}
            </Link>
          </div>
        </div>
      </header>
      {admin && alerts && <AlertBar alerts={alerts} />}
      {admin && alerts && <AlertPopup alerts={alerts} />}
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
