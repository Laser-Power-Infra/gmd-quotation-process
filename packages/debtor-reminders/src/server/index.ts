import "server-only";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";
import type { ReminderPageData } from "../types";
import { listFacet, listPage } from "./query";

export { runDebtorReminders, type RunSummary } from "./run";

export const loadPage = (tab: TabKey, query: TableQuery): Promise<ReminderPageData> => listPage(tab, query);
export const loadFacet = (tab: TabKey, field: string, query: TableQuery): Promise<string[]> => listFacet(tab, field, query);
