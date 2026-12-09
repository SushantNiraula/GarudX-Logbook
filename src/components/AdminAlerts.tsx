"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { today } from "@/lib/dates";
import type { Alert, AlertLevel } from "@/lib/alerts";

const STYLE: Record<AlertLevel, string> = {
  urgent: "bg-red-600 text-white border-red-700",
  soon: "bg-amber-400 text-black border-amber-500",
  info: "bg-blue-600 text-white border-blue-700",
};

/** Bright strip under the menu: the most urgent items, always visible to admins. */
export function AlertBar({ alerts }: { alerts: Alert[] }) {
  if (!alerts.length) return null;
  const top = alerts.slice(0, 3);
  const worst = alerts[0].level;
  return (
    <div className={`print:hidden border-b ${worst === "urgent" ? "bg-red-50 dark:bg-red-950/40 border-red-300" : worst === "soon" ? "bg-amber-50 dark:bg-amber-950/30 border-amber-300" : "bg-blue-50 dark:bg-blue-950/30 border-blue-300"}`}>
      <div className="mx-auto max-w-6xl px-3 py-1.5 flex items-center gap-2 overflow-x-auto">
        <span className="text-xs font-bold uppercase tracking-wide shrink-0">{worst === "urgent" ? "⚡ Act now" : "Heads up"}</span>
        {top.map((a) => (
          <Link key={a.key} href={a.href} className={`shrink-0 text-xs font-semibold rounded-full border px-2.5 py-1 hover:opacity-90 ${STYLE[a.level]}`}>
            {a.icon} {a.text}
          </Link>
        ))}
        {alerts.length > 3 && <Link href="/admin" className="shrink-0 text-xs font-semibold underline">+{alerts.length - 3} more</Link>}
      </div>
    </div>
  );
}

/** Full list, used on the dashboard and in the popup. */
export function AlertList({ alerts, onPick }: { alerts: Alert[]; onPick?: () => void }) {
  if (!alerts.length) return <p className="text-sm text-muted">Nothing urgent today. 👍</p>;
  return (
    <ul className="space-y-1.5">
      {alerts.map((a) => (
        <li key={a.key}>
          <Link href={a.href} onClick={onPick} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:opacity-90 ${STYLE[a.level]}`}>
            <span>{a.icon}</span>
            <span className="flex-1">{a.text}</span>
            <span aria-hidden>→</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Shows once per day per browser when there is something urgent or due soon. */
export function AlertPopup({ alerts }: { alerts: Alert[] }) {
  const [open, setOpen] = useState(false);
  const important = alerts.filter((a) => a.level !== "info");
  const key = `alerts-popup-${today()}`;

  useEffect(() => {
    if (!important.length) return;
    let seen = false;
    try {
      seen = localStorage.getItem(key) === "1";
    } catch {
      /* storage unavailable: show it */
    }
    if (!seen) {
      const t = setTimeout(() => setOpen(true), 0);
      return () => clearTimeout(t);
    }
  }, [important.length, key]);

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={close}>
      <div className="card w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <div className="text-lg font-bold">Today&apos;s reminders</div>
          <div className="text-sm text-muted">Shown once a day. They stay in the bar under the menu and on the dashboard.</div>
        </div>
        <AlertList alerts={alerts} onPick={close} />
        <button className="btn w-full" onClick={close}>Got it</button>
      </div>
    </div>
  );
}
