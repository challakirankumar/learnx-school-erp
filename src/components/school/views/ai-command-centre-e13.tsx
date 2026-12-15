"use client";
import { NLOC } from "@/lib/school/locale";
// LearnX AI Command Centre · Edition 14 (the Master Build kit) — the full-height page.
// The kit's React wrapper (src/learnx-cc/src/CommandCentre.jsx) mounts the unchanged screen with
// the live learnxStore (src/learnx-cc/learnx-store.js) over the app's real tables, the signed-in
// user's id from the app's own session (Stage 2 + 3 + 4), the AI agent route (Stage 8 — the key
// stays on the server) and the cross-link into the Examinations workspace (Stage 2's onOpen:
// "enter marks for 8-B mathematics" → Open score sheet opens the page on that sheet).
import React from "react";
import KitCommandCentre from "@/learnx-cc/src/CommandCentre.jsx";
// the kit ships plain untyped JSX (A1: no file changes); one cast keeps tsc's baseline honest
const CommandCentre = KitCommandCentre as any;
import { learnxStore, learnxMe } from "@/learnx-cc/learnx-store.js";
import { useApp } from "@/lib/school/store";

export function CommandCentreE13View() {
  const user = useApp(s => s.user);
  const navigate = useApp(s => s.navigate);
  const [me, setMe] = React.useState<any>(null);

  // /api/v1/cc13/me gives the signed-in user in the kit's role shape; the wrapper only needs the id
  React.useEffect(() => { let live = true; learnxMe().then(u => { if (live && u) setMe(u); }).catch(() => {}); return () => { live = false; }; }, []);

  const userId = me?.id ?? (user ? String(user.id) : undefined);
  // the school's own language for voice (Stage 5): Silver Oak en-IN, Bright Heritage en-NG
  // (the app's User type carries no school; the ngb Principal's own id is enough for the demo pair)
  const voiceLang = me?.role === "head" && me?.name?.includes("Adebayo") ? "en-NG" : NLOC();
  return (
    <div className="h-[calc(100vh-128px)] min-h-[560px]">
      {userId ? (
        <CommandCentre
          store={learnxStore}
          userId={userId}
          voiceLang={voiceLang}
          agentUrl="/api/v1/cc13/agent"
          onOpen={o => o?.module ? navigate(o.module, o.view, o.params, o.label) : navigate("academics", "exams", {
            ...(o?.classId != null ? { class: o.classId } : {}),
            ...(o?.sheetId != null ? { sheet: o.sheetId } : {}),
            ...(o?.tab != null ? { tab: o.tab } : {}),
          }, "Examinations · Marks entry & report cards")}
          style={{}} />
      ) : null}
    </div>
  );
}
