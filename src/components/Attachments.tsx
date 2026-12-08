"use client";

import { useEffect, useRef, useState } from "react";
import { deleteFile, listFiles, signedUrls, uploadFile } from "@/lib/data";
import { tracked } from "@/lib/saving";
import type { FileRow } from "@/lib/types";

type Owner = { entry_id: string } | { issue_id: string };

/** Photos, PDFs and logs attached to an entry or an issue. */
export default function Attachments({ owner, canEdit = true }: { owner: Owner; canEdit?: boolean }) {
  const key = "entry_id" in owner ? owner.entry_id : owner.issue_id;
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    const o: Owner = "entry_id" in owner ? { entry_id: owner.entry_id } : { issue_id: owner.issue_id };
    listFiles(o)
      .then(async (f) => {
        if (!live) return;
        setFiles(f);
        const u = await signedUrls(f.map((x) => x.path));
        if (live) setUrls(u);
      })
      .catch((e) => live && setErr(String(e?.message ?? e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setErr("");
    for (const f of Array.from(list)) {
      if (f.size > 20 * 1024 * 1024) {
        setErr(`${f.name} is over 20 MB.`);
        continue;
      }
      setBusy(`Uploading ${f.name}…`);
      try {
        const row = await uploadFile(owner, f);
        const u = await signedUrls([row.path]);
        setFiles((x) => [...(x ?? []), row]);
        setUrls((x) => ({ ...x, ...u }));
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    }
    setBusy("");
    if (input.current) input.current.value = "";
  }

  async function remove(f: FileRow) {
    if (!confirm(`Delete ${f.name}?`)) return;
    await tracked(deleteFile(f));
    setFiles((x) => (x ?? []).filter((y) => y.id !== f.id));
  }

  if (!files?.length && !canEdit) return null;

  return (
    <div className="space-y-2">
      {!!files?.length && (
        <div className="flex flex-wrap gap-2">
          {files.map((f) => (
            <div key={f.id} className="relative group">
              {f.mime.startsWith("image/") && urls[f.path] ? (
                <a href={urls[f.path]} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urls[f.path]} alt={f.name} className="h-24 w-24 object-cover rounded-lg border border-line" />
                </a>
              ) : (
                <a href={urls[f.path]} target="_blank" rel="noreferrer"
                  className="h-24 w-24 flex items-center justify-center text-center text-xs p-2 rounded-lg border border-line bg-paper link break-all">
                  📄 {f.name}
                </a>
              )}
              {canEdit && (
                <button type="button" onClick={() => remove(f)} title="Delete"
                  className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-panel border border-line text-xs opacity-80 hover:opacity-100">
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {canEdit && (
        <div className="flex items-center gap-3">
          <button type="button" className="btn-ghost text-sm" onClick={() => input.current?.click()} disabled={!!busy}>
            📎 Attach photo / file
          </button>
          {busy && <span className="text-sm text-muted">{busy}</span>}
          <input ref={input} type="file" multiple hidden accept="image/*,application/pdf,.txt,.csv,.zip,.log,.bin"
            onChange={(e) => onFiles(e.target.files)} />
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
