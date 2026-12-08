"use client";

import { useEffect, useState } from "react";
import { downloadUrl } from "@/lib/data";
import { colName, parseSheet, sheetKind, type Sheet } from "@/lib/sheets";
import type { FileRow } from "@/lib/types";

export function fileIcon(f: Pick<FileRow, "name" | "mime">): string {
  if (f.mime.startsWith("image/")) return "🖼";
  if (f.mime === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) return "📄";
  if (sheetKind(f.name, f.mime)) return "📊";
  return "📎";
}

/** Full-screen viewer: images, PDFs, spreadsheets; download for everything. */
export default function FileViewer({ file, url, onClose }: { file: FileRow; url: string; onClose: () => void }) {
  const [dl, setDl] = useState("");
  const kind = sheetKind(file.name, file.mime);
  const isImg = file.mime.startsWith("image/");
  const isPdf = file.mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    let live = true;
    downloadUrl(file.path, file.name).then((u) => live && setDl(u), () => {});
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      live = false;
      window.removeEventListener("keydown", esc);
    };
  }, [file, onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex flex-col" onClick={onClose}>
      <div className="flex items-center gap-2 p-2 sm:p-3 bg-panel border-b border-line" onClick={(e) => e.stopPropagation()}>
        <span className="font-semibold truncate flex-1">{fileIcon(file)} {file.name}</span>
        <span className="text-xs text-muted hidden sm:inline">{(file.size / 1024 / 1024).toFixed(file.size > 1e6 ? 1 : 2)} MB</span>
        <a className="btn-ghost text-sm" href={url} target="_blank" rel="noreferrer">Open in new tab</a>
        {dl ? <a className="btn text-sm" href={dl}>Download</a> : <span className="btn text-sm opacity-60">Download</span>}
        <button className="btn-ghost text-sm" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto" onClick={(e) => e.stopPropagation()}>
        {isImg && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={file.name} className="max-w-full max-h-full mx-auto object-contain p-2" />
        )}
        {isPdf && <iframe src={url} title={file.name} className="w-full h-full bg-white" />}
        {kind && kind !== "other-sheet" && <SheetView url={url} kind={kind} />}
        {kind === "other-sheet" && (
          <Message>
            Preview isn&apos;t available for this spreadsheet format ({file.name.split(".").pop()}). Download it, or save it as .xlsx or .csv
            before uploading so everyone can view it here.
          </Message>
        )}
        {!isImg && !isPdf && !kind && <Message>No preview for this file type. Use Download.</Message>}
      </div>
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="m-6 card p-6 text-center max-w-lg mx-auto">{children}</div>;
}

function SheetView({ url, kind }: { url: string; kind: "xlsx" | "csv" | "tsv" }) {
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`Download failed (${r.status})`);
        return r.arrayBuffer();
      })
      .then((b) => parseSheet(b, kind))
      .then((s) => live && setSheets(s), (e) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [url, kind]);

  if (err) return <Message>Couldn&apos;t read this spreadsheet: {err}. Use Download.</Message>;
  if (!sheets) return <Message>Reading spreadsheet…</Message>;
  const sh = sheets[tab] ?? sheets[0];
  const cols = Math.max(0, ...sh.rows.map((r) => r.length));

  return (
    <div className="bg-panel min-h-full flex flex-col">
      {sheets.length > 1 && (
        <div className="flex gap-1 p-2 border-b border-line overflow-x-auto sticky top-0 bg-panel z-10">
          {sheets.map((s, i) => (
            <button key={i} className={`chip whitespace-nowrap ${i === tab ? "chip-on" : ""}`} onClick={() => setTab(i)}>{s.name}</button>
          ))}
        </div>
      )}
      {sh.rows.length === 0 ? (
        <Message>This sheet is empty.</Message>
      ) : (
        <table className="text-sm border-collapse">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-20 bg-paper border border-line px-2 text-muted text-xs" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="sticky top-0 z-10 bg-paper border border-line px-2 py-1 text-muted text-xs font-normal">{colName(c + 1)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sh.rows.map((r, i) => (
              <tr key={i}>
                <td className="sticky left-0 bg-paper border border-line px-2 text-muted text-xs text-right">{i + 1}</td>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c} className="border border-line px-2 py-1 whitespace-pre max-w-[24rem] overflow-hidden text-ellipsis align-top">{r[c] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {sh.truncated && <p className="p-3 text-sm text-muted">Showing the first 2,000 rows. Download for the full file.</p>}
    </div>
  );
}
