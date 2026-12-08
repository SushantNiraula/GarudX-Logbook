"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Attachments, { ACCEPT } from "@/components/Attachments";
import { fileIcon } from "@/components/FileViewer";
import { Err, useIsAdmin, useProfile } from "@/components/AuthGate";
import { Loading, useLoad } from "@/components/ui";
import {
  allNoticeReads, createNotice, deleteNotice, listNotices, markNoticesRead, myReadNoticeIds, saveNotice, teamDirectory, uploadFile,
} from "@/lib/data";
import { bsLabel } from "@/lib/bs";
import { tracked } from "@/lib/saving";
import type { Notice, Teammate } from "@/lib/types";

export default function NoticesPage() {
  const admin = useIsAdmin();
  const res = useLoad(async () => {
    const [notices, read, team, reads] = await Promise.all([
      listNotices(), myReadNoticeIds(), teamDirectory(), admin ? allNoticeReads() : Promise.resolve([]),
    ]);
    return { notices, unread: new Set(notices.filter((n) => !read.has(n.id)).map((n) => n.id)), team, reads };
  }, []);

  // Viewing the board marks everything on it as read; the "New" badges stay until the next visit.
  useEffect(() => {
    if (!res.data?.unread.size) return;
    markNoticesRead([...res.data.unread]).then(() => window.dispatchEvent(new Event("notices-read")), () => {});
  }, [res.data]);

  if (!res.data) return <Loading error={res.error} />;
  const { notices, unread, team, reads } = res.data;

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div>
        <h1 className="h1">Notices</h1>
        <p className="text-sm text-muted">Instructions and updates for the whole team. {admin ? "Only admins can post." : "Posted by the admins."}</p>
      </div>
      {admin && <Composer onPosted={res.reload} />}
      {notices.map((n) => (
        <NoticeCard key={n.id} n={n} isNew={unread.has(n.id)} team={team}
          seen={reads.filter((r) => r.notice_id === n.id)} admin={admin} onChange={res.reload} />
      ))}
      {notices.length === 0 && <p className="card p-8 text-center text-muted">No notices yet.</p>}
    </div>
  );
}

function when(ts: string): string {
  const d = new Date(ts);
  const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${bsLabel(isoDate)} · ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

/** Plain text with clickable links. */
function Body({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer" className="link">{p}</a> : <Fragment key={i}>{p}</Fragment>,
      )}
    </p>
  );
}

function Composer({ onPosted }: { onPosted: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!title.trim() && !body.trim()) return setErr("Write a title or a message.");
    const big = files.find((f) => f.size > 20 * 1024 * 1024);
    if (big) return setErr(`${big.name} is over 20 MB.`);
    setBusy("Posting…");
    try {
      const n = await createNotice({ title: title.trim(), body: body.trim(), pinned });
      for (const f of files) {
        setBusy(`Uploading ${f.name}…`);
        await uploadFile({ notice_id: n.id }, f);
      }
      setTitle("");
      setBody("");
      setPinned(false);
      setFiles([]);
      onPosted();
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy("");
    }
  }

  return (
    <form onSubmit={post} className="card p-4 space-y-3">
      <input className="field font-semibold" placeholder="Title, e.g. Tomorrow: Hydra field test" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="field" rows={5} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={"What the team should do, who does what, how, by when.\ne.g. Ram + Sita: charge all 6S packs tonight. Meet at the field 7:00."} />
      {files.length > 0 && (
        <ul className="text-sm space-y-1">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="truncate flex-1">{fileIcon({ name: f.name, mime: f.type })} {f.name}</span>
              <button type="button" className="text-xs text-red-600" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-ghost text-sm" onClick={() => input.current?.click()}>📎 Photos / PDF / spreadsheet</button>
        <input ref={input} type="file" multiple hidden accept={ACCEPT}
          onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin to top</label>
        <button className="btn ml-auto" disabled={!!busy}>{busy || "Post to team"}</button>
      </div>
      <Err msg={err} />
    </form>
  );
}

function NoticeCard({ n, isNew, team, seen, admin, onChange }: {
  n: Notice; isNew: boolean; team: Teammate[]; seen: { user_id: string; read_at: string }[]; admin: boolean; onChange: () => void;
}) {
  const me = useProfile();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(n.title);
  const [body, setBody] = useState(n.body);
  const [showSeen, setShowSeen] = useState(false);
  const author = team.find((t) => t.id === n.posted_by)?.full_name ?? "Admin";
  const others = team.filter((t) => t.id !== n.posted_by);
  const seenIds = new Set(seen.map((s) => s.user_id));
  const seenCount = others.filter((t) => seenIds.has(t.id)).length;

  async function save() {
    await tracked(saveNotice(n.id, { title: title.trim(), body: body.trim() }));
    setEditing(false);
    onChange();
  }

  return (
    <article className={`card p-4 space-y-3 ${n.pinned ? "border-accent" : ""}`}>
      <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-semibold">{author}{n.posted_by === me.id && <span className="text-muted font-normal"> (you)</span>}</span>
        <span className="text-xs text-muted">{when(n.created_at)}{n.updated_at.slice(0, 16) !== n.created_at.slice(0, 16) && " · edited"}</span>
        {n.pinned && <span className="text-xs font-bold text-accent">📌 Pinned</span>}
        {isNew && <span className="text-xs font-bold text-white bg-accent rounded px-1.5">New</span>}
      </header>

      {editing ? (
        <div className="space-y-2">
          <input className="field font-semibold" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="field" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          <Attachments owner={{ notice_id: n.id }} large canEdit />
          <div className="flex gap-2">
            <button className="btn" onClick={save}>Save</button>
            <button className="btn-ghost" onClick={() => { setEditing(false); setTitle(n.title); setBody(n.body); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          {n.title && <h2 className="text-lg font-bold leading-snug">{n.title}</h2>}
          {n.body && <Body text={n.body} />}
          <Attachments owner={{ notice_id: n.id }} large canEdit={false} />
        </>
      )}

      {admin && !editing && (
        <footer className="pt-2 border-t border-line space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button className="link" onClick={() => setShowSeen((x) => !x)}>👁 Opened by {seenCount} / {others.length}</button>
            <button className="link" onClick={() => void tracked(saveNotice(n.id, { pinned: !n.pinned }).then(onChange))}>{n.pinned ? "Unpin" : "Pin"}</button>
            <button className="link" onClick={() => setEditing(true)}>Edit</button>
            <button className="text-red-600 hover:underline ml-auto" onClick={async () => {
              if (!confirm("Delete this notice and its attachments for everyone?")) return;
              await tracked(deleteNotice(n.id));
              onChange();
            }}>Delete</button>
          </div>
          {showSeen && (
            <div className="text-sm grid sm:grid-cols-2 gap-1">
              {others.map((t) => {
                const r = seen.find((s) => s.user_id === t.id);
                return (
                  <div key={t.id} className={r ? "" : "text-muted"}>
                    {r ? "✓" : "○"} {t.full_name}{r && <span className="text-xs text-muted"> · {new Date(r.read_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
                  </div>
                );
              })}
            </div>
          )}
        </footer>
      )}
    </article>
  );
}
