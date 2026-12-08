"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { today } from "@/lib/dates";

export default function Today() {
  const router = useRouter();
  useEffect(() => router.replace(`/day/${today()}`), [router]);
  return <Loading />;
}
