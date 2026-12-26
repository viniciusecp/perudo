"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLocalGame } from "@/components/LocalGame";
import { StyleScreen } from "@/components/StyleScreen";

export default function ChangeStyle() {
  const { backToGame } = useLocalGame();
  const router = useRouter();

  useEffect(() => router.prefetch("/jogar"), [router]);

  return <StyleScreen onPlay={backToGame} />;
}
