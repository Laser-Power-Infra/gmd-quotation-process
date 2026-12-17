# GMD Quotation Process: User Guide

This guide explains every page of the GMD website in plain language: what the page is for, what you see, and the steps for the usual jobs.

It was written from the program code, not from screenshots, so a label on your screen may differ slightly from the wording here.

## Contents

1. [Getting started](#1-getting-started)
2. [Things that work the same on every page](#2-things-that-work-the-same-on-every-page)
3. [Quotations](#3-quotations)
4. [Contracts menu](#4-contracts-menu)
5. [Materials menu](#5-materials-menu)
6. [Technical](#6-technical)
7. [Masters](#7-masters)
8. [Docket Follow Up](#8-docket-follow-up)
9. [More menu (accounts and tools)](#9-more-menu-accounts-and-tools)
10. [How the pages connect](#10-how-the-pages-connect)
11. [Who can do what](#11-who-can-do-what)

---

## 1. Getting started

### Map of the website

```mermaid
flowchart LR
  Home[Quotations<br/>home page]
  Home --- C[Contracts]
  Home --- M[Materials]
  Home --- T[Technical]
  Home --- MA[Masters]
  Home --- D[Docket Follow Up]
  Home --- MO[More]

  C --- C1[Contract Review<br/>Drawings<br/>Stock Allocation<br/>Indent Checking<br/>BIS Status<br/>Order Status<br/>Ready to Bill<br/>Inspection Calls<br/>Logistics<br/>Sales Register<br/>Execution Registers<br/>Inspection Reports<br/>Valve Serial No]
  M --- M1[Raw Material<br/>Physical Stock<br/>Actuator & Gearbox Mapping<br/>Purchases & Pending Receipts<br/>Service / Work Orders<br/>FG BOM<br/>Auto BOM<br/>Supply History<br/>PBG]
  MA --- MA1[Overview<br/>Audit Log]
  MO --- MO1[Debtors<br/>LC and BOE<br/>Daily Accounts Summary<br/>Debtor Reminders<br/>Creditors<br/>Upload Image<br/>Data Sources<br/>GEM Bid & RA, Tenders]
```

### The top bar

```
+----------------------------------------------------------------------------------+
| LOGO | Quotations | Contracts v | Materials v | Technical | Masters v |          |
|      | Docket Follow Up | More v                              [sun/moon] [AB]    |
+----------------------------------------------------------------------------------+
```

- The top bar stays on screen as you scroll.
- Click the **logo** to go back to Quotations.
- Tabs with a small arrow open a menu of pages.
- The **sun/moon** button switches between light and dark mode. Your choice is remembered.
- At the far right you see **Login** and **Register**, or a round badge with your initials once you are logged in. Click the badge to see your name, email and role, and to **Log out**.

### Login

1. Click **Login** at the top right.
2. Type your **Email** and **Password**.
3. Click **Sign in**. You return to the page you came from.

If the details are wrong you see "Invalid email or password".
A **Continue with Google** button may also be shown. If your Google account is not allowed, the page says "This Google account has no access. Ask an admin to add your email, then try again."

### Register

1. Click **Register**.
2. Fill in **Name** (optional), **Email** and **Password** (at least 6 characters).
3. Click **Create account**, then log in.

Every new account starts with the role "user". Only a backend admin can upgrade a role.
If you see "Registration is disabled", ask an admin to create your account.

### Do I need to log in?

- On the **office (LAN) server**, the pages open without a login.
- On the **internet (hosted) site**, the pages need an **admin** or **developer** login. The Drawings page is the exception: any logged-in user can open it.
- Some saves always need a login, for example Valve Serial No and Inspection Reports ("Please log in to edit.").

---

## 2. Things that work the same on every page

### Tables

Most pages are a table with a toolbar above it.

```
+---------------------------------------------------------------+
| [ Search...        ]  [chip x] [chip x]  Clear all   [Export] |
+---------------------------------------------------------------+
| Column A  ^v  [filter] | Column B  [filter] | Column C        |
|------------------------+--------------------+-----------------|
| row                    |                    |                 |
| row                    |                    |                 |
+---------------------------------------------------------------+
| Rows per page: 50        1-50 of 1,240        < Prev  Next >  |
+---------------------------------------------------------------+
```

| You want to | Do this |
|---|---|
| Search | Type in the search box. It searches about 1 second after you stop typing. Press **Esc** or click **✕** to clear. |
| Sort | Click a column name. Click again for the opposite order, and a third time to remove the sort. |
| Filter one column | Click the filter icon in the column header. Tick values in the list, or type text and press Enter for a "contains" filter. Date columns give From and To dates. |
| See or remove filters | Active filters show as small chips above the table. Click **x** on a chip, or **Clear all**. |
| Change page | Use **Previous** / **Next**, or **PageUp** / **PageDown**. Choose **Rows per page** at the bottom. |
| Make a column wider | Drag the edge of the column header. Double-click the edge to reset it. |

### Editing a cell

There are two styles, depending on the page:

- **Newer tables:** double-click the cell (or press **Enter** or **F2**). Type the new value. **Enter** saves, **Esc** cancels, and clicking away also saves.
- **Older tables:** click in the cell and type. The change saves when you press **Enter** or click away. Dropdown cells save as soon as you pick a value.

A small message (toast) confirms the save, for example "Remarks saved". If the save fails, the old value comes back with an error message.

### Sync and "last synced"

Many pages show **Last synced: date and time** in the header, and some have a **Sync** button.

- The data comes from Google Sheets and the ERP. **Sync** pulls the latest copy.
- A yellow banner "Data may be out of date" means the last sync is more than 24 hours old.
- If a sync is already running, the button is refused with "already running". Wait and try again.

### Colours

- **Red** row or cell: something needs attention (overdue, below minimum, out of tolerance).
- **Amber**: a warning to check.
- **Blue** row: the selected row.

---

## 3. Quotations

**What it is for:** the home page. It lists every enquiry (docket) and its items, and it is where you price items, make the offer PDF and send it to the party.

### The screen

```
+-----------------------------------------------------------------------------------+
| Recent Enquiries   [Analytics on/off]   Sent(n) Pending(n) Not Sent(n)            |
|              [Sync Emails] [Code Check] [Contract Match] [Add Items] [New Enquiry]|
+----------------+------------------------------------------------------------------+
| Analytics      | Total Value | Total Value | Total Cost | Total VA% | Total Qty   |
| Filters        | (incl GST)  | (excl GST)  |            |           |             |
|                +------------------------------------------------------------------+
| Party Name     | [Docket no] [Email] [Phone] [Dates]  Party v  State v  Status v  |
| Utility        +------------------------------------------------------------------+
| Enquiry Type   | Sel | Docket | Location | Item Name | Details | Qty | Cost |     |
| Item Type      |     |        |          |           |         |     | VA%  | ... |
| Size           | [ ] | 33 ... |          | Sluice... | chips   | 10  |      |     |
| State          | [ ] | 34 ... |          |           |         |     |      |     |
|                +------------------------------------------------------------------+
| Stage tiles    | Showing 1-50 of N enquiries           Rows: 50    < 1 2 3 >      |
+----------------+------------------------------------------------------------------+
```

- **Analytics switch:** off gives a plain table. On adds the cards and the filter sidebar.
- **Closure tabs** (Sent, Pending, Not Sent and so on): click one to filter, click again to clear.
- **Cards:** Total Value (incl. GST), Total Value (excl. GST), Total Cost, Total VA%, Total Quantity. They always follow your filters.
- **Sidebar:** filter by Party Name, Utility, Enquiry Type, Item Type, Size, State. Below are stage tiles you can click: **Details pending**, **Cost pending**, **Validation pending**, **Ready to send**, **Sent, awaiting reply**. A **Pending by person** strip shows open work per person.
- **Red row** means VA% is below the minimum, or the rate is above the Contract Review rate.

### Buttons at the top

| Button | What it does |
|---|---|
| Sync Emails | Finds the party's email addresses from the mail threads of each docket. |
| Code Check | Lists items whose item code differs from the contract line. |
| Contract Match | Matches contracts to dockets and writes the contract no and rates back to the docket. |
| Add Items | Adds more items to an existing docket. |
| New Enquiry | Creates a new docket. |

### Buttons above the table

Reset Filters, Validation filter, **Export Excel**, **Import Excel**, **Auto-Fill Blanks**, **Fetch Item Codes**, **Fetch Actuator**, **Update BOM Costs**, **Fetch CR Rates**, **Sync Available Stock**.

The Contract Review rate needs no button: it is filled when an item gets its code, when a docket or item is added, before Send / Generate PDF, and every hour. It is the rate of the newest contract for that item code; an item with no code, or whose code was never in a contract, stays blank. Sent dockets keep the rate they had.

Saved column views are **Pricing**, **Follow-up** and **Commercial**. The **Columns** picker (shown when Analytics is on) hides or shows columns.

### The docket cell

Each docket's first cell shows the docket number, date, age in days, type and party.

**How each item is decided (compulsory, no button).** For every new docket, and again when an item or a file is added, the app decides the seat and stem type, body material and operation of each item in this order:

1. the client's data sheet or specification, if one is attached to the docket or its enquiry mail;
2. else the standard named in the enquiry (for example IS 14846 = metal seated, BS 5163 = resilient seated);
3. else what was supplied earlier to the same utility.

Words in the enquiry such as "resilient seated" stand against 2 and 3. The reason is in each item's history (clock icon). Before an offer is sent or its PDF is made, the app stops once if it corrected items, if the data sheet gives two answers, if an item has nothing to go by, if the cost still belongs to the old item, or if a data sheet is a scan it cannot read. Check the rates and press again.

**Which mail the offer replies to.** Every offer, revised offer and technical-evaluation reminder goes as a reply in the client's own enquiry mail, under the client's subject line. The app reads the client's mails straight from Gmail (every hour, and again when you press **Send**) and finds that mail by the client's address and the subject; if the client has written under two different subjects, **Send** shows their mails and you pick one. The docket stays tied to that conversation, so its mails also show in Docket Follow Up and, once there is an order, in Contract Review's **Docket mails**. PBG and drawing reminders to one party also stay in one conversation.

- A **red number badge** means some items are missing Type, MOC, Size, PN or Operation Type. Click it to see only those items.
- **Contact missing** badge: the email or phone is blank.
- **%** button: fetches Contract Review rates and applies the VA% rules.
- **x/4** button: who owns each stage (Details, Cost, Validation, Send).
- **Paperclip:** add or view attachments.
- **+ Contract:** opens Contract Review.
- Click the email or phone to copy it.
- Click anywhere else in the cell to open the **Edit docket** side panel (Party, Enquiry type, State, Utility, Contract numbers, Payment, PBG, Inspection, Order status, Closure status, Duplicate). Click **Save** or **Cancel**.
- A docket with several items shows **+n** and an arrow. Click the arrow to see all items.

### Editing items

- Click a cell and type. **Enter** or clicking away saves at once. **Esc** cancels.
- The **Details** column shows small chips: type, moc, size, pn_rating, operation_type, extension, bypass, other, rm_type. Click a chip to pick a value.
- **Validation Yes/No** asks you to confirm. "Yes" is refused if Payment terms, Inspection or PBG is blank on the docket.
- After Validation = Yes, the Rate and VA% are locked.
- The small **history** icon on rate, VA% and validation shows who changed what.
- The **⋮** menu at the right of a row has View Details, Edit Enquiry and Delete Item.

### Main job: make and send an offer

```mermaid
flowchart TD
  A[1. New Enquiry<br/>or open a Pending docket] --> B[2. Fill docket details<br/>and add items]
  B --> C[3. Fix red-badge items<br/>use the Fetch buttons]
  C --> D[4. Enter VA% and Quoted Rate]
  D --> E[5. Set Validation = Yes]
  E --> F[6. Admin sets APM]
  F --> G[7. Generate PDF]
  G --> H[8. Tick ✓ to approve]
  H --> I[9. Click Send]
```

1. Click **New Enquiry**. The form suggests the next docket number.
2. Fill in Docket No, Date, Party, Type, State, Payment terms, Inspection, PBG, Utility and Status. Upload at least one file and add at least one item (name and quantity). Click **Create Enquiry**.
3. Attach the client's data sheet if it is not on the docket; the app reads it by itself. Fix items with a red badge. Use **Auto-Fill Blanks**, **Fetch Item Codes**, **Fetch Actuator**, **Update BOM Costs**, **Fetch CR Rates** and **Sync Available Stock** to fill what the system already knows.
4. Enter **VA%** and **Quoted Rate**.
5. Set **Validation** to **Yes**.
6. An admin sets **APM** to Yes, or leaves it empty.
7. In the **Offer PDF** column click **Generate PDF**. Tick **Ex-Works** if needed. **Other term** adds one extra term for this docket (term 8 of the offer, also in the mail). The file downloads in your browser.
8. In the **Send Email** column tick **✓** to approve.
9. Click **Send**. If the docket has no linked mail thread, a box offers **Send as new mail**.

Good to know:

- **Offers go to the party as PDF only.** The "Excel (internal)" choice is an internal copy.
- **APM = Yes:** the PDF can be made once. After that the docket shows **Frozen** and the price fields are locked. An admin must revert APM to edit again.
- **APM = No:** PDF generation is disabled. **APM empty:** no limit.
- After sending, the cell shows **Sent**. **Reset** allows a resend. **Revised: re-send** appears if a rate changed after sending.
- Your unsaved New Enquiry form is kept in the browser until you log out.

---

## 4. Contracts menu

### 4.1 Contract Review

**What it is for:** the master list of every contract line. Almost every other Contracts page reads from here.

**What you see**

- **Left panel:** a contract count, filters for STATUS and CLEARANCE STATUS, breakdowns (Item, Size, PN Rating, MC, Inspection) and money tiles. Click a tile to see the rows behind it.
- **Flow diagram** above the table. Click a box to filter the table to that stage.

```mermaid
flowchart LR
  L[Live] --> A[Approved] --> MC[MC Received] --> IC[Inspection Call Raised] --> ID[Inspection Done] --> DI[DI Received] --> DD[Dispatch Done]
```

- **Table:** contract, item, BOM ID, stock, actuator, payment terms, dates, party, rate, docket no, clearance status, MC, inspection, offer, remarks, drawing, and mails / documents.
- Small letters beside the item code: **C** = closed in the ERP item master, **N** = not in current requirement, **!** = data incomplete.
- **ALLOC STATUS** badge shows stock readiness: "Ready for inspection call", "Allocated - wiring change required", "MC pending - stock held", "Partial", "Not available".
- **DOCKET NO** is a link to that docket on Quotations.

**What you can edit** (click the cell, change, press Enter or click away): PO NO, Item, BOM ID, Clearance status, Actuator, MC Received/Pending, Inspection, Offer Pending/Done, Remarks, PN rating, LC/RTGS details, Payment terms, Prod order no (11 characters), VA%, MC date.

- **Date of contract** can be edited by an admin only.
- **PO NO** can be filled once by a normal user; after that only an admin can change it.
- **Approval date** is set from the Drawings page when a drawing covers the line.

**Usual steps**

1. Narrow the list: click a flow box or a tile, or type in the search.
2. Set **Clearance status**, **MC** and **Inspection** from the dropdowns. Add the PO NO.
3. In **Upload Drawing**, upload the PDF and mark it correct (tick) or wrong (cross).
4. In **Mails / Documents**, open **Docket mails**, open **Drawings & QAP**, or click **+ Add link** to save a link under PO, Amendment, MC, Drawing approval, Inspection, DI or Dispatch.
5. Click **Export Excel** for a copy of the filtered rows.

**Sync RM AVAIL** (left panel) refreshes the stock figures.

### 4.2 Drawings

**What it is for:** a register of drawings and QAP documents for every live contract, and where each one is in approval.

**What you see:** one row per drawing with Contract, Client, PO no, Drawing no, Rev, Type, Status, Days at stage (red at 7 days or more) and Owner. Use **All | Pending** to hide finished ones.

**Usual steps**

1. Click a contract row to open its **Drawings & QAP** window.
2. Click **Add drawing**. The next drawing number is filled in for you. Choose the type (GAD, QAP, Cover & list, Datasheet, Merged set), tick the item lines it covers and save.
3. Click **Change status** to move it along:

```mermaid
flowchart LR
  A[Draft prepared] --> B[Sent to Washim<br/>for verification]
  B --> C[Verified by Washim]
  B --> X[Correction required]
  X --> A
  C --> D[Sent to client]
  D --> E[Client comments received]
  D --> F[Approved by client]
  E --> N[New revision] --> A
```

4. **Client comments received** needs a comment or a file. **Approved by client** needs the client-approved PDF.
5. If the client asks for a change, click **New revision**. The old revision is kept as Superseded. Nothing is deleted.
6. Use **Attach files** for extra PDFs (up to 10 files, 25 MB each) or a Drive link.

**Who can do what:** any logged-in user can view and download. Admins and developers can add, attach and change status. Only a named verifier can set "Verified" or "Correction required".

### 4.3 Stock Allocation

**What it is for:** shows which contract lines can be offered now from stock, without promising the same stock twice, and what is short.

**Tabs**

| Tab | Shows |
|---|---|
| Offer Now | Lines that can be offered today, with offerable qty and value. |
| Stock Allocation Ledger | Each stock item: available, allocated to whom, free balance. |
| Not in Stock | Lines that are short, with short qty and value. |
| Purchase allocations | Incoming purchase lines tied to contracts. |
| Purchase lots | Each purchase lot and its free balance. |
| Log | Every change: when, who, what. |

Five tiles on top show the value and line count: Finished offerable, Assemble, With actuator, Total offerable, Not in stock.

**Usual steps**

1. Open **Offer Now** and find the contract line. Check the offerable qty.
2. After you send the offer, tick **Offer sent** and add a remark. The stock is now held for that line. Untick to release it.
3. To reserve stock by hand, go to the **Ledger** tab and use **Add booking** (ERP code, Location, Contract no, Item code, Qty).
4. To tie an incoming purchase to a contract, go to **Purchase allocations** and use **Allocate from a purchase line**.
5. **Download Excel (CSV)** saves what is on screen.

### 4.4 Indent Checking

**What it is for:** checks whether raw material is in stock for contract balances, split by valve variant V1 to V4. A "What are V1–V4?" note on the page explains the variants.

**Usual steps**

1. Click **Sync from Contract Review** to rebuild the list.
2. Click the **Shortage** card (balance is more than stock) or the **Inputs missing** card to see problem rows. Click the card again to clear.
3. Pick the missing **RM code** in the small dropdown under each V. It saves by itself.

**Recompute V1-V4** recalculates without a full sync.

### 4.5 BIS Status

**What it is for:** tracks BIS licence and application status per product, with follow-up history.

**Usual steps**

1. Click **New BIS row**, enter the BIS No and details, and save.
2. Select a row and click **Add update**. Enter the status, next step, next follow-up date and a remark.
3. Select a row and click **History** to see past updates.
4. Paste links or upload licence copies (PDF or image, up to 25 MB) in the **BIS Documents** cell.

A warning mark on the item name means no update for 3 days or more.

### 4.6 Order Status

**What it is for:** shows where each contract is, from order to bill, and who it is waiting on. Read only.

```mermaid
flowchart LR
  O[At Order<br/>Planning] --> P[At Production<br/>Production] --> I[At Inspection<br/>QA / inspector] --> D[At Dispatch<br/>DI awaited] --> B[At Bill<br/>Accounts] --> F[Fully billed]
```

**Usual steps**

1. Click a stage tile, for example **At Inspection**.
2. Click a contract row to see each item and the invoices raised.
3. Tick **Show fully billed** to include finished contracts.
4. **Download Excel (CSV)** gives one row per item.

The dot beside the contract shows its age: green up to 60 days, amber up to 120, red beyond that.

### 4.7 Ready to Bill

**What it is for:** lists order lines that already have stock held, so Accounts and Dispatch know what can be offered and billed. Read only.

**Usual steps**

1. Click the **Ready for inspection call** tile.
2. Click **Inspection call list (CSV): for sharing** to send to the inspector. This file leaves out internal details.
3. Use **Download Excel (CSV): internal** for the full list. Keep this one inside the company.

### 4.8 Inspection Calls

**What it is for:** tells the people who raise inspection calls when to raise them. Reminders go out by WhatsApp from a daily automatic job, not from a button.

**Tabs:** Calls, Call plans, Message log, Settings.

**Usual steps**

1. Check the **Calls due** tile (Due today, Overdue, Upcoming, Not ready).
2. Open **Calls** and find your call.
3. If you cannot raise it yet, select the row, type a reason and click **Not ready**. The call pauses for 3 working days.
4. Otherwise raise the call. When the offer is marked DONE on Contract Review, the call closes by itself.
5. For a planned lot, add it in **Call plans** (Contract, Lot no, Qty, Window start and end).

**Settings** holds the **Sending ON/OFF** switch, phone numbers, lot size and reminder days. With sending OFF, messages are logged but not sent. A reminder repeats after 2 working days and escalates after 4.

### 4.9 Logistics

**What it is for:** what still needs dispatching, and which vehicles have gone. Read only.

- **To dispatch:** lines with DI received but not yet billed. The Stage filter starts at "Bill"; change it to see other stages.
- **Dispatched vehicles:** find the truck no, transporter, LR no and valve serial numbers by invoice.

### 4.10 Sales Register

**What it is for:** month-by-month sales, cost and gross profit for a financial year. Read only.

**Usual steps**

1. Pick the **financial year**.
2. Choose **Month-wise sales by**: Party, Valve type, Size or Pressure class.
3. Switch the view: **Sales | Cost | Gross Profit (₹) | GP %**.
4. Check the **Cost missing** row for sales with no cost.
5. **Download Excel (CSV)** if needed.

GP% shows red when it is below the minimum VA%.

### 4.11 Execution Registers

**What it is for:** read-only registers copied from the ERP.

| Tab | Use it to |
|---|---|
| Dispatch / LR | Find invoices and their LR. Filter **LR status** for invoices without LR. |
| MC | See open MC lines and balance value. |
| Production | See production orders and quantity still to produce. |

### 4.12 Inspection Reports

**What it is for:** each inspection offer from the ERP gets a draft report. QA completes and prints it.

**Usual steps**

1. On the list, click the **draft** pill or search for the offer, then click the **Offer no.**
2. Fill the header, the inspecting team, and for each item the report qty and serial range.
3. Look at the **Checks** list. Every check must show a tick. For example: report qty equals offer qty, the serial range matches the qty, and the dates are in order.
4. Set the **Status** (draft, readings_entered, reviewed, final) and click **Save**. Nothing is saved until you click Save.
5. Click **Print** for the report.

"reviewed" and "final" are refused while any check fails. Saving needs a login.

### 4.13 Valve Serial No

**What it is for:** the register of valve serial numbers with test results, measured dimensions and dispatch details. It also prints a test certificate.

**Usual steps**

1. Click **Assign serial no**. Type or pick the serial, then fill the valve type, size and PN.
2. Click **Pre-fill standard** to fill blank dimension fields from the Technical data.
3. Enter the measured values and test results. A red note "Out of tolerance" appears under a value outside the standard.
4. Click **Save**.
5. Click the **printer** icon on the row for the certificate (allow pop-ups in your browser). Click the **pencil** to edit.

Only the Serial No is required. A repeated number is refused. Saving needs a login.

---

## 5. Materials menu

### 5.1 Raw Material

**What it is for:** the catalogue of raw-material item codes with cost, weight and classification.

**What you see**

- **Left panel "Stock Value":** total value, then cards by Major Head, Indian, Imported, Major and Minor. Click a card to filter.
- **Three tabs:** New Items (Blank Status), Filtered Items, Transferred Items.
- A **1 USD = ₹** chip with a refresh icon, and **Cast Rates** boxes on the New Items tab.

**Usual steps**

*Add the cost of a new item*
1. Open **New Items**. Find the row by search or the L filters.
2. Type the **cost** (or **USD cost**, which converts to rupees at the live rate).
3. Set **NEW ITEM STATUS** to **Updated**. The row moves to Filtered Items.

*Move items to Transferred*
1. Open **Transferred Items**. Paste ERP codes and click **Add**, or use **Import Excel**.
2. Click **Match & Update Costs** and review the proposals.

*Bulk update*
- **Download weight template**, fill it, then **Upload 1 PCS WGT**.
- **Download supplier price template**, fill it, then **Upload supplier prices**. A summary shows Updated, Added, Not matched and Unchanged.

Quick filters: **Unclassified**, **Weight missing**.

### 5.2 Physical Stock

**What it is for:** the stock register: what is on hand for each ERP item and location.

**What you see:** a left panel "Stock Analytics" (Available Stock Qty, Value, Major/Minor counts; click to filter) and a wide table. ERP code and Location stay fixed on the left as you scroll.

**Usual steps**

1. Type in **Search stock**, or filter ERP code, Valve type or Location. Read **Available**.
2. To correct a value, double-click the cell, type, press Enter. You can edit Remarks, item type, Price, MOQ, Below-MOQ charges, Drawing / technical data, BOM ID and Cost.
3. Click **CSV** to download every row under the current filters.

**Duplicates only** shows rows that share an ERP code. Admins can also fill blank classification cells (Location, Valve type, Dia and so on). The ERP code can never be edited.

### 5.3 Actuator & Gearbox Mapping

**What it is for:** shows which gearbox and actuator the system picks for each valve type, size and pressure, with live stock. View only.

| Tab | Shows |
|---|---|
| Mapping | Valve type, DN, PN, required torque, the chosen gearbox and actuator, total price, operating time and checks. |
| Suitability | A grid of valves against each actuator or gearbox. ✔ suitable, ○ oversized, blank too small. Use the **Make** switch. |
| Stock | Actuator and gearbox stock lines with live quantity. |

**Usual step:** open **Mapping**, search the valve type, read the Actuator, Gearbox, Total and Time check. Click the **Over 2 min** tile to see slow ones.

### 5.4 Purchases & Pending Receipts

**What it is for:** purchase orders still to be received, how late they are, and what is owed to suppliers. View only.

**What you see:** six cards (Open PO value, In-transit value, Overdue lines, Due in next 30 days, Suppliers with open POs, Untagged lines), filter pickers on the left, three charts, and the PO table. Overdue rows are red.

**Usual steps**

1. **Late deliveries:** click the **Overdue lines** card, then click a PO row to open its lines.
2. **Check a supplier:** click its bar in the supplier chart and read **Net payable**.
3. **Stock on the way for a contract:** search the contract, open the PO, read **Free balance** and **Allocated to**.

In the opened PO, the item code links to Physical Stock and the sales contract links to Contract Review. If the header says "Data is stale", the figures have not been refreshed for over 24 hours.

### 5.5 Service / Work Orders

**What it is for:** open service and job-work orders, how long they have been pending, and what is not yet received. View only.

**Usual steps**

1. Tick **Past due only** and sort by **Days pending** to chase late services.
2. Filter by Supplier and read **Receipts (GRN)**, **Last GRN** and **Supplier bill no**.
3. Click **Download CSV**.

Fully received orders are hidden unless you tick **Show fully received**.

### 5.6 FG BOM

**What it is for:** checks and corrects bills of materials (which raw materials make each finished item), with a request and approval flow.

**Tabs:** Verify BOM, BOM Changes, ERP BOM (read only).

```mermaid
flowchart LR
  A[Select a BOM row] --> B[Edit BOM / Create BOM]
  B --> C[Change lines and qty<br/>add a note]
  C --> D[Submit for approval]
  D --> E{Admin decides}
  E -->|Approve| F[Change is applied]
  E -->|Reject| G[Edit and submit again]
```

**Usual steps**

1. On **Verify BOM**, search the item code in the left panel. Use the quick filters **Multiple open BOMs** or **Size/PN/type mismatch** to find problems.
2. Select the row and click **Edit BOM** (or **Create BOM** if none exists, or **Reopen + correct**).
3. In the box, change the child codes and quantities, write a **Note (why)**, and click **Submit for approval** (or **Save draft**).
4. **Approver (admin):** open **BOM Changes**, check the lines and click **Approve** or **Reject**.

**Mark as correct** works when an item has several open BOMs: it raises close requests for the others. You cannot type directly into the Verify table; all changes go through the box.

### 5.7 Auto BOM (admin only)

**What it is for:** rules that match a finished item to raw materials and create BOMs for items that have none.

1. Click **New rule**, fill the name, the matching rows and the conditions, and click **Save rule**. A new rule starts inactive.
2. Click **Preview** to see how many BOMs it would create.
3. Click **Create N BOM(s)**.
4. Click **Activate** if the rule should run after every sync.

**Find created BOMs** lists what a rule made, so wrong ones can be deleted.

### 5.8 Supply History

**What it is for:** an invoice-by-invoice record of what was supplied, with contact, warranty and BOM cost details.

**Usual steps**

1. In the left panel pick the **Financial Year**, **Month** and **Day**, then search the party or invoice.
2. To fix a missing BOM, click the **No BOM exists** filter and pick a **BOM ID** in the cell.
3. You can also edit **Party Mail Address**, **State**, **UTILITY** and **BOM COST** in the cell.
4. **Export Excel** downloads the list.

### 5.9 PBG

**What it is for:** tracks Performance Bank Guarantees: amount, expiry, claim date, margin and contacts.

**What you see:** cards for BG Amount and Margin Amount, red **Expired** and amber **Expiring** counts, a tree on the left (Running / Expired / Closed) and the table. Closed records are hidden until you switch off **Exclude Closed**.

**Usual steps**

1. Look at the red and amber counts, or filter **Expiry Date**, to find guarantees that need action.
2. Double-click a cell to update a remark, status or **Mail Trigger** (HOLD / CONTINUE). Press Enter to save.
3. Click **+ Upload** in the **Bank Guarantee** cell to attach the scan.
4. **Undo** (Ctrl+Z) and **Redo** (Ctrl+Y) work on cell edits. **Export** saves the filtered records to Excel.

---

## 6. Technical

**What it is for:** engineering reference tables used for quoting.

- Tabs: **Gate Valve**, **Flange**, **Gear Box**, **Actuator**.
- Each tab has its own **Sync** button to pull the latest values from the Google Sheet.
- Search, column filters and **Export Excel** work as usual.
- The only editable cell is **BOLT WEIGHT** on the Flange tab (pick GI or SS).

---

## 7. Masters

- **Overview:** a checklist of master-data screens, marked "Live" or "Not built yet". Nothing to edit.
- **Audit Log:** every change made to master data, with When, Master, Record, Field, Old value, New value and By. Filter by Master or By, or search a record, to see what changed.

---

## 8. Docket Follow Up

**What it is for:** tracks customer enquiry mails and the dockets made for them. It shows which enquiries have no docket yet, whether a quotation went out, and whether the party replied. Read only.

**Tabs**

- **Pending Dockets** (opens first): enquiry mails with no docket yet. Tiles: Total requests, Not verified, Verifying, With files.
- **Portal Dockets:** existing dockets. Cards: Total Dockets, Action Pending, Quote Sent, Reply Arrived, Awaiting Reply.

**Usual steps**

1. Click **Sync & Detect** to pick up new mail. The page also syncs by itself every hour.
2. On **Pending Dockets**, click the **Not verified** tile, then click a row to read the mail and open its files.
3. On **Portal Dockets**, click **Overdue >7d** or **Action Pending**. Click a docket number to see three stages side by side: the party's request, our last mail, the party's last reply.
4. Use **Export** (Portal) or **Export CSV** (Pending) for a list.

---

## 9. More menu (accounts and tools)

### 9.1 Debtors

**What it is for:** what each customer owes, how old the dues are, and the follow-up and legal notes per party.

**What you see:** a left panel (Total dues, Overdue, Over 90 days, ageing buckets, follow-up stages; click a bucket to filter) and the party table.

**Usual steps**

1. Click **Sync** if the last-synced time is old.
2. Pick a **View** (All parties, Due today, MSME breach list, Overdue only, Past 45 days only, Promise broken, Under litigation) or an ageing bucket.
3. Click a party to see its open bills and past follow-ups.
4. Double-click **Last follow-up**, **Promised date**, **Follow-up status** or **Remarks** and type the update.
5. Use **Statement Excel** or **Statement CSV** to attach to a reminder.

Other controls: **₹ / ₹ L** switches rupees and lakh, **Excel** exports the list, **Top 10 overdue** opens a side list.

**Legal cases:** the link **MSME litigation summary and cases** shows all customers under litigation and upcoming hearings. Click a client to open its case page: fill Status, Stage and details and click **Save case**; add covered invoices and click **Save invoices**; after each hearing or notice click **Add entry** in the Trail. A party under litigation gets no reminders.

**MSME interest statement (PDF):** in a party's detail, click the link, then **Print / Save as PDF**.

### 9.2 LC and BOE

**What it is for:** records customers' Letters of Credit and the Bills of Exchange lodged against them, until the bank pays.

**Tabs:** LC clients, LC register, BOE register (opens first), Interest deducted.

**Usual steps**

1. **LC register:** click **New LC**, pick the client, enter the LC no and amount, click **Save LC**.
2. **BOE register:** click **New BOE**, pick the LC, enter the BOE no, date, amount and invoices, click **Save BOE**.
3. Later, select the BOE, click **Edit selected**, and add the acceptance and realisation details. The status changes by itself from the dates you enter.

Amber figures are differences to check; they do not block a save.

### 9.3 Daily Accounts Summary

**What it is for:** a one-look daily position of money to collect and money to pay. Read only.

Read the tiles, switch **Creditors (to pay)** / **Debtors (to collect)**, and use **Search party**.

### 9.4 Debtor Reminders

**What it is for:** shows which payment reminders are planned, held back for checking, or logged. Read only.

The page states: "Dry run: reminders are planned and checked here, nothing is sent from the app yet."

1. Open **Held reminders** and read **Held because** (for example "Promised date not passed", "Under litigation", "Disputed").
2. Fix the cause on the Debtors page.
3. Check the **Send log** tab.

### 9.5 Creditors

**What it is for:** what the company owes each supplier (bills less advances), with ageing and a follow-up note.

**Usual steps**

1. Click **Sync** if the data is old.
2. Pick a group (All, Local vendors, Customs, Labour, Import) and tick **Overdue only**.
3. Click a party row to see its bills.
4. Type the owner, promised date, promised amount and remarks in the row. Pick the **Follow-up status** (to pay, on hold, disputed, adjust advance). Each saves by itself.
5. Click **Download CSV** for what is on screen.

### 9.6 Upload Image

**What it is for:** attaches a reference picture to each item type / operation / RM type combination.

1. Find the row with the search box.
2. If **RM Type** is blank, pick it from the dropdown.
3. Click **Upload Image** and choose the file (image only, up to 10 MB). The button becomes **Replace** once an image exists.
4. For a new combination, click **Add Entry** first.

### 9.7 Data Sources

**What it is for:** a reference page for admins: which Google Sheet feeds which page, and whether the automatic syncs are healthy.

- In **Sync Health**, a status of STALE or NEVER (shown in red) means a sync needs attention.
- Click a row to see its sheet and what its sync writes.
- **Sync C Batch** marks closed items across the tables. It shows the counts first; click **Mark batch C** to confirm.

### 9.8 GEM Bid & RA, Tenders

These two links open other websites.

---

## 10. How the pages connect

```mermaid
flowchart TD
  Q[Quotations<br/>offer sent to party] --> CR[Contract Review<br/>master list of contract lines]
  DR[Drawings] -->|sets approval date| CR
  CR --> SA[Stock Allocation]
  PS[Physical Stock] --> SA
  PU[Purchases] --> SA
  SA --> RB[Ready to Bill]
  SA --> IC[Inspection Calls]
  CR --> OS[Order Status]
  CR --> IN[Indent Checking]
  IC --> IR[Inspection Reports]
  OS --> LG[Logistics]
  VS[Valve Serial No] --> LG
  LG --> SH[Supply History<br/>invoices]
  SH --> SR[Sales Register]
  SH --> ER[Execution Registers]
  SH --> DB[Debtors]
```

In words:

1. An enquiry is priced and sent from **Quotations**.
2. When the order comes, its lines live in **Contract Review**. Setting Clearance status to Approved and MC to Received makes the line appear in **Stock Allocation** and **Ready to Bill**.
3. **Drawings** approval fills the approval date on Contract Review.
4. **Stock Allocation** decides what can be offered from **Physical Stock** and incoming **Purchases**. Ticking "Offer sent" holds the stock.
5. **Inspection Calls** reminds people to raise the call; **Inspection Reports** records the result.
6. **Order Status** and **Logistics** follow the line through dispatch and billing.
7. Invoices appear in **Supply History**, **Sales Register** and **Execution Registers**, and dues appear in **Debtors**.

---

## 11. Who can do what

| Action | Who |
|---|---|
| Browse pages on the office server | Everyone |
| Open pages on the internet site | Admin or developer login (Drawings: any login) |
| APM Yes / No on Quotations | Admin or developer |
| AI assistant (round button on Contract Review) | Admin or developer |
| Auto BOM | Admin or developer |
| Approve or reject BOM changes | Admin or developer |
| Edit Date of contract; change a saved PO NO | Admin |
| Add drawings and change their status | Admin or developer |
| Mark a drawing Verified / Correction required | Named verifier |
| Fill blank classification cells in Physical Stock | Admin or developer |
| Lookup Options Admin (dropdown lists) | Developer |
| Save Valve Serial No and Inspection Reports | Any logged-in user |

**Lookup Options Admin** (developer only, under the user badge → Admin) maintains the dropdown lists used on Quotations: parties, utilities, item types, materials, sizes, states, payment terms and so on. Pick the list, add values, and edit, deactivate or delete as needed.

If a button is grey with "Admin only — please login", ask an admin to do that step or to upgrade your role.
