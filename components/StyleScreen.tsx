"use client";

import { AppShell } from "./AppShell";
import { useLocalGame } from "./LocalGame";
import { StylePicker } from "./StylePicker";
import { pickerVariables } from "./themeVariables";

/** The style screen of the local game, to start one or to change its style. */
export function StyleScreen({ onPlay }: { onPlay: () => void }) {
  const { theme, setThemeId, playing } = useLocalGame();
  return (
    <AppShell style={pickerVariables(theme.picker)}>
      <StylePicker selected={theme.id} playing={playing} onSelect={setThemeId} onPlay={onPlay} />
    </AppShell>
  );
}
