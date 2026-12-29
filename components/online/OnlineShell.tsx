"use client";

import { useEffect, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { roomVariables } from "@/components/themeVariables";
import type { Theme } from "@/lib/themes";

/** The frame of the online screens, in the saved style. */
export function OnlineShell({ theme, children }: { theme: Theme; children?: ReactNode }) {
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.ui.themeColor);
  }, [theme]);

  return <AppShell style={roomVariables(theme)}>{children}</AppShell>;
}
