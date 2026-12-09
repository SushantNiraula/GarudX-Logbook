"use client";

import { useEffect, useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import Overview from "@/components/finance/Overview";
import MoneyBook from "@/components/finance/MoneyBook";
import Salaries from "@/components/finance/Salaries";
import Bills from "@/components/finance/Bills";
import Claims from "@/components/finance/Claims";
import { pendingClaimCount } from "@/lib/data";

const TABS = [
  { k: "overview", label: "Overview" },
  { k: "book", label: "Money book" },
  { k: "salaries", label: "Salaries" },
  { k: "bills", label: "Bills & payments" },
  { k: "claims", label: "Staff claims" },
] as const;
type Tab = (typeof TABS)[number]["k"];

export default function FinancePage() {
  return (
    <AdminOnly>
      <Finance />
    </AdminOnly>
  );
}

function Finance() {
  const [tab, setTab] = useState<Tab>("overview");
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem("finance-tab") as Tab | null;
        if (saved && TABS.some((x) => x.k === saved)) setTab(saved);
      } catch {
        /* storage unavailable */
      }
      pendingClaimCount().then(setPending, () => {});
    }, 0);
    return () => clearTimeout(t);
  }, []);

  function go(t: Tab) {
    setTab(t);
    try {
      sessionStorage.setItem("finance-tab", t);
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Finance</h1>
        <p className="text-sm text-muted">Admins only. Members never see this page or its data; they only see their own lunch and expense claims.</p>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((x) => (
          <button key={x.k} onClick={() => go(x.k)}
            className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${tab === x.k ? "border-accent text-accent font-semibold" : "border-transparent text-muted hover:text-fg"}`}>
            {x.label}
            {x.k === "claims" && pending > 0 && <span className="ml-1 px-1.5 rounded-full bg-accent text-white text-[11px] font-bold">{pending}</span>}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview go={go} />}
      {tab === "book" && <MoneyBook />}
      {tab === "salaries" && <Salaries />}
      {tab === "bills" && <Bills />}
      {tab === "claims" && <Claims onPendingChange={setPending} />}
    </div>
  );
}
