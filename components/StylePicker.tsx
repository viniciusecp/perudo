"use client";

import { useEffect, useRef } from "react";
import { THEMES, THEME_ORDER, type ThemeId } from "@/lib/themes";
import { renderThumbnails } from "@/lib/three/thumbnails";
import { CheckIcon } from "./icons";

interface StylePickerProps {
  selected: ThemeId;
  onSelect: (id: ThemeId) => void;
  onPlay: () => void;
}

const THUMBNAIL_SIZE = 112;

export function StylePicker({ selected, onSelect, onPlay }: StylePickerProps) {
  const images = useRef<Partial<Record<ThemeId, HTMLImageElement | null>>>({});

  // Draw the three table thumbnails once, with the game's own 3D scene.
  useEffect(() => {
    const scale = Math.min(window.devicePixelRatio || 1, 3);
    try {
      const pictures = renderThumbnails(THEME_ORDER.map((id) => THEMES[id]), Math.round(THUMBNAIL_SIZE * scale));
      for (const id of THEME_ORDER) {
        const image = images.current[id];
        if (image && pictures[id]) image.src = pictures[id];
      }
    } catch {
      // Without WebGL the cards keep their plain color.
    }
  }, []);

  return (
    <div className="frame">
      <div className="column picker">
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
                  {/* eslint-disable-next-line @next/next/no-img-element -- drawn on the device */}
                  <img
                    ref={(image) => {
                      images.current[id] = image;
                    }}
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
          Jogar com {THEMES[selected].name}
        </button>
      </div>
    </div>
  );
}
