"use client";

import { useState } from "react";
import { Loading, useLoad } from "@/components/ui";
import { listProfiles, listSalaries, listSalaryPayments, paySalary, saveSalary } from "@/lib/data";
import { BS_MONTHS, bsMonthLength, salaryDay, toBS } from "@/lib/bs";
import { pretty, short, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { personName, type Profile, type SalaryPayment } from "@/lib/types";
import { METHODS, Money, daysUntil } from "./shared";

export default function Salaries() {
  const t = today();
  const now = toBS(t);
  const [ym, setYm] = useState<[number, number]>([now.y, now.m]);
  const res = useLoad(async () => {
    const [people, salaries, payments] = await Promise.all([listProfiles(), listSalaries(), listSalaryPayments()]);
    return { people, salaries, payments };
  }, []);
  if (!res.data) return <Loading error={res.error} />;
  const { people, salaries, payments } = res.data;
  const [y, m] = ym;
  const payday = salaryDay(y, m);
  const d = daysUntil(payday, t);
  const monthPays = payments.filter((p) => p.bs_year === y && p.bs_month === m);
  const amountOf = (id: string) => Number(salaries.find((s) => s.user_id === id)?.monthly_amount ?? 0);
  const list = people.filter((p) => p.active || monthPays.some((x) => x.user_id === p.id));
  const payroll = list.filter((p) => amountOf(p.id) > 0 && p.active).reduce((s, p) => s + amountOf(p.id), 0);
  const paid = monthPays.reduce((s, p) => s + Number(p.amount), 0);

  function move(delta: number) {
    const mm = m + delta;
    setYm(mm < 1 ? [y - 1, 12] : mm > 12 ? [y + 1, 1] : [y, mm]);
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <button className="btn-ghost !py-1" onClick={() => move(-1)}>←</button>
        <div className="flex-1">
          <div className="font-semibold">{BS_MONTHS[m - 1]} {y}</div>
          <div className="text-sm text-muted">
            Salary day: {BS_MONTHS[m - 1]} {Math.min(30, bsMonthLength(y, m))} = <b>{pretty(payday)}</b>
            {" "}({d > 0 ? `in ${d} days` : d === 0 ? "today" : `${-d} days ago`}) · reminder shows on the 14th of the English month
          </div>
        </div>
        <button className="btn-ghost !py-1" onClick={() => move(1)}>→</button>
      </div>

      <div className="flex flex-wrap gap-4 text-sm px-1">
        <span>Monthly payroll: <b><Money n={payroll} /></b></span>
        <span>Paid for {BS_MONTHS[m - 1]}: <b><Money n={paid} /></b></span>
        <span>Left: <b><Money n={Math.max(0, payroll - paid)} /></b></span>
      </div>

      <div className="card divide-y divide-line">
        {list.map((p) => (
          <PersonRow key={p.id} p={p} amount={amountOf(p.id)} paid={monthPays.find((x) => x.user_id === p.id)} y={y} m={m} onChange={res.reload} />
        ))}
      </div>
      <p className="text-xs text-muted">Paying a salary adds a Salary expense to the money book automatically. Each person can be paid once per BS month.</p>
    </div>
  );
}

function PersonRow({ p, amount, paid, y, m, onChange }: {
  p: Profile; amount: number; paid?: SalaryPayment; y: number; m: number; onChange: () => void;
}) {
  const [monthly, setMonthly] = useState(amount ? String(amount) : "");
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState({ amount: String(amount || ""), method: "Bank transfer", date: today() });
  const [err, setErr] = useState("");

  async function doPay() {
    setErr("");
    const amt = Number(pay.amount);
    if (!(amt > 0)) return setErr("Amount?");
    try {
      await paySalary(p.id, y, m, amt, pay.date, pay.method, personName(p));
      setPaying(false);
      onChange();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  return (
    <div className="p-3 flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-[10rem]">
        <div className="font-medium">{personName(p)}{!p.active && <span className="text-xs text-muted"> (inactive)</span>}</div>
        <div className="text-xs text-muted">{p.role === "admin" ? "Admin" : "Member"}</div>
      </div>
      <label className="flex items-center gap-1 text-sm">
        <span className="text-muted">Monthly Rs</span>
        <input className="field !w-28 !py-1 text-right" type="number" min={0} step="100" value={monthly}
          onChange={(e) => setMonthly(e.target.value)}
          onBlur={() => { const v = Number(monthly || 0); if (v !== amount) void tracked(saveSalary(p.id, v)).then(onChange); }} />
      </label>
      <div className="w-full sm:w-auto sm:min-w-[16rem] text-sm">
        {paid ? (
          <span className="text-green-700 dark:text-green-400 font-semibold">✓ Paid <Money n={paid.amount} /> on {short(paid.paid_on)}</span>
        ) : paying ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <input className="field !w-24 !py-1 text-right" type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
            <select className="field !w-auto !py-1" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
              {METHODS.map((x) => <option key={x}>{x}</option>)}
            </select>
            <input className="field !w-36 !py-1" type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
            <button className="btn !py-1" onClick={doPay}>Confirm</button>
            <button className="btn-ghost !py-1" onClick={() => setPaying(false)}>✕</button>
            {err && <span className="text-red-600 text-xs w-full">{err}</span>}
          </div>
        ) : p.active && amount > 0 ? (
          <button className="btn-ghost !py-1" onClick={() => { setPay({ ...pay, amount: String(amount) }); setPaying(true); }}>Mark paid…</button>
        ) : (
          <span className="text-muted">{p.active ? "Set a monthly amount" : "—"}</span>
        )}
      </div>
    </div>
  );
}
