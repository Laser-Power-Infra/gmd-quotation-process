"use client";

import { DrawingFollowupsPage } from "@gmd/drawing-followups/ui";
import * as actions from "./actions";

export default function Page() {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col bg-background overflow-hidden">
      <DrawingFollowupsPage actions={{ ...actions }} header={<h1 className="text-lg font-semibold tracking-tight">Drawing Follow-ups</h1>} />
    </main>
  );
}
