import {
  createSlice,
  createEntityAdapter,
  createAsyncThunk,
} from "@reduxjs/toolkit";
import type { RootState } from "./store";
import { updateGMDUpdateFieldAction, updateGMDUsdCostAction, selectGMDUpdateBomIdAction, uploadGMDUpdateAttachmentAction, clearGMDUpdateAttachmentAction, deleteGMDUpdateTransferredAction, setNewItemStatusWithCostMergeAction } from "@/app/actions/gmdUpdate";

export interface GMDUpdateRow {
  id: string;
  erpItemCode: string | null;
  itemNameAuto: string | null;
  itemNameDerived: string | null;
  l1: string | null;
  l2ValveType: string | null;
  l3Dia: string | null;
  l7Dimension: string | null;
  l4Component: string | null;
  l5Material: string | null;
  l6Std: string | null;
  l8ItemCategory: string | null;
  um: string | null;
  conv1: string | null;
  pcsWgt: string | null;
  aum: string | null;
  availableStock: string | null;
  cost: number | null;
  usdRateOption: string | null;
  hsnCode: string | null;
  hsnCodeValidation: string | null;
  conv2: string | null;
  majorMarking: string | null;
  newItemStatus: string | null;
  currentStatus: string | null;
  rmType: string | null;
  indianImported: string | null;
  orderDelivery: string | null;
  bomId: string | null;
  vendorReference: string | null;
  attachmentUrl: string | null;
  /**
   * Hidden carrier for the "C" chip beside the item code. Appended after
   * dbItemToRow by the /raw_material route, so it is always the last column of
   * the payload and must be re-appended by any page that rebuilds rows.
   */
  cBatch: string | null;
  /** Major Heads derived by the /raw_material route from the LookupOption mapping (see lib/gmd_lib/majorHead). */
  majorHeadItemType?: string | null;
  majorHeadValveType?: string | null;
  /** Drawing link(s), comma-joined; synced from the RM drawing map sheet, read-only here. */
  drawingUrl?: string | null;
  /** Read-only: where the cost on file came from (latest rate history entry). */
  costRemark?: string | null;
  /**
   * Hidden flag: the row's blank NEW ITEM STATUS was merged into an existing
   * New Item (same ITEM NAME (proposed)-AUTO), so it must stay in Filtered
   * rather than shift up. Never auto-cleared.
   */
  costMerged: boolean;
}

const adapter = createEntityAdapter<GMDUpdateRow>();

export const updateGMDUpdateField = createAsyncThunk(
  "gmdUpdate/updateField",
  async ({
    id,
    field,
    value,
  }: {
    id: string;
    field: string;
    value: string | null;
  }) => {
    return await updateGMDUpdateFieldAction(id, field, value);
  },
);

export const updateGMDUsdCost = createAsyncThunk(
  "gmdUpdate/updateUsdCost",
  async ({ id, usdCost }: { id: string; usdCost: string | null }) => {
    const result = await updateGMDUsdCostAction(id, usdCost);
    if (!result.success) {
      throw new Error(result.error || "Failed to update USD cost.");
    }
    return result.data!;
  },
);

export const selectGMDUpdateBomId = createAsyncThunk(
  "gmdUpdate/selectBomId",
  async ({ id, bomId }: { id: string; bomId: string | null }) => {
    const result = await selectGMDUpdateBomIdAction(id, bomId);
    if (!result.success) {
      throw new Error(result.error || "Failed to select BOM ID.");
    }
    return result.data!;
  },
);

export const uploadGMDUpdateAttachment = createAsyncThunk(
  "gmdUpdate/uploadAttachment",
  async ({ id, file }: { id: string; file: File }) => {
    const result = await uploadGMDUpdateAttachmentAction(id, file);
    if (!result.success) {
      throw new Error(result.error || "Failed to upload attachment.");
    }
    return result.data!;
  },
);

export const clearGMDUpdateAttachment = createAsyncThunk(
  "gmdUpdate/clearAttachment",
  async ({ id }: { id: string }) => {
    const result = await clearGMDUpdateAttachmentAction(id);
    if (!result.success) {
      throw new Error(result.error || "Failed to clear attachment.");
    }
    return result.data!;
  },
);

