import {
  createSlice,
  createAsyncThunk,
  createEntityAdapter,
  createSelector,
} from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { RootState } from "./store";
import type { EnquiryData, EnquiryItemData } from "./types";
import { updateEnquiryFieldAction, createNewEnquiryAction, addItemsAction, updateEnquiryItemAction, deleteEnquiryItemAction, deleteEnquiryAction, addAttachmentsAction, syncEnquiryEmailAddressesAction, sendDocketEmailAction } from "@/app/actions/enquiry";
import { updateItemFieldAction, importExcelDataAction, applyAutoFillAction, updateVaPercentAction, fetchErpItemCodesAction, updateProductCostFromBomAction, update2to1CostAction, updateAllBomCostsAction, selectBomIdAction, syncDirectM2MAvailableStockAction } from "@/app/actions/item";
import { fetchActuatorAction, saveActuatorFieldsAction } from "@/app/actions/actuator";
import type { ActuatorPatch } from "@/lib/actuatorItem";
import { bulkUpdateValidationAction, bulkUpdateApmAction, clearQuotedRatesAction, fetchContractReviewRatesAction, populatePdCostValidationAction } from "@/app/actions/misc";
import {
  fetchEnquiryFacet,
  fetchEnquiryItems,
  fetchEnquiryPage,
  fetchFilteredEnquiryIds,
} from "@/app/actions/enquiryQuery";
import type {
  EnquiryFacetResult,
  EnquiryPageResult,
  EnquiryQuery,
  EnquirySort,
  EnquiryStage,
  EnquirySummary,
  FilteredIds,
} from "./enquiryQuery";
import { enquiryQueryKey } from "./enquiryQuery";

export const populatePdCostValidation = createAsyncThunk(
  "enquiries/populatePdCostValidation",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await populatePdCostValidationAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to populate PD Cost Validation");
    }
    return result.data!;
  }
);

export const createEnquiry = createAsyncThunk(
  "enquiries/createEnquiry",
  async (
    payload: Parameters<typeof createNewEnquiryAction>[0],
    { rejectWithValue }
  ) => {
    const result = await createNewEnquiryAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to create enquiry");
    }
    return result.data!;
  }
);

export const updateEnquiryField = createAsyncThunk(
  "enquiries/updateEnquiryField",
  async (
    payload: { enquiryId: string; field: string; value: any },
    { rejectWithValue }
  ) => {
    const result = await updateEnquiryFieldAction(
      payload.enquiryId,
      payload.field,
      payload.value
    );
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update enquiry field");
    }
    return result.data!;
  }
);

export const updateItemField = createAsyncThunk(
  "enquiries/updateItemField",
  async (
    payload: { itemId: string; field: string; value: any },
    { rejectWithValue }
  ) => {
    const result = await updateItemFieldAction(payload.itemId, payload.field, payload.value);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update item field");
    }
    return result.data!;
  }
);

export const fetchItemCodes = createAsyncThunk(
  "enquiries/fetchItemCodes",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await fetchErpItemCodesAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to fetch item codes");
    }
    return result.data!;
  }
);

export const fetchActuator = createAsyncThunk("enquiries/fetchActuator", async (itemIds: string[], { rejectWithValue }) => {
  const result = await fetchActuatorAction(itemIds);
  if (!result.success) return rejectWithValue("Failed to fetch actuator");
  return result.data;
});

export const saveActuatorFields = createAsyncThunk("enquiries/saveActuatorFields", async (a: { itemId: string; patch: ActuatorPatch }, { rejectWithValue }) => {
  const result = await saveActuatorFieldsAction(a.itemId, a.patch);
  if (!result.success) return rejectWithValue(result.error);
  return result.data;
});

export const updateProductCost = createAsyncThunk(
  "enquiries/updateProductCost",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await updateProductCostFromBomAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update product cost");
    }
    return result.data!;
  }
);

export const update2to1Cost = createAsyncThunk(
  "enquiries/update2to1Cost",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await update2to1CostAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update 2:1 cost");
    }
    return result.data!;
  }
);

export const updateAllBomCosts = createAsyncThunk(
  "enquiries/updateAllBomCosts",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await updateAllBomCostsAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update BOM costs");
    }
    return result.data!;
  }
);

export const fetchContractReviewRates = createAsyncThunk(
  "enquiries/fetchContractReviewRates",
  async (
    itemIds: string[],
    { rejectWithValue }
  ) => {
    const result = await fetchContractReviewRatesAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to fetch contract review rates");
    }
    return result.data!;
  }
);

export const addItems = createAsyncThunk(
  "enquiries/addItems",
  async (
    payload: Parameters<typeof addItemsAction>[0],
    { rejectWithValue }
  ) => {
    const result = await addItemsAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to add items");
    }
    return result.data!;
  }
);

