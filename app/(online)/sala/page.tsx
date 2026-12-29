"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { OnlineShell } from "@/components/online/OnlineShell";
import { RoomScreen } from "@/components/online/RoomScreen";
import { useVisit } from "@/hooks/useOnDevice";
import { loadSavedRoom } from "@/lib/online/savedRoom";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

const neverChanges = () => () => {};
const savedCode = () => loadSavedRoom().code;

/** The room is the saved one, so opening the app again comes back to it. */
export default function Room() {
  const code = useSyncExternalStore(neverChanges, savedCode, () => undefined);
  const visit = useVisit();
  if (code) return <RoomScreen key={`${visit}:${code}`} code={code} />;
  return (
    <>
      <OnlineShell theme={THEMES[DEFAULT_THEME]} />
      {code === null && <NoRoom />}
    </>
  );
}

function NoRoom() {
  const router = useRouter();
  useEffect(() => router.replace("/online"), [router]);
  return null;
}
