"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { StyleScreen } from "@/components/StyleScreen";

export default function Home() {
  const router = useRouter();

  // The game comes with this screen, so choosing a style waits for nothing.
  useEffect(() => router.prefetch("/jogar"), [router]);

  // Replaced, so going back from the game leaves the app.
  return <StyleScreen onPlay={() => router.replace("/jogar")} />;
}
