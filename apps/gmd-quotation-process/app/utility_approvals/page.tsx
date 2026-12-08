"use client";

import { UtilityApprovalsPage } from "@gmd/utility-approvals/ui";
import * as actions from "./actions";

export default function Page() {
  return (
    <main className="flex-1 min-h-0 min-w-0 flex flex-col bg-background overflow-hidden">
      <UtilityApprovalsPage actions={{ ...actions }} header={<h1 className="text-lg font-semibold tracking-tight">Utility Approvals</h1>} />
    </main>
  );
}
