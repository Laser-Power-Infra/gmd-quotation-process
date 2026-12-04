/** Today's date in India (yyyy-mm-dd): the job runs on IST days whatever the server's time zone. */
export const istDay = (now: Date): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
