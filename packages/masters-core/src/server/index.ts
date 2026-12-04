import "server-only";
import { prisma } from "@gmd/db-quotation";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { listAuditFacet, listAuditPage } from "./query";

import { logMasterChange, type MasterChange } from "../audit";

export { logMasterChange, diffMaster } from "../audit";
export type { AuditDb, AuditEntry, MasterChange } from "../audit";

/** Never fails the save it follows: the master is in another database, so this cannot share its transaction. */
export const auditMaster = (change: MasterChange) =>
  logMasterChange(prisma, change).catch((err) => { console.error("[master audit]", err); return []; });

export const loadAuditPage = (query: TableQuery) => listAuditPage(prisma, query);
export const loadAuditFacet = (field: string, query: TableQuery) => listAuditFacet(prisma, field, query);
