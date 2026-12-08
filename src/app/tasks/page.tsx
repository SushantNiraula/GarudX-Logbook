"use client";

import { useState } from "react";
import { Err, useIsAdmin, useProfile } from "@/components/AuthGate";
import TaskRow, { isOverdue } from "@/components/TaskRow";
import { Loading, useLoad } from "@/components/ui";
import { createTask, deleteTask, listProfiles, listProjects, listTasks, saveTask } from "@/lib/data";
import { tracked } from "@/lib/saving";
import { TASK_STATUS_LABEL, personName, type Profile, type Project, type Task, type TaskStatus } from "@/lib/types";

const FILTERS = [
  { k: "open", label: "Open", match: (t: Task) => t.status === "open" || t.status === "in_progress" },
  { k: "late", label: "Overdue", match: isOverdue },
  { k: "done", label: "Done", match: (t: Task) => t.status === "done" },
  { k: "all", label: "All", match: () => true },
];

export default function TasksPage() {
  const admin = useIsAdmin();
  const me = useProfile();
  const [filter, setFilter] = useState("open");
  const [person, setPerson] = useState("");
  const res = useLoad(async () => {
    const [tasks, projects, people] = await Promise.all([listTasks(), listProjects(), admin ? listProfiles() : Promise.resolve([] as Profile[])]);
    return { tasks, projects, people };
  }, []);
  if (!res.data) return <Loading error={res.error} />;
  const { tasks, projects, people } = res.data;
  const f = FILTERS.find((x) => x.k === filter)!;
  const rows = tasks.filter((t) => f.match(t) && (!person || t.assignee_id === person));
  const mine = admin ? rows.filter((t) => t.assignee_id === me.id) : rows;
  const others = admin ? rows.filter((t) => t.assignee_id !== me.id) : [];

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div>
        <h1 className="h1">{admin ? "Tasks" : "My tasks"}</h1>
        <p className="text-sm text-muted">{admin ? "Assign work to one person with a due date. They see it on My day." : "Tasks the admins assigned to you. Log work on them, then mark them done."}</p>
      </div>
      {admin && <NewTask people={people.filter((p) => p.active)} projects={projects} onDone={res.reload} />}
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map((x) => (
          <button key={x.k} className={`chip ${filter === x.k ? "chip-on" : ""}`} onClick={() => setFilter(x.k)}>
            {x.label} <span className="opacity-70">{tasks.filter((t) => x.match(t) && (!person || t.assignee_id === person)).length}</span>
          </button>
        ))}
        {admin && (
          <select className="field !w-auto ml-auto text-sm" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Everyone</option>
            {people.map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
          </select>
        )}
      </div>

      {admin && mine.length > 0 && <h2 className="h2">Assigned to you</h2>}
      <div className="space-y-2">{mine.map((t) => <TaskRow key={t.id} task={t} onChange={res.reload} />)}</div>
      {admin && others.length > 0 && <h2 className="h2">Team</h2>}
      <div className="space-y-2">
        {others.map((t) => (
          <AdminTask key={t.id} task={t} people={people} projects={projects} onChange={res.reload} />
        ))}
      </div>
      {rows.length === 0 && <p className="card p-6 text-center text-muted">Nothing here.</p>}
    </div>
  );
}

function NewTask({ people, projects, onDone }: { people: Profile[]; projects: Project[]; onDone: () => void }) {
  const [f, setF] = useState({ title: "", details: "", assignee_id: "", project_id: "", due_date: "" });
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!f.title.trim()) return setErr("Write what needs doing.");
    if (!f.assignee_id) return setErr("Pick who owns it.");
    setBusy(true);
    try {
      await createTask({ title: f.title.trim(), details: f.details.trim(), assignee_id: f.assignee_id, project_id: f.project_id || null, due_date: f.due_date || null });
      setF({ ...f, title: "", details: "" });
      onDone();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button className="btn w-full" onClick={() => setOpen(true)}>+ Assign a task</button>;
  return (
    <form onSubmit={submit} className="card p-4 space-y-3">
      <input className="field font-semibold" autoFocus placeholder="What needs doing, e.g. Charge all 6S packs for Hydra test" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="field" rows={2} placeholder="Details: how, what done looks like (optional)" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
      <div className="grid sm:grid-cols-3 gap-2">
        <label className="block"><span className="lbl">Owner</span>
          <select className="field" value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}>
            <option value="">Who?</option>
            {people.map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
          </select>
        </label>
        <label className="block"><span className="lbl">Project</span>
          <select className="field" value={f.project_id} onChange={(e) => setF({ ...f, project_id: e.target.value })}>
            <option value="">—</option>
            {projects.filter((p) => p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="lbl">Due</span>
          <input type="date" className="field" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
        </label>
      </div>
      <div className="flex gap-2">
        <button className="btn" disabled={busy}>Assign</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
      </div>
      <Err msg={err} />
    </form>
  );
}

const STATUSES: TaskStatus[] = ["open", "in_progress", "done", "cancelled"];

function AdminTask({ task, people, projects, onChange }: { task: Task; people: Profile[]; projects: Project[]; onChange: () => void }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ title: task.title, details: task.details, assignee_id: task.assignee_id, project_id: task.project_id ?? "", due_date: task.due_date ?? "" });
  const who = personName(people.find((p) => p.id === task.assignee_id));

  if (!edit) {
    return (
      <div className="relative">
        <TaskRow task={task} who={who} onChange={onChange} />
        <button className="absolute bottom-3 right-3 link text-sm" onClick={() => setEdit(true)}>Edit</button>
      </div>
    );
  }
  return (
    <div className="card p-3 space-y-2">
      <input className="field font-semibold" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="field" rows={2} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
      <div className="grid sm:grid-cols-3 gap-2">
        <select className="field" value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}>
          {people.filter((p) => p.active || p.id === task.assignee_id).map((p) => <option key={p.id} value={p.id}>{personName(p)}</option>)}
        </select>
        <select className="field" value={f.project_id} onChange={(e) => setF({ ...f, project_id: e.target.value })}>
          <option value="">—</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input type="date" className="field" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {STATUSES.map((s) => (
          <button key={s} className={`chip ${task.status === s ? "chip-on" : ""}`} onClick={() => void tracked(saveTask(task.id, { status: s })).then(onChange)}>
            {TASK_STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button className="btn" onClick={async () => {
          await tracked(saveTask(task.id, { title: f.title.trim(), details: f.details.trim(), assignee_id: f.assignee_id, project_id: f.project_id || null, due_date: f.due_date || null }));
          setEdit(false);
          onChange();
        }}>Save</button>
        <button className="btn-ghost" onClick={() => setEdit(false)}>Cancel</button>
        <button className="ml-auto text-sm text-red-600 hover:underline" onClick={async () => {
          if (!confirm("Delete this task? Logged work stays; it just loses the link. Prefer Cancelled to keep a record.")) return;
          await tracked(deleteTask(task.id));
          onChange();
        }}>Delete</button>
      </div>
    </div>
  );
}
