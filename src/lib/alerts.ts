"use client";

import { useEffect, useState } from "react";
import { listEvents, listIssues, listReminders, listSalaries, listSalaryPayments, listTasks, pendingClaimCount, teamDirectory, unreadMessageCount } from "./data";
import { BS_MONTHS, salaryDay, toBS } from "./bs";
import { parse, pretty, today } from "./dates";
import { npr, timeLabel } from "./types";

export type AlertLevel = "urgent" | "soon" | "info";
export interface Alert {
  key: string;
  level: AlertLevel;
  icon: string;
  text: string;
  href: string;
}

const RANK: Record<AlertLevel, number> = { urgent: 0, soon: 1, info: 2 };
const days = (d: string, t: string) => Math.round((parse(d).getTime() - parse(t).getTime()) / 864e5);
const when = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : n < 0 ? `${-n} d overdue` : `in ${n} d`);

/** Everything an admin should not miss today, most urgent first. Each source fails independently. */
export async function loadAdminAlerts(): Promise<Alert[]> {
  const t = today();
  const out: Alert[] = [];
  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
  const [salaries, payments, team, bills, events, claims, issues, tasks, unread] = await Promise.all([
    safe(listSalaries(), []), safe(listSalaryPayments(), []), safe(teamDirectory(), []), safe(listReminders(), []),
    safe(listEvents(t, t), []), safe(pendingClaimCount(), 0), safe(listIssues(), []), safe(listTasks({ open: true }), []),
    safe(unreadMessageCount(), 0),
  ]);

  // Salary: BS 30 (or month end); warn from 3 days before while anyone is unpaid.
  const b = toBS(t);
  const payday = salaryDay(b.y, b.m);
  const active = new Set(team.map((x) => x.id));
  const payroll = salaries.filter((s) => active.has(s.user_id) && Number(s.monthly_amount) > 0);
  const unpaid = payroll.filter((s) => !payments.some((p) => p.user_id === s.user_id && p.bs_year === b.y && p.bs_month === b.m));
  const dPay = days(payday, t);
  if (unpaid.length && dPay <= 3) {
    const total = unpaid.reduce((s, x) => s + Number(x.monthly_amount), 0);
    out.push({
      key: "salary", level: dPay <= 0 ? "urgent" : "soon", icon: "💰", href: "/finance",
      text: `Salary day ${dPay < 0 ? "passed" : when(dPay)} (${BS_MONTHS[b.m - 1]} ${pretty(payday)}): ${unpaid.length} unpaid · ${npr(total)}`,
    });
  }
  if (parse(t).getDate() === 14) {
    out.push({ key: "salary-14", level: "soon", icon: "💰", href: "/finance", text: `Salary reminder: payday is ${pretty(payday)}${unpaid.length ? `, ${unpaid.length} still unpaid` : ", all paid"}` });
  }

  for (const r of bills.filter((x) => !x.paid_on)) {
    const d = days(r.due_date, t);
    if (d <= 3) {
      out.push({ key: `bill-${r.id}`, level: d < 0 ? "urgent" : "soon", icon: "🧾", href: "/finance",
        text: `${r.title} ${d < 0 ? `overdue ${-d} d` : `due ${when(d)}`}${r.amount ? ` · ${npr(r.amount)}` : ""}` });
    }
  }

  for (const i of issues.filter((x) => (x.status === "open" || x.status === "investigating") && (x.severity === "critical" || x.severity === "high"))) {
    out.push({ key: `issue-${i.id}`, level: i.severity === "critical" ? "urgent" : "soon", icon: "⚠️", href: `/issues/${i.id}`, text: `${i.severity} issue #${i.no}: ${i.title}` });
  }

  for (const e of events) {
    out.push({ key: `ev-${e.id}`, level: "info", icon: "📅", href: "/calendar", text: `Today: ${e.title} · ${timeLabel(e)}${e.venue ? ` · ${e.venue}` : ""}` });
  }

  const overdue = tasks.filter((k) => k.due_date && k.due_date < t);
  if (overdue.length) out.push({ key: "tasks", level: "soon", icon: "📌", href: "/tasks", text: `${overdue.length} overdue task${overdue.length > 1 ? "s" : ""}` });
  if (claims) out.push({ key: "claims", level: "soon", icon: "🍱", href: "/finance", text: `${claims} staff claim${claims > 1 ? "s" : ""} waiting for approval` });
  if (unread) out.push({ key: "msgs", level: "info", icon: "✉️", href: "/messages", text: `${unread} unread message${unread > 1 ? "s" : ""}` });

  return out.sort((a, b2) => RANK[a.level] - RANK[b2.level]);
}

let cache: { at: number; data: Alert[] } | null = null;
let inflight: Promise<Alert[]> | null = null;

/** Shared by the bar, the popup and the dashboard; refreshed every 2 minutes or on focus. */
export function useAdminAlerts(enabled: boolean): Alert[] | null {
  const [data, setData] = useState<Alert[] | null>(cache?.data ?? null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = (force = false) => {
      if (!force && cache && Date.now() - cache.at < 120000) {
        setData(cache.data);
        return;
      }
      inflight ??= loadAdminAlerts().finally(() => { inflight = null; });
      inflight.then((d) => {
        cache = { at: Date.now(), data: d };
        if (live) setData(d);
      }, () => {});
    };
    const t = setTimeout(() => load(), 0);
    const onFocus = () => load(true);
    const iv = setInterval(() => load(true), 120000);
    window.addEventListener("focus", onFocus);
    window.addEventListener("alerts-changed", onFocus);
    return () => {
      live = false;
      clearTimeout(t);
      clearInterval(iv);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("alerts-changed", onFocus);
    };
  }, [enabled]);
  return enabled ? data : null;
}
