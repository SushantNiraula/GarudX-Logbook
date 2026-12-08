"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useProfile } from "@/components/AuthGate";
import { Loading } from "@/components/ui";

export default function Home() {
  const me = useProfile();
  const router = useRouter();
  useEffect(() => router.replace(me.role === "admin" ? "/admin" : "/today"), [me.role, router]);
  return <Loading />;
}
