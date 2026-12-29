"use client";

import { useEffect, useRef, useState } from "react";
import { ShareIcon } from "@/components/icons";

const COPIED_MS = 2000;

/** Copies also over plain HTTP (a phone on the local network), where there is no clipboard API. */
async function copy(text: string): Promise<boolean> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Refused: the old way may still work.
    }
  }
  const focused = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;opacity:0";
  document.body.append(field);
  field.select();
  field.setSelectionRange(0, text.length);
  const copied = document.execCommand("copy");
  field.remove();
  focused?.focus();
  return copied;
}

/** Sends the link that opens the entry screen with the code filled in, or copies it. */
export function ShareButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  /** The link, to be copied by hand when the phone does neither. */
  const [shownLink, setShownLink] = useState<string | null>(null);
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const share = async () => {
    const link = `${window.location.origin}/online?codigo=${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Perudo", url: link });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return; // closed without sharing
      }
    }
    if (!(await copy(link))) {
      setShownLink(link);
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), COPIED_MS);
  };

  return (
    <>
      <button type="button" className="share-button" onClick={share}>
        <ShareIcon />
        <span aria-live="polite">{copied ? "Link copiado" : "Compartilhar"}</span>
      </button>
      {shownLink && <p className="share-link">{shownLink}</p>}
    </>
  );
}
