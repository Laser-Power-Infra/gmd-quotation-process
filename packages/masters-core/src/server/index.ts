import "server-only";
import { prisma } from "@gmd/db-quotation";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import { listAuditFacet, listAuditPage } from "./query";

export { logMasterChange, diffMaster } from "../audit";
export type { AuditDb, AuditEntry, MasterChange } from "../audit";

export const loadAuditPage = (query: TableQuery) => listAuditPage(prisma, query);
export const loadAuditFacet = (field: string, query: TableQuery) => listAuditFacet(prisma, field, query);
