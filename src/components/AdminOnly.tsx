"use client";

import type { ReactNode } from "react";
import { useIsAdmin } from "./AuthGate";

/** UI guard only. The database refuses admin reads and writes for members regardless. */
export default function AdminOnly({ children }: { children: ReactNode }) {
  return useIsAdmin() ? <>{children}</> : <p className="p-8 text-center text-muted">Only the admin can open this page.</p>;
}
