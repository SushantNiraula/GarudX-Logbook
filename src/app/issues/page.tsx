"use client";

import Link from "next/link";
import { useState } from "react";
import { useIsAdmin } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import { download, listIssues, toCsv } from "@/lib/data";
import { short } from "@/lib/dates";
import { ISSUE_STATUS_LABEL, KIND_LABEL, SEVERITY_COLOR, personName, type IssueStatus } from "@/lib/types";

const FILTERS: { key: string; label: string; match: (s: IssueStatus) => boolean }[] = [
  { key: "open", label: "Open", match: (s) => s === "open" || s === "investigating" },
  { key: "done", label: "Resolved / closed", match: (s) => s === "resolved" || s === "closed" },
  { key: "all", label: "All", match: () => true },
];
const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

export default function Issues() {
  const admin = useIsAdmin();
  const [filter, setFilter] = useState("open");
  const res = useLoad(listIssues, []);
  if (!res.data) return <Loading error={res.error} />;
  const f = FILTERS.find((x) => x.key === filter)!;
  const rows = res.data.filter((i) => f.match(i.status)).sort((a, b) =>
    filter === "open" ? SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.no - a.no : b.no - a.no);

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h1 flex-1">{admin ? "Issues & incidents" : "My issues"}</h1>
        {admin && (
          <button className="btn-ghost" onClick={() => download("issues.csv", toCsv(res.data!.map((i) => ({
            no: i.no, date: i.occurred_on, kind: i.kind, severity: i.severity, status: i.status, project: i.projects?.name ?? "",
            title: i.title, reported_by: personName(i.reporter), owner: personName(i.owner), description: i.description,
            cause: i.cause, corrective_action: i.corrective_action, closed_on: i.closed_on ?? "",
          }))))}>CSV</button>
        )}
        <Link href="/issues/new" className="btn">Report issue</Link>
      </div>
      {!admin && <p className="text-sm text-muted">You see issues you reported or that are assigned to you. The admin sees all.</p>}
      <div className="flex gap-1.5">
        {FILTERS.map((x) => (
          <button key={x.key} className={`chip ${filter === x.key ? "chip-on" : ""}`} onClick={() => setFilter(x.key)}>{x.label}</button>
        ))}
      </div>
      <div className="card divide-y divide-line">
        {rows.map((i) => (
          <Link key={i.id} href={`/issues/${i.id}`} className="flex items-center gap-3 p-3 hover:bg-accent-soft/40">
            <span className="text-xs font-bold uppercase w-16 shrink-0" style={{ color: SEVERITY_COLOR[i.severity] }}>{i.severity}</span>
            <span className="flex-1 min-w-0">
              <span className="font-medium">#{i.no} {i.title || "Untitled"}</span>
              <span className="block text-xs text-muted truncate">
                {KIND_LABEL[i.kind]} · {i.projects?.name ?? "No project"} · {short(i.occurred_on)} · by {personName(i.reporter)}
                {i.owner && <> · owner {personName(i.owner)}</>}
              </span>
            </span>
            <span className="chip text-xs">{ISSUE_STATUS_LABEL[i.status]}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="p-6 text-center text-muted">Nothing here.</p>}
      </div>
    </div>
  );
}
