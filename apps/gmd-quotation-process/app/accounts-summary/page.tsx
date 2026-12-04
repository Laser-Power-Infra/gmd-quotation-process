"use client";

import { AccountsSummaryPage } from "@gmd/accounts-summary/ui";
import * as actions from "./actions";

export default function Page() {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col bg-background overflow-hidden">
      <AccountsSummaryPage actions={{ ...actions }} header={<h1 className="text-lg font-semibold tracking-tight">Daily Accounts Summary</h1>} />
    </main>
  );
}
