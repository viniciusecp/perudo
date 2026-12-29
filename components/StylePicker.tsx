"use client";

import { useLayoutEffect, useRef } from "react";
import { STYLE_PICTURES } from "@/lib/stylePictures.generated";
import { THEMES, THEME_ORDER, type ThemeId } from "@/lib/themes";
import { CheckIcon } from "./icons";

interface StylePickerProps {
  selected: ThemeId;
  /** Changing the style in the middle of a game, instead of starting one. */
  playing: boolean;
  onSelect: (id: ThemeId) => void;
  onPlay: () => void;
}

const THUMBNAIL_SIZE = 112;

export function StylePicker({ selected, playing, onSelect, onPlay }: StylePickerProps) {
  // Next.js keeps a page it left, hidden, and the browser gives it back scrolled as it was.
  const column = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    column.current!.scrollTop = 0;
  }, []);

  return (
    <div className="frame">
      <div ref={column} className="column picker">
        <h1 className="title">Escolha o estilo</h1>
        <p className="lead">É assim que a mesa, o copo e os dados vão aparecer.</p>
        <div className="styles" role="group" aria-label="Estilos do jogo">
          {THEME_ORDER.map((id) => {
            const theme = THEMES[id];
            return (
              <button
                key={id}
                type="button"
                className="style-card"
                aria-pressed={selected === id}
                onClick={() => onSelect(id)}
              >
                <span className="preview" style={{ background: theme.previewBackground }}>
                  {/* Drawn with the game's 3D scene by scripts/generate-thumbnails.mjs, already at 3x. */}
                  {/* eslint-disable-next-line @next/next/no-img-element -- small, ready-made pictures */}
                  <img
                    src={STYLE_PICTURES[id]}
                    fetchPriority="high"
                    decoding="async"
                    alt=""
                    width={THUMBNAIL_SIZE}
                    height={THUMBNAIL_SIZE}
                  />
                </span>
                <span className="style-text">
                  <span className="style-name">
                    {theme.name}
                    <span className="check">
                      <CheckIcon />
                    </span>
                  </span>
                  <span className="style-description">{theme.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" className="button primary" onClick={onPlay}>
          {playing ? "Continuar" : "Jogar"} com {THEMES[selected].name}
        </button>
      </div>
    </div>
  );
}
