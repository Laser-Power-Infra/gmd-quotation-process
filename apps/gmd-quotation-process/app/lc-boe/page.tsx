"use client";

import { LcBoePage } from "@gmd/lc-boe/ui";
import * as actions from "./actions";

export default function Page() {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col bg-background overflow-hidden">
      <LcBoePage actions={{ ...actions }} header={<h1 className="text-lg font-semibold tracking-tight">LC and BOE</h1>} />
    </main>
  );
}