export const deleteGMDUpdateTransferredItem = createAsyncThunk(
  "gmdUpdate/deleteTransferred",
  async ({ id }: { id: string }) => {
    const result = await deleteGMDUpdateTransferredAction(id);
    if (!result.success) {
      throw new Error(result.error || "Failed to delete item.");
    }
    return result.data!;
  },
);

export const setNewItemStatusWithCostMerge = createAsyncThunk(
  "gmdUpdate/setNewItemStatusWithCostMerge",
  async ({ id, value }: { id: string; value: string | null }) => {
    const result = await setNewItemStatusWithCostMergeAction(id, value);
    if (!result.success) {
      throw new Error(result.error || "Failed to update status.");
    }
    return result.data!;
  },
);

const gmdUpdateSlice = createSlice({
  name: "gmdUpdate",
  initialState: adapter.getInitialState(),
  reducers: {
    hydrateGMDUpdate(state, action) {
      adapter.setAll(state, action.payload);
    },
    upsertGMDUpdateItems(state, action) {
      adapter.upsertMany(state, action.payload);
    },
    applyTransferCostMatch(
      state,
      action: {
        payload: {
          transferredRowId: string;
          newItemIds: string[];
          cost: number;
        };
        type: string;
      },
    ) {
      const { transferredRowId, newItemIds, cost } = action.payload;
      for (const id of newItemIds) {
        adapter.updateOne(state, { id, changes: { cost } });
      }
      adapter.updateOne(state, {
        id: transferredRowId,
        changes: {
          l1: null,
          l2ValveType: null,
          l3Dia: null,
          l7Dimension: null,
          l4Component: null,
          l5Material: null,
          l6Std: null,
          l8ItemCategory: null,
        },
      });
    },
  },
  extraReducers: (builder) => {
    builder.addCase(updateGMDUpdateField.fulfilled, (state, action) => {
      const { id, field, value, itemNameDerived } = action.payload;
      const changes: Record<string, unknown> = {
        [field]:
          field === "cost"
            ? value == null || value === ""
              ? null
              : Number(value)
            : value,
      };
      if (itemNameDerived !== undefined) {
        changes.itemNameDerived = itemNameDerived;
      }
      adapter.updateOne(state, { id, changes });
    });
    builder.addCase(updateGMDUsdCost.fulfilled, (state, action) => {
      const { id, usdCost, cost } = action.payload;
      adapter.updateOne(state, {
        id,
        changes: { usdRateOption: usdCost, cost },
      });
    });
    builder.addCase(selectGMDUpdateBomId.fulfilled, (state, action) => {
      const { id, bomId } = action.payload;
      adapter.updateOne(state, { id, changes: { bomId } });
    });
    builder.addCase(uploadGMDUpdateAttachment.fulfilled, (state, action) => {
      const { id, attachmentUrl } = action.payload;
      adapter.updateOne(state, { id, changes: { attachmentUrl } });
    });
    builder.addCase(clearGMDUpdateAttachment.fulfilled, (state, action) => {
      const { id, attachmentUrl } = action.payload;
      adapter.updateOne(state, { id, changes: { attachmentUrl } });
    });
    builder.addCase(deleteGMDUpdateTransferredItem.fulfilled, (state, action) => {
      const { id } = action.payload;
      adapter.removeOne(state, id);
    });
    builder.addCase(setNewItemStatusWithCostMerge.fulfilled, (state, action) => {
      const { merged, sourceId, newItemStatus, targetIds, cost } =
        action.payload;
      if (merged) {
        if (cost != null) {
          for (const id of targetIds) {
            adapter.updateOne(state, { id, changes: { cost } });
          }
        }
        adapter.updateOne(state, {
          id: sourceId,
          changes: { newItemStatus, costMerged: true },
        });
      } else {
        adapter.updateOne(state, { id: sourceId, changes: { newItemStatus } });
      }
    });
  },
});

export const { hydrateGMDUpdate, upsertGMDUpdateItems, applyTransferCostMatch } =
  gmdUpdateSlice.actions;
export const {
  selectAll: selectAllGMDUpdateRows,
  selectById: selectGMDUpdateRowById,
} = adapter.getSelectors<RootState>((state) => state.gmdUpdate);
export default gmdUpdateSlice.reducer;
