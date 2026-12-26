// The game played on this device alone: its pages share one game. Anything
// outside this group has nothing to do with it.

import { LocalGameProvider } from "@/components/LocalGame";
import { RESUME_SCRIPT } from "@/lib/savedGame";

export default function LocalLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      {/* Before the screens, so it runs before they are painted. */}
      <script dangerouslySetInnerHTML={{ __html: RESUME_SCRIPT }} />
      <LocalGameProvider>{children}</LocalGameProvider>
    </>
  );
}
