"use client";

import { useEffect, useRef, useState } from "react";
import { deleteFile, listFiles, ownerKey, signedUrls, uploadFile, type Owner } from "@/lib/data";
import { tracked } from "@/lib/saving";
import type { FileRow } from "@/lib/types";
import FileViewer, { fileIcon } from "./FileViewer";

export const ACCEPT = "image/*,application/pdf,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,.zip,.log,.bin";

/** Photos, PDFs and logs attached to an entry, an issue or a notice. `large` shows images full width (notices). */
export default function Attachments({ owner, canEdit = true, large = false }: { owner: Owner; canEdit?: boolean; large?: boolean }) {
  const key = ownerKey(owner).join(":");
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [viewing, setViewing] = useState<FileRow | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    listFiles(owner)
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

  const isImg = (f: FileRow) => f.mime.startsWith("image/");
  const open = (f: FileRow) => urls[f.path] && setViewing(f);

  return (
    <div className="space-y-2">
      {large && !!files?.length && (
        <div className="space-y-2">
          {files.filter(isImg).map((f) => (
            <div key={f.id} className="relative">
              <button type="button" className="block w-full" onClick={() => open(f)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls[f.path]} alt={f.name} className="w-full max-h-[70vh] object-contain rounded-lg border border-line bg-paper" />
              </button>
              {canEdit && <button type="button" onClick={() => remove(f)} className="absolute top-2 right-2 btn-ghost !py-1 text-xs">Remove</button>}
            </div>
          ))}
          {files.filter((f) => !isImg(f)).map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-lg border border-line p-2.5">
              <button type="button" onClick={() => open(f)} className="link flex-1 truncate text-left">{fileIcon(f)} {f.name}</button>
              {canEdit && <button type="button" onClick={() => remove(f)} className="text-xs text-red-600">Remove</button>}
            </div>
          ))}
        </div>
      )}
      {!large && !!files?.length && (
        <div className="flex flex-wrap gap-2">
          {files.map((f) => (
            <div key={f.id} className="relative group">
              <button type="button" onClick={() => open(f)} title={`Open ${f.name}`}>
                {isImg(f) && urls[f.path] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[f.path]} alt={f.name} className="h-24 w-24 object-cover rounded-lg border border-line hover:border-accent" />
                ) : (
                  <span className="h-24 w-24 flex flex-col items-center justify-center text-center text-xs p-2 rounded-lg border border-line bg-paper hover:border-accent break-all">
                    <span className="text-2xl">{fileIcon(f)}</span>
                    <span className="line-clamp-2">{f.name}</span>
                  </span>
                )}
              </button>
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
            📎 Attach photo / PDF / spreadsheet
          </button>
          {busy && <span className="text-sm text-muted">{busy}</span>}
          <input ref={input} type="file" multiple hidden accept={ACCEPT} onChange={(e) => onFiles(e.target.files)} />
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {viewing && urls[viewing.path] && <FileViewer file={viewing} url={urls[viewing.path]} onClose={() => setViewing(null)} />}
    </div>
  );
}
