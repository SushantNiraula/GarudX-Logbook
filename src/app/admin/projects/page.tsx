"use client";

import { useState } from "react";
import AdminOnly from "@/components/AdminOnly";
import { Err } from "@/components/AuthGate";
import { AutoInput, AutoText, Chips, Loading, Section, useLoad } from "@/components/ui";
import { createProject, listProjects, saveProject } from "@/lib/data";
import { tracked } from "@/lib/saving";
import type { Project } from "@/lib/types";

const COLORS = ["#c2412d", "#2563eb", "#16a34a", "#9333ea", "#ca8a04", "#0891b2", "#db2777", "#475569"];
const STATUSES = ["active", "paused", "done"] as const;

export default function Projects() {
  return (
    <AdminOnly>
      <ProjectsPage />
    </AdminOnly>
  );
}

function ProjectsPage() {
  const res = useLoad(listProjects, []);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  if (!res.data) return <Loading error={res.error} />;
  const list = res.data;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      await createProject({ name: name.trim(), code: code.trim(), color: COLORS[list.length % COLORS.length] });
      setName("");
      setCode("");
      res.reload();
    } catch (x) {
      const m = x instanceof Error ? x.message : String(x);
      setErr(/duplicate|unique/i.test(m) ? "A project with that name already exists." : m);
    }
  }

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <h1 className="h1">Projects</h1>
      <Section title="New project">
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input className="field flex-1 min-w-[14rem]" placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input className="field !w-32" placeholder="Code (opt.)" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn">Add</button>
        </form>
        <Err msg={err} />
        <p className="text-xs text-muted mt-2">Members pick from active projects when they log work. Paused and done projects stay in reports.</p>
      </Section>
      {list.map((p) => <ProjectCard key={p.id} p={p} />)}
    </div>
  );
}

function ProjectCard({ p: initial }: { p: Project }) {
  const [p, setP] = useState(initial);
  const patch = (x: Partial<Project>) => {
    setP((y) => ({ ...y, ...x }));
    return tracked(saveProject(p.id, x));
  };
  return (
    <section className={`card p-4 space-y-3 ${p.status === "done" ? "opacity-60" : ""}`} style={{ borderLeft: `4px solid ${p.color}` }}>
      <div className="flex flex-wrap gap-2">
        <div className="flex-1 min-w-[12rem]"><AutoInput className="font-semibold" value={p.name} onSave={(v) => (v.trim() ? patch({ name: v.trim() }) : Promise.resolve())} /></div>
        <div className="w-32"><AutoInput value={p.code} placeholder="Code" onSave={(v) => patch({ code: v })} /></div>
      </div>
      <AutoText value={p.description} rows={1} placeholder="Goal, client, deadline…" onSave={(v) => patch({ description: v })} />
      <div className="flex flex-wrap items-center gap-3">
        <Chips options={STATUSES} value={p.status} onChange={(v) => v && patch({ status: v })} />
        <div className="flex gap-1 ml-auto">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={c} onClick={() => patch({ color: c })}
              className={`h-6 w-6 rounded-full border-2 ${p.color === c ? "border-fg" : "border-transparent"}`} style={{ background: c }} />
          ))}
        </div>
      </div>
    </section>
  );
}
