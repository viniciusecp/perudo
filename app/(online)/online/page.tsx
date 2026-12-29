"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { EntryScreen } from "@/components/online/EntryScreen";
import { OnlineShell } from "@/components/online/OnlineShell";
import { useOnDevice, useVisit } from "@/hooks/useOnDevice";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

const blank = <OnlineShell theme={THEMES[DEFAULT_THEME]} />;

export default function Online() {
  return (
    <Suspense fallback={blank}>
      <Entry />
    </Suspense>
  );
}

function Entry() {
  const link = useSearchParams();
  const onDevice = useOnDevice();
  const visit = useVisit();
  // A new screen for each visit and each link.
  return onDevice ? <EntryScreen key={`${visit}:${link}`} link={link} /> : blank;
}
