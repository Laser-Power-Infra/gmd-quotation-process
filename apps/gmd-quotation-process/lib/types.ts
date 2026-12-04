export interface EnquiryItemData {
  id: string;
  position: number;
  createdAt: Date;
  updatedAt: Date;
  enquiryId: string;
  itemName: string;
  quantity: number;
  itemType: string | null;
  moc: string | null;
  size: string | null;
  sizeAndHeight: string | null;
  pnRating: string | null;
  operationType: string | null;
  extension: string | null;
  bypass: string | null;
  others: string[];
  productCost: number | null;
  costRefCode: string | null;
  /** Set on the CF set line under a valve (flanges + gaskets + bolts + nuts). */
  parentItemId?: string | null;
  cfSetBreakdown?: unknown;
  /** Actuator link: codes from the actuator master and the cost build-up (see lib/actuatorCost.ts). */
  actuatorMake?: string | null;
  actPt?: boolean | null; // position transmitter on the offer; null = from the item text
  actCode?: string | null;
  gbCode?: string | null;
  controlType?: string | null;
  /** "IMPORTED" = Tianjin Tangfa (TFW) valve data for the actuator pick; blank = Indian. */
  valveOrigin?: string | null;
  bareValveCost?: number | null;
  adaptorCost?: number | null;
  assemblyCost?: number | null;
  actuatorBreakdown?: unknown;
  cost: number | null;
  stockStatus: string | null;
  discount: number | null;
  quotedRate: string | null;
  quotedRateGst?: string | null;
  itemNameMerge: string | null;
  deliverySchedule: string | null;
  totalValue: string | null;
  itemWiseTotalValue: string | null;
  vaPercent: number | null;
  itemTypeSource?: string | null;
  mocSource?: string | null;
  validation?: string | null;
  erpItemCode?: string | null;
  bomId?: string | null;
  bomType?: string | null;
  rmItemCode?: string | null;
  rmType?: string | null;
  contractReviewRate?: string | null;
  pdcostValidation?: string | null;
  availableBomIds?: string[] | null;
  /** Derived at hydration: available/selected BOM IDs whose VerifyBom.cBatch = "C". */
  closedBomIds?: string[] | null;
  /** Derived at hydration: COST_WARNING labels from lib/costSanity.ts. */
  costWarnings?: string[] | null;
  stockQuantity?: string | null;
  costLogic?: string | null;
  availableStock?: string | null;
  stockAgainstContract?: string | null;
  importedInhouse?: string | null;
  /** Hidden carrier for the "C" chip beside the item code. Never a column. */
  cBatch?: string | null;
  /** Hidden carrier for the "Deleted as Current Reqt = No" label + filter. */
  nBatch?: string | null;
}

export interface AttachmentData {
  id: string;
  name: string;
  url: string;
  type: string | null;
  size: number | null;
}

export interface EnquiryData {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  docketNumber: string;
  partyName: string;
  contractNo: string[];
  selectedContractNo?: string[];
  enquiryDate: Date;
  enquiryType: string | null;
  state: string | null;
  paymentTerms: string | null;
  inspection: string | null;
  pbg: string | null;
  utility: string | null;
  orderStatus: string | null;
  closureStatus: string | null;
  projectReference: string | null;
  technicalEvaluation?: string | null;
  reverseAuctionStatus?: string | null;
  reverseAuctionCount?: number | null;
  apm?: string | null;
  offerPdfGeneratedAt?: string | Date | null;
  offerPdfGeneratedBy?: string | null;
  senderEmail?: string | null;
  emailAddress?: string | null;
  contactNo?: string | null;
  contactPerson?: string | null;
  duplicate?: string | null;
  duplicateOfDocket?: string | null;
  emailApproved?: boolean | null;
  emailSentBy?: string | null;
  emailSendingAt?: string | Date | null;
  offerRevised?: boolean | null;
  priceExWorks?: boolean | null;
  detailsAssigneeId?: string | null;
  costAssigneeId?: string | null;
  validationAssigneeId?: string | null;
  sendAssigneeId?: string | null;
  attachments: AttachmentData[];
  items: EnquiryItemData[];
  /** First seat keyword in the docket spec (lib/seatType-server.ts), set on page rows. */
  seatSpec?: string | null;
  /** Page rows carry only the first matching item until the rest load (itemsLoaded). */
  itemsLoaded?: boolean;
  /** Items matching the filters / all items with incomplete details, counted by SQL. */
  itemCount?: number;
  incompleteItemCount?: number;
}

