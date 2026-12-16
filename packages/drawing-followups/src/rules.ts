// Pure rules of the Drawing Follow-ups module: reminder cadence, input checks and the client mail.
// Days are yyyy-mm-dd text (IST).

/** A client is reminded at most once in this many days, counted from the submission or the last reminder. */
export const REMINDER_GAP_DAYS = 7;
/** After this many unanswered reminders the job stops and leaves the contract to a person. */
export const MAX_REMINDERS = 3;

/** What each live contract with an undrawn line is waiting for. Decided in SQL (server/query.ts), first match wins. */
export const STATES = [
  "On hold",
  "Approval not needed",
  "Approval mail received - attach it",
  "Drawing not submitted",
  "Client email missing",
  "Waiting for client",
  "Reminders over - call client",
  "Reminder due",
] as const;
export type State = (typeof STATES)[number];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day in yyyy-mm-dd form. */
export const isDay = (v: string): boolean => DAY.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
/** Today's date in India, whatever the server's time zone. */
export const istDay = (now: Date): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const niceDay = (d: string): string => `${d.slice(8, 10)} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
/** "a@x.com; b@y.com" to a clean, lower-case, unique list. Throws on anything that is not an address. */
export function parseEmails(text: string | null | undefined): string[] {
  const list = String(text ?? "").split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase());
  const bad = list.find((e) => !EMAIL.test(e));
  if (bad) throw new Error(`"${bad}" is not a valid email address.`);
  return [...new Set(list)];
}

/** A contract whose reminder is due. */
export interface DueContract {
  contractNo: string;
  poNo: string;
  project: string;
  drawingNo: string;
  submittedOn: string;
  remindersSent: number;
  toEmail: string;
  ccEmail: string;
  contactName: string;
}
export interface FollowUpMail { to: string[]; cc: string[]; subject: string; text: string; contracts: string[] }

const oneLine = (v: string) => v.replace(/\s+/g, " ").trim();

/** One mail per recipient list, naming every contract due for it. `cc` is the standing copy list. */
export function buildMails(due: DueContract[], cc: string[]): FollowUpMail[] {
  const groups = new Map<string, DueContract[]>();
  for (const d of due) {
    const key = parseEmails(d.toEmail).sort().join(",");
    if (key) groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups.values()].map((items) => {
    const to = parseEmails(items[0].toEmail);
    const copies = [...new Set([...items.flatMap((i) => parseEmails(i.ccEmail)), ...cc])].filter((e) => !to.includes(e));
    const names = [...new Set(items.map((i) => oneLine(i.contactName)).filter(Boolean))];
    const pos = [...new Set(items.map((i) => oneLine(i.poNo)).filter(Boolean))];
    const many = items.length > 1;
    const again = items.some((i) => i.remindersSent > 0);
    const text = [
      `Dear ${names.length === 1 ? names[0] : "Sir / Madam"},`,
      "",
      `Thank you for your order${many ? "s" : ""}. ${again ? "We are following up again on" : "We are following up on"} the drawing approval${many ? "s" : ""} below, which we need from you to take the material forward.`,
      ...items.flatMap((i) => [
        "",
        ...(oneLine(i.poNo) ? [`PO No.: ${oneLine(i.poNo)}`] : []),
        `Our contract: ${i.contractNo}`,
        ...(oneLine(i.project) ? [`Project: ${oneLine(i.project)}`] : []),
        `Drawing${oneLine(i.drawingNo) ? `: ${oneLine(i.drawingNo)}, submitted` : ": submitted"} on ${niceDay(i.submittedOn)}`,
      ]),
      "",
      "Please share the approved and stamped copy. If there are any comments, please send them across and we will attend to them promptly. If you have already sent the approval, please forward it once more on this mail.",
      "",
      "Thanks & Regards,",
      "Ms. Puja Agarwal",
      "Director",
      "G.M. Dalui & Sons Pvt. Ltd.",
    ].join("\n");
    const subject = `Drawing approval pending - ${pos.length ? `PO ${pos.slice(0, 3).join(", ")}${pos.length > 3 ? " and others" : ""}` : items.map((i) => i.contractNo).slice(0, 3).join(", ")}`;
    return { to, cc: copies, subject, text, contracts: items.map((i) => i.contractNo) };
  });
}
