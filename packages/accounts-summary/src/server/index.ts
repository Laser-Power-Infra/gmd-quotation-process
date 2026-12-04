import "server-only";
import type { TableQuery } from "@gmd/ui/components/data-table/types";
import type { PartyPageData, SummaryTiles } from "../types";
import { listPage, loadTiles as tiles, todayOf } from "./query";

export const loadTiles = (): Promise<SummaryTiles> => tiles(new Date());
export const loadPage = (query: TableQuery): Promise<PartyPageData> => listPage(query, todayOf(new Date()));
