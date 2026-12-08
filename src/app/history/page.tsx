"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading, useLoad } from "@/components/ui";
import { download, listProjects, myEntries, toCsv } from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { addDays, pretty, today } from "@/lib/dates";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/types";

export default function History() {
  const [from, setFrom] = useState(addDays(today(), -13));
  const [to, setTo] = useState(today());
  const [project, setProject] = useState("");
  const res = useLoad(async () => ({ entries: await myEntries(from, to), projects: await listProjects() }), [from, to]);

  if (!res.data) return <Loading error={res.error} />;
  const rows = res.data.entries.filter((e) => !project || e.project_id === project);
  const byDate = new Map<string, typeof rows>();
  for (const e of [...rows].reverse()) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const total = rows.reduce((s, e) => s + (Number(e.hours) || 0), 0);

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <h1 className="h1">My log</h1>
      <div className="card p-3 flex flex-wrap items-end gap-2">
        <label><span className="lbl">From</span><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span className="lbl">To</span><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="flex-1 min-w-[10rem]">
          <span className="lbl">Project</span>
          <select className="field" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All projects</option>
            {res.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className="btn-ghost" onClick={() => download(`my-log-${from}-to-${to}.csv`, toCsv(rows.map((e) => ({
          date: e.date, project: e.projects?.name ?? "", task: e.task, hours: e.hours ?? "", status: e.status,
          what: e.what, how: e.how, result: e.proof, evidence: e.proof_label ?? "", blockers: e.blockers, next: e.next,
        }))))}>CSV</button>
      </div>
      <p className="text-sm text-muted">{rows.length} entries · {total.toFixed(1)} h</p>

      {[...byDate.entries()].map(([d, list]) => (
        <section key={d} className="card p-4">
          <Link href={`/day/${d}`} className="flex items-baseline justify-between mb-2">
            <span className="font-semibold">{pretty(d)}</span>
            <span className="text-xs text-muted">{bsLabel(d)} · {list.reduce((s, e) => s + (Number(e.hours) || 0), 0)} h</span>
          </Link>
          <ul className="space-y-2">
            {list.map((e) => (
              <li key={e.id} className="text-sm border-l-4 pl-3" style={{ borderColor: e.projects?.color ?? "var(--line)" }}>
                <div>
                  <b>{e.projects?.name ?? "—"}</b> · {e.task || "untitled"} {e.hours != null && <span className="text-muted">· {e.hours} h</span>}{" "}
                  <span className="text-xs font-semibold" style={{ color: STATUS_COLOR[e.status] }}>{STATUS_LABEL[e.status]}</span>
                </div>
                {e.what && <div className="text-muted whitespace-pre-wrap">{e.what}</div>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {rows.length === 0 && <p className="text-center text-muted p-8">Nothing logged in this range.</p>}
    </div>
  );
}