export const updateEnquiryItem = createAsyncThunk(
  "enquiries/updateEnquiryItem",
  async (
    payload: Parameters<typeof updateEnquiryItemAction>[0],
    { rejectWithValue }
  ) => {
    const result = await updateEnquiryItemAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update enquiry item");
    }
    return result.data!;
  }
);

export const deleteEnquiryItem = createAsyncThunk(
  "enquiries/deleteEnquiryItem",
  async (
    itemId: string,
    { rejectWithValue }
  ) => {
    const result = await deleteEnquiryItemAction(itemId);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to delete item");
    }
    return result.data!;
  }
);

export const deleteEnquiry = createAsyncThunk(
  "enquiries/deleteEnquiry",
  async (
    enquiryId: string,
    { rejectWithValue }
  ) => {
    const result = await deleteEnquiryAction(enquiryId);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to delete docket");
    }
    return result.data!;
  }
);

export const addAttachments = createAsyncThunk(
  "enquiries/addAttachments",
  async (
    payload: Parameters<typeof addAttachmentsAction>[0],
    { rejectWithValue }
  ) => {
    const result = await addAttachmentsAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to add attachments");
    }
    return result.data!;
  }
);

export const sendDocketEmail = createAsyncThunk(
  "enquiries/sendDocketEmail",
  async (
    {
      enquiryId,
      allowNoThread = false,
      revised = false,
      reverseAuction = false,
      threadId,
    }: { enquiryId: string; allowNoThread?: boolean; revised?: boolean; reverseAuction?: boolean; threadId?: string },
    { rejectWithValue }
  ) => {
    const result = await sendDocketEmailAction(enquiryId, allowNoThread, revised, reverseAuction, threadId);
    if (!result.success) {
      return rejectWithValue({
        error: result.error || "Failed to send docket email",
        // "NO_THREAD" lets the cell offer to send as a new mail instead.
        code: "code" in result ? result.code : undefined,
      });
    }
    return result.data!;
  }
);

export const importExcelData = createAsyncThunk(
  "enquiries/importExcelData",
  async (
    payload: Parameters<typeof importExcelDataAction>[0],
    { rejectWithValue }
  ) => {
    const result = await importExcelDataAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to import excel data");
    }
    return result.data!;
  }
);

export const autoFillBlanks = createAsyncThunk(
  "enquiries/autoFillBlanks",
  async (
    payload: Parameters<typeof applyAutoFillAction>[0],
    { rejectWithValue }
  ) => {
    const result = await applyAutoFillAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to auto-fill blanks");
    }
    return result.data!;
  }
);

export const updateVaPercent = createAsyncThunk(
  "enquiries/updateVaPercent",
  async (
    payload: Parameters<typeof updateVaPercentAction>[0],
    { rejectWithValue }
  ) => {
    const result = await updateVaPercentAction(payload);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update VA%");
    }
    return { ...result.data, updated: result.updated };
  }
);

export const bulkUpdateValidation = createAsyncThunk(
  "enquiries/bulkUpdateValidation",
  async (
    payload: { itemIds: string[]; validation: string | null },
    { rejectWithValue }
  ) => {
    const result = await bulkUpdateValidationAction(payload.itemIds, payload.validation);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update validation");
    }
    return result.data!;
  }
);

export const bulkUpdateApm = createAsyncThunk(
  "enquiries/bulkUpdateApm",
  async (
    payload: { enquiryIds: string[]; apm: string | null },
    { rejectWithValue }
  ) => {
    const result = await bulkUpdateApmAction(payload.enquiryIds, payload.apm);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to update APM");
    }
    return result.data!;
  }
);

export const clearQuotedRates = createAsyncThunk(
  "enquiries/clearQuotedRates",
  async (itemIds: string[], { rejectWithValue }) => {
    const result = await clearQuotedRatesAction(itemIds);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to clear quoted rates");
    }
    return result.data!;
  }
);

export const selectBomId = createAsyncThunk(
  "enquiries/selectBomId",
  async (payload: { itemId: string; bomId: string | null }, { rejectWithValue }) => {
    const result = await selectBomIdAction(payload.itemId, payload.bomId);
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to select BOM");
    }
    return result.data!;
  }
);

export const syncAvailableStock = createAsyncThunk(
  "enquiries/syncAvailableStock",
  async (itemIds: string[] | undefined, { rejectWithValue }) => {
    const result = await syncDirectM2MAvailableStockAction(itemIds);
    if (!result.success) {
      return rejectWithValue((result as any).error || "Failed to sync available stock");
    }
    return result as { success: true; count: number; items: EnquiryItemData[] };
  }
);

