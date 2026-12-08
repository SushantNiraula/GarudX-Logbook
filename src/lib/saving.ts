"use client";

// Tiny global save tracker so the top bar can show Saving… / Saved / Error.
type State = { pending: number; error: string };
let state: State = { pending: 0, error: "" };
const subs = new Set<(s: State) => void>();

function emit() {
  for (const f of subs) f(state);
}

export function subscribeSaving(f: (s: State) => void): () => void {
  subs.add(f);
  f(state);
  return () => subs.delete(f);
}

export function getSavingState(): State {
  return state;
}

/** Wraps a save so it is counted, and errors are surfaced instead of lost. */
export async function tracked<T>(p: Promise<T>): Promise<T | undefined> {
  state = { ...state, pending: state.pending + 1 };
  emit();
  try {
    const r = await p;
    state = { pending: state.pending - 1, error: "" };
    emit();
    return r;
  } catch (e) {
    state = { pending: state.pending - 1, error: e instanceof Error ? e.message : String(e) };
    emit();
    return undefined;
  }
}

// Warn before closing the tab while a save is in flight.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (state.pending > 0) e.preventDefault();
  });
}
