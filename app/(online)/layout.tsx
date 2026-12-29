import type { ReactNode } from "react";
import { RESUME_SCRIPT } from "@/lib/savedGame";

export default function OnlineLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Keeps the default style from flashing before the saved one. */}
      <script dangerouslySetInnerHTML={{ __html: RESUME_SCRIPT }} />
      {children}
    </>
  );
}
