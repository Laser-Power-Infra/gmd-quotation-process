import "server-only";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import type { TabKey } from "../columns";
import { listDispatched, listDispatchedFacet } from "./dispatched";
import { listToDispatch, listToDispatchFacet } from "./toDispatch";

// Reads only. ContractReview is written by the hourly contracts job, Supply History by the SALE BILL sync.
export const loadLogisticsPage = (tab: TabKey, query: TableQuery) => (tab === "dispatched" ? listDispatched(query) : listToDispatch(query));
export const loadLogisticsFacet = (tab: TabKey, field: string, query: TableQuery) =>
  tab === "dispatched" ? listDispatchedFacet(field, query) : listToDispatchFacet(field, query);
