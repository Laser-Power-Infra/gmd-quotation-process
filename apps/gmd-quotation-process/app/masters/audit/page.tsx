"use client";

import { AuditPage } from "@gmd/masters-core/ui/audit";
import * as actions from "./actions";

export default function Page() {
  return <AuditPage actions={{ ...actions }} />;
}
