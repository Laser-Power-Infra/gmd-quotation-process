import { prisma } from "@/lib/prisma";
import { parseRateRows } from "@/lib/rateRows";

export { parseRateRows };

export async function loadRates(type: string, keys: readonly string[]) {
  return parseRateRows(await prisma.lookupOption.findMany({ where: { type } }), keys);
}