export const syncEnquiryEmailAddresses = createAsyncThunk(
  "enquiries/syncEnquiryEmailAddresses",
  async (_: void, { rejectWithValue }) => {
    const result = await syncEnquiryEmailAddressesAction();
    if (!result.success) {
      return rejectWithValue(result.error || "Failed to sync email addresses");
    }
    return result.data;
  }
);

// No sortComparer: `selectAll` must follow the order the server returned, which
// is the user's chosen sort (createdAt DESC is the default from SQL).
const enquiriesAdapter = createEntityAdapter<EnquiryData>();

const itemsAdapter = createEntityAdapter<EnquiryItemData>({
  sortComparer: (a, b) => a.position - b.position,
});

interface FacetEntry {
  options: string[];
  status: "loading" | "ready" | "error";
  /** Filter combination the options were computed for. */
  filterKey: string;
}

interface EnquiryPageState {
  total: number;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  /** requestId of the newest page request; older responses are dropped. */
  requestId: string | null;
  /** Query key of the page currently in the adapters. */
  loadedKey: string | null;
  summary: EnquirySummary | null;
  facets: Record<string, FacetEntry>;
  sort: EnquirySort;
  projectReference: string;
  pendingOnly: boolean;
  contactMissingOnly: boolean;
  closedBomOnly: boolean;
  incompleteOnly: boolean;
  costWarningOnly: boolean;
  stage: EnquiryStage;
  /** Set by any enquiry/item mutation so the page refetches instead of guessing. */
  stale: boolean;
  /** Background revalidation (e.g. after a cell edit) - rows stay visible. */
  refreshing: boolean;
}

interface EnquiriesState {
  enquiries: ReturnType<typeof enquiriesAdapter.getInitialState>;
  items: ReturnType<typeof itemsAdapter.getInitialState>;
  page: EnquiryPageState;
  loading: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
  updateStatus: "idle" | "loading" | "succeeded" | "failed";
  updateError: string | null;
  fetchStatus: "idle" | "loading" | "succeeded" | "failed";
  fetchError: string | null;
  updateCostStatus: "idle" | "loading" | "succeeded" | "failed";
  updateCostError: string | null;
  createStatus: "idle" | "loading" | "succeeded" | "failed";
  createError: string | null;
  addItemsStatus: "idle" | "loading" | "succeeded" | "failed";
  addItemsError: string | null;
  deleteStatus: "idle" | "loading" | "succeeded" | "failed";
  deleteError: string | null;
  importStatus: "idle" | "loading" | "succeeded" | "failed";
  importError: string | null;
  autoFillStatus: "idle" | "loading" | "succeeded" | "failed";
  autoFillError: string | null;
  contractReviewStatus: "idle" | "loading" | "succeeded" | "failed";
  contractReviewError: string | null;
}

const initialState: EnquiriesState = {
  enquiries: enquiriesAdapter.getInitialState(),
  items: itemsAdapter.getInitialState(),
  page: {
    total: 0,
    status: "idle",
    error: null,
    requestId: null,
    loadedKey: null,
    summary: null,
    facets: {},
    sort: null,
    projectReference: "",
    pendingOnly: false,
    contactMissingOnly: false,
    closedBomOnly: false,
    incompleteOnly: false,
    costWarningOnly: false,
    stage: "",
    stale: false,
    refreshing: false,
  },
  loading: "idle",
  error: null,
  updateStatus: "idle",
  updateError: null,
  fetchStatus: "idle",
  fetchError: null,
  updateCostStatus: "idle",
  updateCostError: null,
  createStatus: "idle",
  createError: null,
  addItemsStatus: "idle",
  addItemsError: null,
  deleteStatus: "idle",
  deleteError: null,
  importStatus: "idle",
  importError: null,
  autoFillStatus: "idle",
  autoFillError: null,
  contractReviewStatus: "idle",
  contractReviewError: null,
};

function applyEnquiryPage(
  state: EnquiriesState,
  result: EnquiryPageResult,
  key: string,
) {
  // A refreshed page carries only the first item; keep the list already loaded (fresh first item swapped in).
  const incoming = result.enquiries.map((enquiry) => {
    const old = state.enquiries.entities[enquiry.id];
    // Page already carries every item (itemCount <= items): take it as-is so deleted children vanish.
    if (!old || enquiry.itemsLoaded || (enquiry.itemCount ?? 0) <= enquiry.items.length || old.items.length <= enquiry.items.length) return enquiry;
    // Shown as-is to avoid flicker, but marked stale: a mutation may have changed other
    // items too (CF child, positions), so expanded dockets reload them.
    const fresh = new Map(enquiry.items.map((i) => [i.id, i]));
    return { ...enquiry, itemsLoaded: false, items: old.items.map((i) => fresh.get(i.id) ?? i) };
  });
  enquiriesAdapter.setAll(state.enquiries, incoming);
  itemsAdapter.setAll(
    state.items,
    incoming.flatMap((enquiry) => enquiry.items),
  );
  state.page.total = result.total;
  if (result.summary) state.page.summary = result.summary;
  state.page.status = "ready";
  state.page.error = null;
  state.page.loadedKey = key;
  state.page.stale = false;
  state.page.refreshing = false;
  state.page.requestId = null;
}