export interface DropdownOptions {
  partyNames: string[];
  enquiryTypes: string[];
  states: string[];
  paymentTerms: string[];
  inspections: string[];
  pbgs: string[];
  utilities: string[];
  vaPercents: string[];
  orderStatuses: string[];
  closureStatuses: string[];
  itemTypes: string[];
  mocs: string[];
  sizes: string[];
  pnRatings: string[];
  operationTypes: string[];
  extensions: string[];
  bypasses: string[];
  others: string[];
  deliverySchedules: string[];
  /** Add-on lookup tables, used to show the cost loading % next to cost. */
  costLoading?: import("./costLoading").CostLoadingTables;
}

export interface FiltersState {
  globalSearch: string;
  enquiryDateFrom: string;
  enquiryDateTo: string;
  docketNumber: string;
  /** Exact docket from a Contract Review DOCKET NO link (`/?docket=`); "" = none. */
  docketExact: string;
  partyNames: string[];
  enquiryType: string[];
  state: string[];
  paymentTerms: string[];
  inspection: string[];
  pbg: string[];
  utility: string[];
  vaPercent: string[];
  orderStatus: string[];
  closureStatus: string[];
  duplicate: string[];
  emailAddress: string;
  contactNo: string;
  itemName: string;
  quantity: string;
  itemType: string[];
  itemTypeSearch: string;
  moc: string[];
  mocSearch: string;
  size: string[];
  pnRating: string[];
  operationType: string[];
  extension: string[];
  bypass: string[];
  others: string[];
  othersSearch: string;
  productCost: string[];
  costRefCode: string[];
  costRefCodeSearch: string;
  cost: string[];
  stockStatus: string;
  discount: string;
  quotedRate: string;
  quotedRateGst: string;
  itemNameMerge: string[];
  itemNameMergeSearch: string;
  totalValue: string;
  itemWiseTotalValue: string;
  validation: string[];
  apm: string[];
  attachment: string;
  erpItemCode: string[];
  erpItemCodeSearch: string;
  bomId: string[];
  bomIdSearch: string;
  contractReviewRate: string[];
  contractReviewRateSearch: string;
  pdcostValidation: string[];
  pdcostValidationSearch: string;
  stockQuantity: string;
  availableStock: string[];
  rmType: string[];
  deliverySchedule: string[];
  stockAgainstContract: string;
  contractNo: string[];
  image: string[];
  /** Item code "deleted" statuses: "Deleted as Closed" / "Deleted as Current Reqt = No". */
  deletedStatus: string[];
  /** Cost column chips: "CF set" / "CF set · incomplete" / "Actuator · price pending". */
  costFlag: string[];
}

export interface UiState {
  expandedRows: Record<string, boolean>;
  columnWidths: Record<number, number>;
  /** Keys from ENQUIRY_COLUMNS shown in the Quotations table. */
  visibleColumns: string[];
  isAnalyticsSidebarCollapsed?: boolean;
  /** Quotations page analytics switch: off = plain table view. */
  analyticsOn: boolean;
  generatedImages: Record<string, { url: string | null; driveFileId: string | null }>;
  selectedEnquiryIds: string[];
  /** BOM IDs whose VerifyBom.cBatch = "C" (server-derived, seeded on hydration). */
  closedBomIds: string[];
}

export interface PaginationState {
  currentPage: number;
  pageSize: number;
}

export interface DialogsState {
  isAddItemsOpen: boolean;
  isNewEnquiryOpen: boolean;
  viewItemId: string | null;
  editItemId: string | null;
  deleteItemId: string | null;
}

export interface UpdateEnquiryFieldPayload {
  enquiryId: string;
  field: string;
  value: unknown;
}

export interface UpdateItemFieldPayload {
  itemId: string;
  field: string;
  value: unknown;
  previousValue: unknown;
}
