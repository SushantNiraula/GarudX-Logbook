"use client";

import Link from "next/link";
import { useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import { Loading, useLoad } from "@/components/ui";
import { allEntries, listComments, listIssues, listProfiles, listProjects, listTasks } from "@/lib/data";
import NewReplies from "@/components/NewReplies";
import { AlertList } from "@/components/AdminAlerts";
import { useAdminAlerts } from "@/lib/alerts";
import { isOverdue } from "@/components/TaskRow";
import { bsLabel } from "@/lib/bs";
import { addDays, pretty, short, today } from "@/lib/dates";
import EntryRow from "@/components/EntryRow";
import { SEVERITY_COLOR, personName, type Entry, type Profile } from "@/lib/types";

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
  const alerts = useAdminAlerts(true);
  const [date, setDate] = useState(today());
  const [member, setMember] = useState("");
  const [project, setProject] = useState("");
  const from = addDays(date, -6);
  const res = useLoad(async () => {
    const [recent, people, projects, issues, tasks] = await Promise.all([
      allEntries(addDays(date, -13), date), listProfiles(), listProjects(), listIssues(), listTasks({ open: true }),
    ]);
    const comments = await listComments(recent.filter((e) => e.date === date).map((e) => e.id));
    return { recent, people, projects, issues, tasks, comments };
  }, [date]);
  if (!res.data) return <Loading error={res.error} />;
  const { recent, people, projects, issues, tasks, comments } = res.data;
  const entries = recent.filter((e) => e.date >= from);
  const stuck = findStuck(recent);
  const overdue = tasks.filter(isOverdue);
  const repeatBlocked = people
    .map((p) => ({ p, days: new Set(recent.filter((e) => e.user_id === p.id && e.status === "blocked").map((e) => e.date)).size }))
    .filter((x) => x.days >= 2)
    .sort((a, b) => b.days - a.days);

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

      <section className="card p-4 border-2 border-accent">
        <h2 className="h2 mb-2">Today&apos;s priorities</h2>
        {alerts ? <AlertList alerts={alerts} /> : <p className="text-sm text-muted">Checking…</p>}
      </section>

      <NewReplies />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Logged this day" value={`${team.length - missing.length} / ${team.length}`} warn={missing.length > 0} />
        <Stat label="Hours this day" value={h(sumH(day))} />
        <Stat label="Blocked (7 days)" value={String(blocked.length)} warn={blocked.length > 0} />
        <Stat label="Open issues" value={String(openIssues.length)}
          sub={openIssues.filter((i) => i.severity === "critical" || i.severity === "high").length ? `${openIssues.filter((i) => i.severity === "critical" || i.severity === "high").length} high/critical` : undefined}
          warn={openIssues.some((i) => i.severity === "critical" || i.severity === "high")} />
      </div>

      <WeekGrid team={people.filter((p) => p.active)} entries={entries} from={from} date={date} onPick={setDate} />

      <section className="card p-4">
        <div className="flex items-baseline gap-2 mb-2">
          <h2 className="h2">Stuck &amp; overdue</h2>
          <span className="text-xs text-muted">same task not done on 3+ days · overdue tasks · repeat blockers (14 days)</span>
        </div>
        <ul className="space-y-1.5 text-sm">
          {overdue.map((t) => (
            <li key={t.id} className="flex gap-2">
              <span className="text-xs font-bold uppercase w-20 shrink-0 text-red-600">overdue</span>
              <Link href="/tasks" className="min-w-0 hover:underline">
                <b>{personName(people.find((p) => p.id === t.assignee_id))}</b> · {t.title}
                <span className="text-muted"> · due {short(t.due_date!)}{t.projects && ` · ${t.projects.name}`}</span>
              </Link>
            </li>
          ))}
          {stuck.map((g) => (
            <li key={g.key} className="flex gap-2">
              <span className={`text-xs font-bold uppercase w-20 shrink-0 ${g.last.status === "blocked" ? "text-red-600" : "text-amber-600"}`}>{g.days} days</span>
              <button className="text-left min-w-0 hover:underline" onClick={() => { setDate(g.last.date); setMember(g.last.user_id); }}>
                <b>{personName(g.last.profiles)}</b> · {g.last.projects?.name ?? "No project"} · {g.last.task}
                <span className="text-muted"> · {g.last.status === "blocked" ? `blocked${g.last.blockers ? `: ${g.last.blockers}` : ""}` : "still in progress"} · since {short(g.first)}</span>
              </button>
            </li>
          ))}
          {repeatBlocked.map(({ p, days }) => (
            <li key={p.id} className="flex gap-2">
              <span className="text-xs font-bold uppercase w-20 shrink-0 text-red-600">blocked ×{days}</span>
              <span><b>{personName(p)}</b> reported blockers on {days} different days. Ask what keeps stopping them; it may be a process problem, not a person problem.</span>
            </li>
          ))}
          {!overdue.length && !stuck.length && !repeatBlocked.length && <li className="text-muted">Nothing stuck. 👍</li>}
        </ul>
      </section>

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
              {list.map((e) => <EntryRow key={e.id} e={e} files replies={comments.filter((c) => c.entry_id === e.id)} />)}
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

interface StuckGroup {
  key: string;
  days: number;
  first: string;
  last: Entry;
}

/** The same piece of work (linked task, or same person + project + task text) logged as not done on 3+ different days. */
function findStuck(entries: Entry[]): StuckGroup[] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    if (!e.task.trim() && !e.task_id) continue;
    const key = e.task_id ?? `${e.user_id}|${e.project_id}|${e.task.trim().toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const out: StuckGroup[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
    const last = list[list.length - 1];
    if (last.status === "done") continue;
    const open = list.filter((e) => e.status !== "done");
    const days = new Set(open.map((e) => e.date)).size;
    if (days >= 3) out.push({ key, days, first: open[0].date, last });
  }
  return out.sort((a, b) => b.days - a.days);
}

function WeekGrid({ team, entries, from, date, onPick }: { team: Profile[]; entries: Entry[]; from: string; date: string; onPick: (d: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <section className="card p-4 overflow-x-auto">
      <h2 className="h2 mb-2">Who logged, last 7 days</h2>
      <table className="text-sm w-full min-w-[520px]">
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-normal pb-1">Person</th>
            {days.map((d) => (
              <th key={d} className={`font-normal pb-1 ${d === date ? "text-accent font-semibold" : ""}`}>
                <button onClick={() => onPick(d)}>{new Date(d + "T00:00").toLocaleDateString(undefined, { weekday: "short" })}<br />{short(d)}</button>
              </th>
            ))}
            <th className="font-normal pb-1 text-right">Hours</th>
          </tr>
        </thead>
        <tbody>
          {team.map((p) => {
            const mine = entries.filter((e) => e.user_id === p.id);
            return (
              <tr key={p.id} className="border-t border-line">
                <td className="py-1 pr-2 truncate max-w-[10rem]">{personName(p)}</td>
                {days.map((d) => {
                  const list = mine.filter((e) => e.date === d);
                  const hrs = sumH(list);
                  const sat = new Date(d + "T00:00").getDay() === 6;
                  const blocked = list.some((e) => e.status === "blocked");
                  return (
                    <td key={d} className="py-1 text-center">
                      <span title={`${list.length} entries`}
                        className={`inline-flex items-center justify-center w-10 h-7 rounded text-xs font-semibold ${
                          list.length ? (blocked ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300")
                            : sat ? "text-muted" : "bg-line/60 text-muted"}`}>
                        {list.length ? (hrs ? h(hrs) : "✓") : sat ? "·" : "—"}
                      </span>
                    </td>
                  );
                })}
                <td className="py-1 text-right font-semibold">{h(sumH(mine))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted mt-2">Green = logged (hours shown), red = blocked that day, — = nothing logged. Saturday is shown as off.</p>
    </section>
  );
}