/** One page of the dashboard, filtered and sorted in Postgres. */
export const loadEnquiryPage = createAsyncThunk<
  EnquiryPageResult,
  { query: EnquiryQuery; includeSummary?: boolean; background?: boolean }
>("enquiries/loadPage", async ({ query, includeSummary }) =>
  fetchEnquiryPage(query, includeSummary ?? true),
);

/** Full item lists for dockets whose page row carries only the first item. */
export const loadEnquiryItems = createAsyncThunk<EnquiryItemData[], { enquiryIds: string[] }>(
  "enquiries/loadItems",
  async ({ enquiryIds }) => fetchEnquiryItems(enquiryIds),
);

/** Cascading dropdown options - one distinct query per column, on open. */
export const loadEnquiryFacet = createAsyncThunk<
  EnquiryFacetResult,
  { query: EnquiryQuery; field: string; filterKey: string }
>("enquiries/loadFacet", async ({ query, field }) => fetchEnquiryFacet(query, field));

/** Ids for select-all / bulk actions across every page. */
export const loadFilteredEnquiryIds = createAsyncThunk<
  FilteredIds,
  { query: EnquiryQuery }
>("enquiries/loadFilteredIds", async ({ query }) => fetchFilteredEnquiryIds(query));

const READ_ONLY_THUNKS = new Set([
  "enquiries/loadPage",
  "enquiries/loadItems",
  "enquiries/loadFacet",
  "enquiries/loadFilteredIds",
]);

