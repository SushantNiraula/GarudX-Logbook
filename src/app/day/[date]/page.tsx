"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import EntryCard from "@/components/EntryCard";
import NewReplies from "@/components/NewReplies";
import TaskRow from "@/components/TaskRow";
import LunchTick from "@/components/LunchTick";
import { Loading, useLoad } from "@/components/ui";
import { createEntry, listComments, listEvents, listProjects, listTasks, myEntries, unreadNoticeCount } from "@/lib/data";
import { useProfile } from "@/components/AuthGate";
import { bsLabel } from "@/lib/bs";
import { addDays, isValidDate, pretty, today } from "@/lib/dates";
import { tracked } from "@/lib/saving";
import { categoryColor, eventNeeds, timeLabel, type CalEvent, type Comment, type Entry, type Project, type Task } from "@/lib/types";

export default function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = use(params);
  const router = useRouter();
  const me = useProfile();
  const ok = isValidDate(date);
  const res = useLoad(
    async () => {
      if (!ok) return null;
      const [projects, entries, prev, events, unread, tasks] = await Promise.all([
        listProjects(), myEntries(date, date), myEntries(addDays(date, -7), addDays(date, -1)), listEvents(date, addDays(date, 6)), unreadNoticeCount(),
        listTasks({ open: true, assignee: me.id }),
      ]);
      const comments = await listComments(entries.map((e) => e.id));
      return { projects, entries, prev, events, unread, tasks, comments };
    },
    [date],
  );

  if (!ok) return <Loading error="Bad date in the address." />;
  if (!res.data) return <Loading error={res.error} />;
  return <Day key={date} date={date} projects={res.data.projects} initial={res.data.entries} prev={res.data.prev} events={res.data.events} unread={res.data.unread}
    tasks={res.data.tasks} comments={res.data.comments} reload={res.reload} go={(d) => router.push(`/day/${d}`)} />;
}

