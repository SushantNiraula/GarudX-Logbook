"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { tracked } from "@/lib/saving";

/** Debounced autosave. Saves 700 ms after typing stops, and on blur. */
function useAutosave(initial: string, onSave: (v: string) => Promise<unknown>) {
  const [value, setValue] = useState(initial);
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(onSave);

  useEffect(() => {
    latest.current = onSave;
  }, [onSave]);

  // Follow external changes (e.g. after a reload) when the user isn't editing.
  useEffect(() => {
    if (initial !== saved.current) {
      saved.current = initial;
      const t = setTimeout(() => setValue(initial), 0);
      return () => clearTimeout(t);
    }
  }, [initial]);

  function flush(v: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (v === saved.current) return;
    saved.current = v;
    void tracked(latest.current(v));
  }

  function change(v: string) {
    setValue(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(v), 700);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { value, change, flush };
}

export function AutoText({
  value,
  onSave,
  placeholder,
  rows = 2,
  className = "",
  label,
}: {
  value: string;
  onSave: (v: string) => Promise<unknown>;
  placeholder?: string;
  rows?: number;
  className?: string;
  label?: ReactNode;
}) {
  const a = useAutosave(value ?? "", onSave);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [a.value]);

  const area = (
    <textarea
      ref={ref}
      className={`field resize-none overflow-hidden ${className}`}
      rows={rows}
      placeholder={placeholder}
      value={a.value}
      onChange={(e) => a.change(e.target.value)}
      onBlur={(e) => a.flush(e.target.value)}
    />
  );
  if (!label) return area;
  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {area}
    </label>
  );
}

export function AutoInput({
  value,
  onSave,
  placeholder,
  className = "",
  type = "text",
  label,
}: {
  value: string;
  onSave: (v: string) => Promise<unknown>;
  placeholder?: string;
  className?: string;
  type?: string;
  label?: ReactNode;
}) {
  const a = useAutosave(value ?? "", onSave);
  const input = (
    <input
      type={type}
      className={`field ${className}`}
      placeholder={placeholder}
      value={a.value}
      onChange={(e) => a.change(e.target.value)}
      onBlur={(e) => a.flush(e.target.value)}
    />
  );
  if (!label) return input;
  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {input}
    </label>
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  labels,
  allowNone = false,
}: {
  options: readonly T[];
  value: T | null;
  onChange: (v: T | null) => void;
  labels?: Partial<Record<T, string>>;
  allowNone?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          className={`chip ${value === o ? "chip-on" : ""}`}
          onClick={() => onChange(allowNone && value === o ? null : o)}
        >
          {labels?.[o] ?? String(o)}
        </button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2.5 py-1 cursor-pointer select-none">
      <input type="checkbox" className="box" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3 mb-3">
        <h2 className="h2">{title}</h2>
        <div className="flex items-center gap-3">
          {hint && <span className="text-muted text-sm hidden sm:inline">{hint}</span>}
          {right}
        </div>
      </div>
      {children}
    </section>
  );
}

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; error: string; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (d) => live && (setData(d), setError("")),
      (e) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, reload: () => setN((x) => x + 1) };
}

export function Loading({ error }: { error?: string }) {
  return <div className="p-8 text-center text-muted">{error ? <span className="text-red-600">{error}</span> : "Loading…"}</div>;
}