const enquiriesSlice = createSlice({
  name: "enquiries",
  initialState,
  reducers: {
    hydrateFromServer(state, action) {
      const { enquiries, items } = action.payload as {
        enquiries: EnquiryData[];
        items: EnquiryItemData[];
      };
      enquiriesAdapter.setAll(state.enquiries, enquiries);
      itemsAdapter.setAll(state.items, items);
      state.loading = "succeeded";
    },
    /** Seed the adapters + totals from the page the server component already fetched. */
    hydrateEnquiryPage(state, action: PayloadAction<EnquiryPageResult & { key: string }>) {
      applyEnquiryPage(state, action.payload, action.payload.key);
    },
    markEnquiryPageStale(state) {
      state.page.stale = true;
    },
    clearEnquiryPageStale(state) {
      state.page.stale = false;
    },
    setEnquirySort(state, action: PayloadAction<EnquirySort>) {
      state.page.sort = action.payload;
    },
    setEnquiryProjectReference(state, action: PayloadAction<string>) {
      state.page.projectReference = action.payload;
    },
    setEnquiryPendingOnly(state, action: PayloadAction<boolean>) {
      state.page.pendingOnly = action.payload;
    },
    setEnquiryContactMissingOnly(state, action: PayloadAction<boolean>) {
      state.page.contactMissingOnly = action.payload;
    },
    setEnquiryClosedBomOnly(state, action: PayloadAction<boolean>) {
      state.page.closedBomOnly = action.payload;
    },
    setEnquiryIncompleteOnly(state, action: PayloadAction<boolean>) {
      state.page.incompleteOnly = action.payload;
    },
    setEnquiryCostWarningOnly(state, action: PayloadAction<boolean>) {
      state.page.costWarningOnly = action.payload;
    },
    setEnquiryStage(state, action: PayloadAction<EnquiryStage>) {
      state.page.stage = action.payload;
    },
    setLoading(state, action) {
      state.loading = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadEnquiryPage.pending, (state, action) => {
        if (action.meta.arg.background) state.page.refreshing = true;
        else state.page.status = "loading";
        state.page.error = null;
        state.page.requestId = action.meta.requestId;
      })
      .addCase(loadEnquiryPage.fulfilled, (state, action) => {
        // Late responses from a superseded filter combination are dropped.
        if (action.meta.requestId !== state.page.requestId) return;
        applyEnquiryPage(
          state,
          action.payload,
          enquiryQueryKey(action.meta.arg.query),
        );
      })
      .addCase(loadEnquiryPage.rejected, (state, action) => {
        if (action.meta.requestId !== state.page.requestId) return;
        state.page.requestId = null;
        if (action.meta.arg.background) {
          // Keep the rows and totals that are already on screen.
          state.page.refreshing = false;
          return;
        }
        state.page.status = "error";
        state.page.error = action.error.message ?? "Failed to load enquiries";
      })
      .addCase(loadEnquiryItems.fulfilled, (state, action) => {
        const byDocket = new Map<string, EnquiryItemData[]>();
        for (const item of action.payload) {
          byDocket.set(item.enquiryId, [...(byDocket.get(item.enquiryId) ?? []), item]);
        }
        for (const id of action.meta.arg.enquiryIds) {
          const enquiry = state.enquiries.entities[id];
          if (!enquiry) continue; // page changed while loading
          const items = byDocket.get(id) ?? [];
          enquiry.items = items;
          enquiry.itemsLoaded = true;
          itemsAdapter.upsertMany(state.items, items);
        }
      })
      .addCase(loadEnquiryFacet.pending, (state, action) => {
        state.page.facets[action.meta.arg.field] = {
          options: state.page.facets[action.meta.arg.field]?.options ?? [],
          status: "loading",
          filterKey: action.meta.arg.filterKey,
        };
      })
      .addCase(loadEnquiryFacet.fulfilled, (state, action) => {
        state.page.facets[action.payload.field] = {
          options: action.payload.options,
          status: "ready",
          filterKey: action.meta.arg.filterKey,
        };
      })
      .addCase(loadEnquiryFacet.rejected, (state, action) => {
        state.page.facets[action.meta.arg.field] = {
          options: state.page.facets[action.meta.arg.field]?.options ?? [],
          status: "error",
          filterKey: action.meta.arg.filterKey,
        };
      })
      .addCase(createEnquiry.pending, (state) => {
        state.createStatus = "loading";
        state.createError = null;
      })
      .addCase(createEnquiry.fulfilled, (state, action) => {
        const payload = action.payload as any;
        enquiriesAdapter.addOne(state.enquiries, payload);
        itemsAdapter.addMany(state.items, payload.items);
        state.createStatus = "succeeded";
      })
      .addCase(createEnquiry.rejected, (state, action) => {
        state.createStatus = "failed";
        state.createError = (action.payload as string) || "Create failed";
      })
      .addCase(updateEnquiryField.fulfilled, (state, action) => {
        const { enquiry, items } = action.payload;
        enquiriesAdapter.upsertOne(state.enquiries, enquiry);
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const storedEnquiry = state.enquiries.entities[enquiry.id];
          if (storedEnquiry) {
            storedEnquiry.items = items;
          }
        }
      })
      .addCase(updateEnquiryField.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Update failed";
      })
      .addCase(sendDocketEmail.fulfilled, (state, action) => {
        const enquiry = action.payload as EnquiryData;
        enquiriesAdapter.upsertOne(state.enquiries, enquiry);
        if (enquiry.items && enquiry.items.length > 0) {
          itemsAdapter.upsertMany(state.items, enquiry.items);
        }
      })
      .addCase(syncEnquiryEmailAddresses.fulfilled, (state, action) => {
        const updates = action.payload.enquiries;
        if (updates && updates.length > 0) {
          for (const u of updates) {
            const existing = state.enquiries.entities[u.id];
            if (existing) {
              existing.senderEmail = u.senderEmail;
              existing.emailAddress = u.emailAddress;
            }
          }
        }
      })
      .addCase(updateItemField.fulfilled, (state, action) => {
        const updatedItem = action.payload;
        itemsAdapter.upsertOne(state.items, updatedItem);
        const parentEnquiry = state.enquiries.entities[updatedItem.enquiryId];
        if (parentEnquiry) {
          const idx = parentEnquiry.items.findIndex((i) => i.id === updatedItem.id);
          if (idx !== -1) {
            parentEnquiry.items[idx] = updatedItem;
          }
        }
      })
      .addCase(updateItemField.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Update failed";
      })
      .addCase(fetchItemCodes.pending, (state) => {
        state.fetchStatus = "loading";
        state.fetchError = null;
      })
      .addCase(fetchItemCodes.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, any[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.fetchStatus = "succeeded";
      })
      .addCase(fetchItemCodes.rejected, (state, action) => {
        state.fetchStatus = "failed";
        state.fetchError = (action.payload as string) || "Fetch item codes failed";
      })
      .addCase(updateProductCost.pending, (state) => {
        state.updateCostStatus = "loading";
        state.updateCostError = null;
      })
      .addCase(updateProductCost.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateCostStatus = "succeeded";
      })
      .addCase(updateProductCost.rejected, (state, action) => {
        state.updateCostStatus = "failed";
        state.updateCostError = (action.payload as string) || "Update product cost failed";
      })
      .addCase(update2to1Cost.pending, (state) => {
        state.updateCostStatus = "loading";
        state.updateCostError = null;
      })
      .addCase(update2to1Cost.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateCostStatus = "succeeded";
      })
      .addCase(update2to1Cost.rejected, (state, action) => {
        state.updateCostStatus = "failed";
        state.updateCostError = (action.payload as string) || "Update 2:1 cost failed";
      })
      .addCase(updateAllBomCosts.pending, (state) => {
        state.updateCostStatus = "loading";
        state.updateCostError = null;
      })
      .addCase(updateAllBomCosts.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateCostStatus = "succeeded";
      })
      .addCase(updateAllBomCosts.rejected, (state, action) => {
        state.updateCostStatus = "failed";
        state.updateCostError = (action.payload as string) || "Update BOM costs failed";
      })
      .addCase(syncAvailableStock.pending, (state) => {
        state.updateCostStatus = "loading";
        state.updateCostError = null;
      })
      .addCase(syncAvailableStock.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateCostStatus = "succeeded";
      })
      .addCase(syncAvailableStock.rejected, (state, action) => {
        state.updateCostStatus = "failed";
        state.updateCostError = (action.payload as string) || "Sync available stock failed";
      })
      .addCase(addItems.pending, (state) => {
        state.addItemsStatus = "loading";
        state.addItemsError = null;
      })
      .addCase(addItems.fulfilled, (state, action) => {
        const { enquiryId, items } = action.payload;
        itemsAdapter.addMany(state.items, items);
        const storedEnquiry = state.enquiries.entities[enquiryId];
        if (storedEnquiry) {
          storedEnquiry.items = items;
        }
        state.addItemsStatus = "succeeded";
      })
      .addCase(addItems.rejected, (state, action) => {
        state.addItemsStatus = "failed";
        state.addItemsError = (action.payload as string) || "Add items failed";
      })
      .addCase(updateEnquiryItem.pending, (state) => {
        state.updateStatus = "loading";
        state.updateError = null;
      })
      .addCase(updateEnquiryItem.fulfilled, (state, action) => {
        const { item, enquiry } = action.payload;
        itemsAdapter.upsertOne(state.items, item);
        enquiriesAdapter.upsertOne(state.enquiries, enquiry);
        state.updateStatus = "succeeded";
      })
      .addCase(updateEnquiryItem.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Update failed";
      })
      .addCase(deleteEnquiryItem.pending, (state) => {
        state.deleteStatus = "loading";
        state.deleteError = null;
      })
      .addCase(deleteEnquiryItem.fulfilled, (state, action) => {
        const { itemId, enquiryId } = action.payload;
        itemsAdapter.removeOne(state.items, itemId);
        const storedEnquiry = state.enquiries.entities[enquiryId];
        if (storedEnquiry) {
          storedEnquiry.items = storedEnquiry.items.filter((i) => i.id !== itemId);
        }
        state.deleteStatus = "succeeded";
      })
      .addCase(deleteEnquiryItem.rejected, (state, action) => {
        state.deleteStatus = "failed";
        state.deleteError = (action.payload as string) || "Delete failed";
      })
      .addCase(deleteEnquiry.pending, (state) => {
        state.deleteStatus = "loading";
        state.deleteError = null;
      })
      .addCase(deleteEnquiry.fulfilled, (state, action) => {
        const { enquiryId } = action.payload as { enquiryId: string };
        const stored = state.enquiries.entities[enquiryId];
        if (stored?.items?.length) {
          itemsAdapter.removeMany(state.items, stored.items.map((i) => i.id));
        }
        enquiriesAdapter.removeOne(state.enquiries, enquiryId);
        state.deleteStatus = "succeeded";
      })
      .addCase(deleteEnquiry.rejected, (state, action) => {
        state.deleteStatus = "failed";
        state.deleteError = (action.payload as string) || "Delete docket failed";
      })
      .addCase(addAttachments.pending, (state) => {
        state.updateStatus = "loading";
        state.updateError = null;
      })
      .addCase(addAttachments.fulfilled, (state, action) => {
        enquiriesAdapter.upsertOne(state.enquiries, action.payload);
        state.updateStatus = "succeeded";
      })
      .addCase(addAttachments.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Add attachments failed";
      })
      .addCase(importExcelData.pending, (state) => {
        state.importStatus = "loading";
        state.importError = null;
      })
      .addCase(importExcelData.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, any[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.importStatus = "succeeded";
      })
      .addCase(importExcelData.rejected, (state, action) => {
        state.importStatus = "failed";
        state.importError = (action.payload as string) || "Import failed";
      })
      .addCase(autoFillBlanks.pending, (state) => {
        state.autoFillStatus = "loading";
        state.autoFillError = null;
      })
      .addCase(autoFillBlanks.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, any[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.autoFillStatus = "succeeded";
      })
      .addCase(autoFillBlanks.rejected, (state, action) => {
        state.autoFillStatus = "failed";
        state.autoFillError = (action.payload as string) || "Auto-fill failed";
      })
      .addCase(updateVaPercent.pending, (state) => {
        state.autoFillStatus = "loading";
        state.autoFillError = null;
      })
      .addCase(updateVaPercent.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, any[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.autoFillStatus = "succeeded";
      })
      .addCase(updateVaPercent.rejected, (state, action) => {
        state.autoFillStatus = "failed";
        state.autoFillError = (action.payload as string) || "Update VA% failed";
      })
      .addCase(fetchContractReviewRates.pending, (state) => {
        state.contractReviewStatus = "loading";
        state.contractReviewError = null;
      })
      .addCase(fetchContractReviewRates.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.contractReviewStatus = "succeeded";
      })
      .addCase(fetchContractReviewRates.rejected, (state, action) => {
        state.contractReviewStatus = "failed";
        state.contractReviewError = (action.payload as string) || "Fetch contract review rates failed";
      })
      .addCase(populatePdCostValidation.fulfilled, (state, action) => {
        const { items } = action.payload;
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
      })
      .addCase(bulkUpdateValidation.pending, (state) => {
        state.updateStatus = "loading";
        state.updateError = null;
      })
      .addCase(bulkUpdateValidation.fulfilled, (state, action) => {
        const { items } = action.payload as { items: EnquiryItemData[] };
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateStatus = "succeeded";
      })
      .addCase(bulkUpdateValidation.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Bulk validation update failed";
      })
      .addCase(bulkUpdateApm.pending, (state) => {
        state.updateStatus = "loading";
        state.updateError = null;
      })
      .addCase(bulkUpdateApm.fulfilled, (state, action) => {
        const { enquiries } = action.payload as { enquiries: EnquiryData[] };
        if (enquiries && enquiries.length > 0) {
          enquiriesAdapter.upsertMany(state.enquiries, enquiries);
          // items inside enquiries are already the source of truth; also sync itemsAdapter for consistency
          const allItems = enquiries.flatMap((e) => e.items);
          if (allItems.length > 0) {
            itemsAdapter.upsertMany(state.items, allItems);
          }
        }
        state.updateStatus = "succeeded";
      })
      .addCase(bulkUpdateApm.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Bulk APM update failed";
      })
      .addCase(clearQuotedRates.pending, (state) => {
        state.updateStatus = "loading";
        state.updateError = null;
      })
      .addCase(clearQuotedRates.fulfilled, (state, action) => {
        const { items } = action.payload as { items: EnquiryItemData[]; cleared: number };
        if (items && items.length > 0) {
          itemsAdapter.upsertMany(state.items, items);
          const updatedByEnquiry = new Map<string, EnquiryItemData[]>();
          for (const item of items) {
            const existing = updatedByEnquiry.get(item.enquiryId) || [];
            existing.push(item);
            updatedByEnquiry.set(item.enquiryId, existing);
          }
          for (const [enqId, updatedItems] of updatedByEnquiry) {
            const storedEnquiry = state.enquiries.entities[enqId];
            if (storedEnquiry) {
              for (const updatedItem of updatedItems) {
                const idx = storedEnquiry.items.findIndex((i) => i.id === updatedItem.id);
                if (idx !== -1) {
                  storedEnquiry.items[idx] = updatedItem;
                }
              }
            }
          }
        }
        state.updateStatus = "succeeded";
      })
      .addCase(clearQuotedRates.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Clear quoted rates failed";
      })
      .addCase(selectBomId.fulfilled, (state, action) => {
        const updatedItem = action.payload as EnquiryItemData;
        itemsAdapter.upsertOne(state.items, updatedItem);
        const parent = state.enquiries.entities[updatedItem.enquiryId];
        if (parent) {
          const idx = parent.items.findIndex((i) => i.id === updatedItem.id);
          if (idx !== -1) parent.items[idx] = updatedItem;
        }
        state.updateStatus = "succeeded";
      })
      .addCase(selectBomId.rejected, (state, action) => {
        state.updateStatus = "failed";
        state.updateError = (action.payload as string) || "Select BOM failed";
      })
      .addMatcher(
        (action) => fetchActuator.fulfilled.match(action) || saveActuatorFields.fulfilled.match(action),
        (state, action: { payload: { items: EnquiryItemData[] } }) => {
          itemsAdapter.upsertMany(state.items, action.payload.items);
          for (const item of action.payload.items) {
            const items = state.enquiries.entities[item.enquiryId]?.items;
            const idx = items ? items.findIndex((i) => i.id === item.id) : -1;
            if (items && idx !== -1) items[idx] = item;
          }
        },
      )
      // Any mutation can change whether the page's rows still match the filters,
      // so let the page layer refetch instead of guessing.
      .addMatcher(
        (action): action is { type: string } => {
          const type = (action as { type?: unknown }).type;
          if (typeof type !== "string") return false;
          if (!type.startsWith("enquiries/") || !type.endsWith("/fulfilled")) return false;
          return !READ_ONLY_THUNKS.has(type.slice(0, type.lastIndexOf("/")));
        },
        (state) => {
          state.page.stale = true;
        },
      );
  },
});

