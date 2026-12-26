import type { CSSProperties, ReactNode } from "react";

/** A screen in one style: its variables (see themeVariables.ts) and its background. */
export function AppShell({ style, children }: { style: CSSProperties; children: ReactNode }) {
  return (
    <div className="app" style={style}>
      <div className="backdrop" aria-hidden="true" />
      {children}
    </div>
  );
}
