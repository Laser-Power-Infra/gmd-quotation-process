import { requireAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getLegalCaseDetailAction } from "@/app/actions/partyLegalCase";
import { outstanding } from "@/lib/debtorsAgeing";
import LegalCaseEditor from "@/components/debtors/LegalCaseEditor";

export const dynamic = "force-dynamic";

export default async function LegalCasePage({ params }: { params: Promise<{ accCode: string }> }) {
  await requireAccess();
  const accCode = decodeURIComponent((await params).accCode);
  const [detail, rows] = await Promise.all([
    getLegalCaseDetailAction(accCode),
    prisma.debtor.findMany({ where: { accCode }, select: { accName: true, vrNo: true, unAllocDr: true, unAllocCr: true } }),
  ]);
  const openBills = rows.filter((r) => r.vrNo && outstanding({ unAllocDr: Number(r.unAllocDr ?? 0), unAllocCr: Number(r.unAllocCr ?? 0) }) > 0).map((r) => r.vrNo as string);
  return <LegalCaseEditor accCode={accCode} accName={rows[0]?.accName ?? accCode} detail={detail} openBills={openBills} />;
}
