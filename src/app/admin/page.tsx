"use client";

import Link from "next/link";
import { useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import { Loading, useLoad } from "@/components/ui";
import { allEntries, listIssues, listProfiles, listProjects } from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { addDays, pretty, short, today } from "@/lib/dates";
import EntryRow from "@/components/EntryRow";
import { SEVERITY_COLOR, personName, type Entry } from "@/lib/types";

export default function AdminDashboard() {
  return (
    <AdminOnly>
      <Dashboard />
    </AdminOnly>
  );
}

const h = (n: number) => (Math.round(n * 10) / 10).toString();
const sumH = (list: Entry[]) => list.reduce((s, e) => s + (Number(e.hours) || 0), 0);

function Dashboard() {
  const [date, setDate] = useState(today());
  const [member, setMember] = useState("");
  const [project, setProject] = useState("");
  const from = addDays(date, -6);
  const res = useLoad(async () => {
    const [entries, people, projects, issues] = await Promise.all([allEntries(from, date), listProfiles(), listProjects(), listIssues()]);
    return { entries, people, projects, issues };
  }, [date]);
  if (!res.data) return <Loading error={res.error} />;
  const { entries, people, projects, issues } = res.data;

  const team = people.filter((p) => p.active);
  const day = entries.filter((e) => e.date === date);
  const loggedIds = new Set(day.map((e) => e.user_id));
  const missing = team.filter((p) => !loggedIds.has(p.id));
  const openIssues = issues.filter((i) => i.status === "open" || i.status === "investigating");
  const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
  openIssues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);
  const blocked = entries.filter((e) => e.status === "blocked");

  // hours per project over the 7 days
  const perProject = projects
    .map((p) => ({ p, hours: sumH(entries.filter((e) => e.project_id === p.id)), people: new Set(entries.filter((e) => e.project_id === p.id).map((e) => e.user_id)).size }))
    .filter((x) => x.hours > 0)
    .sort((a, b) => b.hours - a.hours);
  const maxH = Math.max(1, ...perProject.map((x) => x.hours));

  const feed = day.filter((e) => (!member || e.user_id === member) && (!project || e.project_id === project));
  const byPerson = new Map<string, Entry[]>();
  for (const e of feed) byPerson.set(e.user_id, [...(byPerson.get(e.user_id) ?? []), e]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="flex-1">
          <h1 className="h1">Team dashboard</h1>
          <div className="text-sm text-muted">{pretty(date)} · {bsLabel(date)}</div>
        </div>
        <button className="btn-ghost" onClick={() => setDate(addDays(date, -1))}>←</button>
        <input type="date" className="field !w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button className="btn-ghost" onClick={() => setDate(addDays(date, 1))}>→</button>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Logged this day" value={`${team.length - missing.length} / ${team.length}`} warn={missing.length > 0} />
        <Stat label="Hours this day" value={h(sumH(day))} />
        <Stat label="Blocked (7 days)" value={String(blocked.length)} warn={blocked.length > 0} />
        <Stat label="Open issues" value={String(openIssues.length)}
          sub={openIssues.filter((i) => i.severity === "critical" || i.severity === "high").length ? `${openIssues.filter((i) => i.severity === "critical" || i.severity === "high").length} high/critical` : undefined}
          warn={openIssues.some((i) => i.severity === "critical" || i.severity === "high")} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <section className="card p-4 lg:col-span-1">
          <h2 className="h2 mb-2">Who logged</h2>
          <ul className="space-y-1.5 text-sm">
            {team.map((p) => {
              const mine = day.filter((e) => e.user_id === p.id);
              return (
                <li key={p.id} className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${mine.length ? "bg-green-600" : "bg-red-500"}`} />
                  <button className="flex-1 text-left truncate hover:underline" onClick={() => setMember(member === p.id ? "" : p.id)}>
                    {personName(p)}
                  </button>
                  <span className="text-muted">{mine.length ? `${mine.length} · ${h(sumH(mine))} h` : "nothing yet"}</span>
                </li>
              );
            })}
            {team.length === 0 && <li className="text-muted">No team yet. <Link className="link" href="/admin/team">Invite people</Link></li>}
          </ul>
        </section>

        <section className="card p-4">
          <h2 className="h2 mb-2">Hours by project <span className="text-sm text-muted font-normal">{short(from)}–{short(date)}</span></h2>
          <ul className="space-y-2 text-sm">
            {perProject.map(({ p, hours, people: n }) => (
              <li key={p.id}>
                <button className="w-full text-left" onClick={() => setProject(project === p.id ? "" : p.id)}>
                  <div className="flex justify-between"><span className="truncate">{p.name}</span><span className="text-muted">{h(hours)} h · {n} ppl</span></div>
                  <div className="h-2 rounded bg-line mt-1"><div className="h-2 rounded" style={{ width: `${(hours / maxH) * 100}%`, background: p.color }} /></div>
                </button>
              </li>
            ))}
            {perProject.length === 0 && <li className="text-muted">No hours logged in these 7 days.</li>}
          </ul>
        </section>

        <section className="card p-4">
          <h2 className="h2 mb-2">Needs attention</h2>
          <ul className="space-y-2 text-sm">
            {openIssues.slice(0, 5).map((i) => (
              <li key={i.id}>
                <Link href={`/issues/${i.id}`} className="flex gap-2 hover:underline">
                  <span className="text-xs font-bold uppercase w-14 shrink-0" style={{ color: SEVERITY_COLOR[i.severity] }}>{i.severity}</span>
                  <span className="truncate">#{i.no} {i.title}</span>
                </Link>
              </li>
            ))}
            {blocked.slice(0, 5).map((e) => (
              <li key={e.id} className="flex gap-2">
                <span className="text-xs font-bold uppercase w-14 shrink-0 text-red-600">blocked</span>
                <span className="min-w-0"><b>{personName(e.profiles)}</b> · {e.projects?.name} · {e.task}{e.blockers && <span className="text-muted"> — {e.blockers}</span>}</span>
              </li>
            ))}
            {openIssues.length === 0 && blocked.length === 0 && <li className="text-muted">Nothing open.</li>}
          </ul>
          {openIssues.length > 5 && <Link href="/issues" className="link text-sm block mt-2">All {openIssues.length} open issues →</Link>}
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="h2 flex-1">Work logged on {short(date)}</h2>
          <select className="field !w-auto" value={member} onChange={(e) => setMember(e.target.value)}>
            <option value="">Everyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
          </select>
          <select className="field !w-auto" value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {[...byPerson.entries()].map(([pid, list]) => (
          <div key={pid} className="card p-4">
            <div className="flex justify-between mb-2">
              <b>{personName(list[0].profiles)}</b>
              <span className="text-sm text-muted">{list.length} entries · {h(sumH(list))} h</span>
            </div>
            <ul className="space-y-3">
              {list.map((e) => <EntryRow key={e.id} e={e} />)}
            </ul>
          </div>
        ))}
        {feed.length === 0 && <p className="card p-6 text-center text-muted">No entries for this day{member || project ? " with these filters" : ""}.</p>}
      </section>
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-muted font-semibold uppercase tracking-wide">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${warn ? "text-accent" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}
