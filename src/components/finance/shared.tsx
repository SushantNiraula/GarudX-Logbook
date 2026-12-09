"use client";

import { parse } from "@/lib/dates";

export const METHODS = ["Cash", "Bank transfer", "eSewa", "Khalti", "Cheque", "Card"];

/** "2026-12" → first and last AD date of that month. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export function thisMonth(t: string): string {
  return t.slice(0, 7);
}

export function monthTitle(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function daysUntil(date: string, t: string): number {
  return Math.round((parse(date).getTime() - parse(t).getTime()) / 864e5);
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button className="btn-ghost !py-1" onClick={() => onChange(shiftMonth(value, -1))} aria-label="Previous month">←</button>
      <input type="month" className="field !w-auto !py-1" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
      <button className="btn-ghost !py-1" onClick={() => onChange(shiftMonth(value, 1))} aria-label="Next month">→</button>
    </div>
  );
}

export function Money({ n, kind }: { n: number; kind?: "income" | "expense" }) {
  const v = Number(n);
  const cls = kind === "income" ? "text-green-700 dark:text-green-400" : kind === "expense" ? "text-red-700 dark:text-red-400" : "";
  const [int, dec] = Math.abs(v).toFixed(2).split(".");
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (
    <span className={`tabular-nums whitespace-nowrap ${cls}`}>
      {v < 0 ? "−" : ""}Rs {rest ? rest + "," : ""}{last3}{dec === "00" ? "" : "." + dec}
    </span>
  );
}

export function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number): { key: string; total: number; count: number }[] {
  const m = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    const k = key(r);
    const x = m.get(k) ?? { total: 0, count: 0 };
    x.total += val(r);
    x.count += 1;
    m.set(k, x);
  }
  return [...m.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.total - a.total);
}
