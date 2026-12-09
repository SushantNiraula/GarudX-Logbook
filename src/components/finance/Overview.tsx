"use client";

import { useState } from "react";
import { Loading, useLoad } from "@/components/ui";
import { listClaims, listLedger, listProjects, listReminders, listSalaries, listSalaryPayments, teamDirectory } from "@/lib/data";
import { BS_MONTHS, bsMonthLength, salaryDay, toBS } from "@/lib/bs";
import { addDays, pretty, today } from "@/lib/dates";
import { Money, MonthPicker, daysUntil, monthRange, monthTitle, sumBy, thisMonth } from "./shared";

type Tab = "overview" | "book" | "salaries" | "bills" | "claims";

export default function Overview({ go }: { go: (t: Tab) => void }) {
  const t = today();
  const [ym, setYm] = useState(thisMonth(t));
  const { from, to } = monthRange(ym);
  const res = useLoad(async () => {
    const [ledger, projects, reminders, salaries, payments, team, claims] = await Promise.all([
      listLedger(from, to), listProjects(), listReminders(), listSalaries(), listSalaryPayments(), teamDirectory(),
      listClaims(addDays(t, -120), addDays(t, 1)),
    ]);
    return { ledger, projects, reminders, salaries, payments, team, claims };
  }, [ym]);
  if (!res.data) return <Loading error={res.error} />;
  const { ledger, projects, reminders, salaries, payments, team, claims } = res.data;

  const income = ledger.filter((r) => r.kind === "income");
  const expense = ledger.filter((r) => r.kind === "expense");
  const inTotal = income.reduce((s, r) => s + Number(r.amount), 0);
  const outTotal = expense.reduce((s, r) => s + Number(r.amount), 0);
  const byCat = sumBy(expense, (r) => r.category || "Uncategorised", (r) => Number(r.amount));
  const byProject = sumBy(expense.filter((r) => r.project_id), (r) => r.project_id!, (r) => Number(r.amount));
  const projName = (id: string) => projects.find((p) => p.id === id)?.name ?? "Deleted project";
  const maxCat = Math.max(1, ...byCat.map((x) => x.total));

  // Salary: current BS month, due on BS 30 (or last day).
  const b = toBS(t);
  const payday = salaryDay(b.y, b.m);
  const activeIds = new Set(team.map((x) => x.id));
  const payroll = salaries.filter((s) => activeIds.has(s.user_id) && Number(s.monthly_amount) > 0);
  const paidThisMonth = payments.filter((p) => p.bs_year === b.y && p.bs_month === b.m);
  const unpaid = payroll.filter((s) => !paidThisMonth.some((p) => p.user_id === s.user_id));
  const unpaidTotal = unpaid.reduce((s, x) => s + Number(x.monthly_amount), 0);

  const due = reminders.filter((r) => !r.paid_on && r.due_date <= addDays(t, 30));
  const pending = claims.filter((c) => c.status === "submitted");
  const approved = claims.filter((c) => c.status === "approved");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="h2 flex-1">{monthTitle(ym)}</h2>
        <MonthPicker value={ym} onChange={setYm} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4"><div className="lbl">Income</div><div className="text-2xl font-bold"><Money n={inTotal} kind="income" /></div><div className="text-xs text-muted">{income.length} entries</div></div>
        <div className="card p-4"><div className="lbl">Expenses</div><div className="text-2xl font-bold"><Money n={outTotal} kind="expense" /></div><div className="text-xs text-muted">{expense.length} entries</div></div>
        <div className="card p-4"><div className="lbl">Net</div><div className="text-2xl font-bold"><Money n={inTotal - outTotal} kind={inTotal - outTotal >= 0 ? "income" : "expense"} /></div><div className="text-xs text-muted">income − expenses</div></div>
      </div>

      <section className="card p-4 space-y-2">
        <h3 className="font-semibold">Coming up</h3>
        <ul className="space-y-1.5 text-sm">
          <li className="flex flex-wrap gap-x-2">
            <span className="font-semibold">💰 Salary day</span>
            <span>{BS_MONTHS[b.m - 1]} {Math.min(30, bsMonthLength(b.y, b.m))} · {pretty(payday)}</span>
            <span className="text-muted">({daysUntil(payday, t) >= 0 ? `in ${daysUntil(payday, t)} d` : `${-daysUntil(payday, t)} d ago`})</span>
            {payroll.length > 0 && (
              <button className="link" onClick={() => go("salaries")}>
                {unpaid.length ? <>{unpaid.length} of {payroll.length} unpaid · <Money n={unpaidTotal} /></> : "all paid ✓"}
              </button>
            )}
            {payroll.length === 0 && <button className="link" onClick={() => go("salaries")}>Set salaries →</button>}
          </li>
          {due.map((r) => {
            const d = daysUntil(r.due_date, t);
            return (
              <li key={r.id} className="flex flex-wrap gap-x-2">
                <span className={`font-semibold ${d < 0 ? "text-red-600" : d <= 3 ? "text-accent" : ""}`}>🧾 {r.title}</span>
                <span>{pretty(r.due_date)}</span>
                <span className={d < 0 ? "text-red-600" : "text-muted"}>({d < 0 ? `overdue ${-d} d` : d === 0 ? "today" : `in ${d} d`})</span>
                {r.amount && <Money n={r.amount} />}
              </li>
            );
          })}
          <li>
            <button className="link" onClick={() => go("claims")}>
              🧑‍🔧 Staff claims: {pending.length} waiting for approval · {approved.length} approved, not yet paid
            </button>
          </li>
        </ul>
      </section>

      <div className="grid md:grid-cols-2 gap-4">
        <section className="card p-4">
          <h3 className="font-semibold mb-2">Expenses by category</h3>
          {byCat.length === 0 && <p className="text-sm text-muted">No expenses this month.</p>}
          <ul className="space-y-2 text-sm">
            {byCat.map((c) => (
              <li key={c.key}>
                <div className="flex justify-between gap-2"><span className="truncate">{c.key}</span><Money n={c.total} /></div>
                <div className="h-1.5 rounded bg-line mt-1"><div className="h-1.5 rounded bg-accent" style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-4">
          <h3 className="font-semibold mb-2">Expenses by project</h3>
          {byProject.length === 0 && <p className="text-sm text-muted">No project expenses this month. Pick a project when adding an expense.</p>}
          <ul className="space-y-1.5 text-sm">
            {byProject.map((c) => {
              const p = projects.find((x) => x.id === c.key);
              return (
                <li key={c.key} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: p?.color ?? "#999" }} />
                  <span className="flex-1 truncate">{projName(c.key)}</span>
                  <span className="text-xs text-muted">{c.count}×</span>
                  <Money n={c.total} />
                </li>
              );
            })}
            {byProject.length > 0 && (
              <li className="flex justify-between border-t border-line pt-1.5 text-muted">
                <span>Office / not tied to a project</span>
                <Money n={outTotal - byProject.reduce((s, x) => s + x.total, 0)} />
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
