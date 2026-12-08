"use client";

import { useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import EntryRow from "@/components/EntryRow";
import { Loading, useLoad } from "@/components/ui";
import { allEntries, download, listIssues, listProfiles, listProjects, toCsv } from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { addDays, pretty, short, today, weekStart } from "@/lib/dates";
import { KIND_LABEL, ISSUE_STATUS_LABEL, personName, type Entry } from "@/lib/types";

export default function Reports() {
  return (
    <AdminOnly>
      <Report />
    </AdminOnly>
  );
}

const sumH = (list: Entry[]) => Math.round(list.reduce((s, e) => s + (Number(e.hours) || 0), 0) * 10) / 10;

function Report() {
  const [from, setFrom] = useState(weekStart(today()));
  const [to, setTo] = useState(addDays(weekStart(today()), 6));
  const [member, setMember] = useState("");
  const [project, setProject] = useState("");
  const [detail, setDetail] = useState(true);
  const res = useLoad(async () => {
    const [entries, people, projects, issues] = await Promise.all([allEntries(from, to), listProfiles(), listProjects(), listIssues()]);
    return { entries, people, projects, issues };
  }, [from, to]);
  if (!res.data) return <Loading error={res.error} />;
  const { people, projects } = res.data;
  const rows = res.data.entries
    .filter((e) => (!member || e.user_id === member) && (!project || e.project_id === project))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  const issues = res.data.issues.filter((i) => i.occurred_on >= from && i.occurred_on <= to && (!project || i.project_id === project));

  const groups = [...projects, { id: "", name: "No project", color: "#999" }]
    .map((p) => ({ p, list: rows.filter((e) => (e.project_id ?? "") === p.id) }))
    .filter((g) => g.list.length);

  function setWeek(offset: number) {
    const s = addDays(weekStart(today()), offset * 7);
    setFrom(s);
    setTo(addDays(s, 6));
  }

  return (
    <div className="space-y-4">
      <div className="card p-3 flex flex-wrap items-end gap-2 print:hidden">
        <div className="flex gap-1">
          <button className="btn-ghost" onClick={() => setWeek(0)}>This week</button>
          <button className="btn-ghost" onClick={() => setWeek(-1)}>Last week</button>
        </div>
        <label><span className="lbl">From</span><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span className="lbl">To</span><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label><span className="lbl">Person</span>
          <select className="field" value={member} onChange={(e) => setMember(e.target.value)}>
            <option value="">Everyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
          </select>
        </label>
        <label><span className="lbl">Project</span>
          <select className="field" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Details</label>
        <div className="ml-auto flex gap-2">
          <button className="btn-ghost" onClick={() => download(`garudx-log-${from}-to-${to}.csv`, toCsv(rows.map((e) => ({
            date: e.date, person: personName(e.profiles), project: e.projects?.name ?? "", task: e.task, hours: e.hours ?? "",
            status: e.status, what: e.what, how: e.how, result: e.proof, evidence: e.proof_label ?? "", blockers: e.blockers, next: e.next,
          }))))}>CSV</button>
          <button className="btn" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>

      <header>
        <h1 className="h1">GarudX work report</h1>
        <p className="text-sm text-muted">
          {pretty(from)} – {pretty(to)} · {bsLabel(from)} – {bsLabel(to)}
          {member && ` · ${personName(people.find((p) => p.id === member))}`}
          {project && ` · ${projects.find((p) => p.id === project)?.name}`}
        </p>
        <p className="text-sm mt-1"><b>{rows.length}</b> entries · <b>{sumH(rows)}</b> h · <b>{new Set(rows.map((e) => e.user_id)).size}</b> people · <b>{issues.length}</b> issues reported</p>
      </header>

      <section className="card p-4 break-inside-avoid">
        <h2 className="h2 mb-2">Summary</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1">Project</th><th>People</th><th className="text-right">Entries</th><th className="text-right">Hours</th><th className="text-right">Blocked</th></tr></thead>
          <tbody>
            {groups.map(({ p, list }) => (
              <tr key={p.id} className="border-t border-line">
                <td className="py-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: p.color }} />{p.name}</td>
                <td>{[...new Set(list.map((e) => personName(e.profiles)))].join(", ")}</td>
                <td className="text-right">{list.length}</td>
                <td className="text-right">{sumH(list)}</td>
                <td className="text-right">{list.filter((e) => e.status === "blocked").length || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {groups.length === 0 && <p className="text-muted text-sm">No entries in this range.</p>}
      </section>

      {detail && groups.map(({ p, list }) => (
        <section key={p.id} className="card p-4 space-y-3">
          <h2 className="h2" style={{ color: p.color }}>{p.name} <span className="text-sm text-muted font-normal">{sumH(list)} h</span></h2>
          {[...new Set(list.map((e) => e.date))].map((d) => (
            <div key={d} className="break-inside-avoid">
              <div className="text-xs font-semibold text-muted uppercase mb-1">{short(d)}</div>
              <ul className="space-y-2 list-none">
                {list.filter((e) => e.date === d).map((e) => (
                  <EntryRow key={e.id} e={e} who={personName(e.profiles)} />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      {issues.length > 0 && (
        <section className="card p-4 break-inside-avoid">
          <h2 className="h2 mb-2">Issues and incidents</h2>
          <ul className="text-sm space-y-1">
            {issues.map((i) => (
              <li key={i.id}>#{i.no} <b>{i.title}</b> — {KIND_LABEL[i.kind]}, {i.severity}, {ISSUE_STATUS_LABEL[i.status]} · {short(i.occurred_on)} · {i.projects?.name ?? "no project"}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