export const {
  hydrateFromServer,
  hydrateEnquiryPage,
  markEnquiryPageStale,
  clearEnquiryPageStale,
  setEnquirySort,
  setEnquiryProjectReference,
  setEnquiryPendingOnly,
  setEnquiryContactMissingOnly,
  setEnquiryClosedBomOnly,
  setEnquiryIncompleteOnly,
  setEnquiryCostWarningOnly,
  setEnquiryStage,
  setLoading,
} = enquiriesSlice.actions;

export const {
  selectAll: selectAllEnquiries,
  selectById: selectEnquiryById,
  selectIds: selectEnquiryIds,
  selectEntities: selectEnquiryEntities,
  selectTotal: selectEnquiriesTotal,
} = enquiriesAdapter.getSelectors(
  (state: RootState) => state.enquiries.enquiries
);

export const {
  selectAll: selectAllItems,
  selectById: selectItemById,
  selectIds: selectItemIds,
  selectEntities: selectItemEntities,
} = itemsAdapter.getSelectors((state: RootState) => state.enquiries.items);

export const selectItemsByEnquiryId = createSelector(
  [selectAllItems, (_, enquiryId: string) => enquiryId],
  (items, enquiryId) => items.filter((item) => item.enquiryId === enquiryId).sort((a, b) => a.position - b.position)
);