function Day({ date, projects, initial, prev, events, unread, tasks, comments, reload, go }: {
  date: string; projects: Project[]; initial: Entry[]; prev: Entry[]; events: CalEvent[]; unread: number;
  tasks: Task[]; comments: Comment[]; reload: () => void; go: (d: string) => void;
}) {
  const me = useProfile();
  const mine = events.filter((e) => eventNeeds(e, me.id));
  const [entries, setEntries] = useState(initial);
  const [projectId, setProjectId] = useState("");
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const active = projects.filter((p) => p.status === "active");
  const hours = entries.reduce((s, e) => s + (Number(e.hours) || 0), 0);

  // Unfinished work from the last 7 days, newest first, one per project+task.
  const carry: Entry[] = [];
  const seen = new Set(entries.map((e) => `${e.project_id}|${e.task.trim().toLowerCase()}`));
  for (const e of [...prev].reverse()) {
    const k = `${e.project_id}|${e.task.trim().toLowerCase()}`;
    if (e.status !== "done" && e.task && !seen.has(k) && !(e.task_id && tasks.some((t) => t.id === e.task_id))) {
      seen.add(k);
      carry.push(e);
    }
  }

  async function add(p: { project_id: string | null; task: string; next?: string }) {
    setBusy(true);
    const row = await tracked(createEntry({ date, project_id: p.project_id, task: p.task, status: "in_progress", how: p.next ? `Plan: ${p.next}` : "" }));
    if (row) setEntries((x) => [...x, row]);
    setBusy(false);
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <header className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost" onClick={() => go(addDays(date, -1))} aria-label="Previous day">←</button>
        <div className="flex-1 min-w-0">
          <h1 className="h1 leading-tight">{date === today() ? "Today" : pretty(date)}</h1>
          <div className="text-sm text-muted">{pretty(date)} · {bsLabel(date)}</div>
        </div>
        <input type="date" className="field !w-auto" value={date} onChange={(e) => e.target.value && go(e.target.value)} />
        <button className="btn-ghost" onClick={() => go(addDays(date, 1))} aria-label="Next day">→</button>
      </header>

      <NewReplies />

      {tasks.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-baseline">
            <h2 className="h2">Your tasks</h2>
            <Link href="/tasks" className="link text-sm ml-auto">All tasks →</Link>
          </div>
          {tasks.map((t) => <TaskRow key={t.id} task={t} compact onChange={reload} />)}
        </section>
      )}

      {unread > 0 && (
        <Link href="/notices" className="card p-3 flex items-center gap-2 border-accent hover:bg-accent-soft">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" />
          <span className="font-semibold">{unread} new {unread === 1 ? "notice" : "notices"} from the admins</span>
          <span className="ml-auto text-accent">Read →</span>
        </Link>
      )}

      {mine.length > 0 && (
        <Link href="/calendar" className="card p-3 block space-y-1 hover:border-accent">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">You&apos;re needed · next 7 days</div>
          {mine.map((e) => (
            <div key={e.id} className="flex items-center gap-2 text-sm">
              <span className="h-2 w-2 rounded-full shrink-0" style={{ background: categoryColor(e.category) }} />
              <span className="font-medium truncate">{e.title}</span>
              <span className="text-muted truncate">· {e.date === date ? "this day" : pretty(e.date)} · {timeLabel(e)}{e.venue && ` · ${e.venue}`}</span>
            </div>
          ))}
        </Link>
      )}

      <LunchTick date={date} />

      <div className="flex items-center justify-between text-sm">
        <span>
          <b>{entries.length}</b> {entries.length === 1 ? "entry" : "entries"} · <b>{hours.toFixed(hours % 1 ? 2 : 0)}</b> h logged
        </span>
        {date !== today() && <button className="link" onClick={() => go(today())}>Go to today</button>}
      </div>

      {entries.map((e) => (
        <EntryCard key={e.id} entry={e} projects={projects} comments={comments.filter((c) => c.entry_id === e.id)}
          taskTitle={e.task_id ? (tasks.find((t) => t.id === e.task_id)?.title ?? "assigned task") : undefined}
          onChange={(n) => setEntries((x) => x.map((y) => (y.id === n.id ? { ...y, ...n } : y)))}
          onDelete={(id) => setEntries((x) => x.filter((y) => y.id !== id))} />
      ))}

      <form className="card p-4 space-y-3" onSubmit={async (ev) => {
        ev.preventDefault();
        await add({ project_id: projectId || null, task: task.trim() });
        setTask("");
      }}>
        <div className="font-semibold">Add work for this day</div>
        {active.length === 0 && <p className="text-sm text-muted">No projects yet. Ask the admin to add them.</p>}
        <div className="flex flex-wrap gap-2">
          <select className="field !w-auto" value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
            <option value="">Project…</option>
            {active.map((p) => <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ""}{p.name}</option>)}
          </select>
          <input className="field flex-1 min-w-[12rem]" placeholder="Task" value={task} onChange={(e) => setTask(e.target.value)} required />
          <button className="btn" disabled={busy}>Add</button>
        </div>
        <p className="text-xs text-muted">Worked on two or three projects today? Add one entry for each.</p>
      </form>

      {carry.length > 0 && (
        <section className="card p-4 space-y-2">
          <div className="font-semibold">Unfinished from the last week</div>
          {carry.slice(0, 8).map((e) => (
            <div key={e.id} className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: e.projects?.color ?? "var(--line)" }} />
              <span className="flex-1 min-w-0 truncate">
                <b>{e.projects?.name ?? "—"}</b> · {e.task}
                {e.next && <span className="text-muted"> → {e.next}</span>}
              </span>
              <button className="btn-ghost !py-1 text-sm" disabled={busy} onClick={() => add({ project_id: e.project_id, task: e.task, next: e.next })}>
                Continue today
              </button>
            </div>
          ))}
        </section>
      )}

      <p className="text-sm text-muted text-center">
        Something broke or nearly went wrong? <Link className="link" href="/issues/new">Report an issue</Link>
      </p>
    </div>
  );
}
