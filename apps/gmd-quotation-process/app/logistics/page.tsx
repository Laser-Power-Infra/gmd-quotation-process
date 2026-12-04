import type { Metadata } from "next";
import { LogisticsPage } from "@gmd/logistics/ui";
import * as actions from "./actions";

export const metadata: Metadata = { title: "Logistics | GMD Quotation Process" };

export default function Page() {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <LogisticsPage actions={{ ...actions }} />
    </main>
  );
}