export const selectEnquiriesLoading = (state: RootState) => state.enquiries.loading;
export const selectEnquiriesError = (state: RootState) => state.enquiries.error;
export const selectEnquiryPage = (state: RootState) => state.enquiries.page;
export const selectEnquirySummary = (state: RootState) => state.enquiries.page.summary;

/**
 * Assembles the server query from the state the UI already keeps. Table-local
 * filters (project reference, pending/closed-BOM toggles) live in the page slice
 * so they travel with the request.
 */
export const selectEnquiryQuery = (state: RootState): EnquiryQuery => ({
  filters: state.filters,
  globalSearch: state.filters.globalSearch,
  projectReference: state.enquiries.page.projectReference,
  pendingOnly: state.enquiries.page.pendingOnly,
  contactMissingOnly: state.enquiries.page.contactMissingOnly,
  closedBomOnly: state.enquiries.page.closedBomOnly,
  incompleteOnly: state.enquiries.page.incompleteOnly,
  costWarningOnly: state.enquiries.page.costWarningOnly,
  stage: state.enquiries.page.stage,
  selectedEnquiryIds: state.ui.selectedEnquiryIds,
  sort: state.enquiries.page.sort,
  page: state.pagination.currentPage,
  pageSize: state.pagination.pageSize,
});
export const selectUpdateStatus = (state: RootState) => state.enquiries.updateStatus;
export const selectUpdateError = (state: RootState) => state.enquiries.updateError;
export const selectFetchStatus = (state: RootState) => state.enquiries.fetchStatus;
export const selectFetchError = (state: RootState) => state.enquiries.fetchError;
export const selectUpdateCostStatus = (state: RootState) => state.enquiries.updateCostStatus;
export const selectUpdateCostError = (state: RootState) => state.enquiries.updateCostError;
export const selectCreateStatus = (state: RootState) => state.enquiries.createStatus;
export const selectCreateError = (state: RootState) => state.enquiries.createError;
export const selectAddItemsStatus = (state: RootState) => state.enquiries.addItemsStatus;
export const selectAddItemsError = (state: RootState) => state.enquiries.addItemsError;
export const selectDeleteStatus = (state: RootState) => state.enquiries.deleteStatus;
export const selectDeleteError = (state: RootState) => state.enquiries.deleteError;
export const selectImportStatus = (state: RootState) => state.enquiries.importStatus;
export const selectImportError = (state: RootState) => state.enquiries.importError;
export const selectAutoFillStatus = (state: RootState) => state.enquiries.autoFillStatus;
export const selectAutoFillError = (state: RootState) => state.enquiries.autoFillError;
export const selectContractReviewStatus = (state: RootState) => state.enquiries.contractReviewStatus;
export const selectContractReviewError = (state: RootState) => state.enquiries.contractReviewError;

export default enquiriesSlice.reducer;
