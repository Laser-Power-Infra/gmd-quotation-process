import { prisma } from "@/lib/prisma";
import { num, withDefaults } from "./settings";

/** The factor on every USD cost (setting USD_MARKUP, 1.0825). */
export async function usdMarkup(): Promise<number> {
  const row = await prisma.productCostSetting.findUnique({ where: { key: "USD_MARKUP" } });
  return num(withDefaults({ USD_MARKUP: row?.value?.trim() ? row.value : undefined }), "USD_MARKUP") ?? 1.0825;
}
