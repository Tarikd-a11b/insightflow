import { Cpu, HardDrive } from "lucide-react";
import type { OutboundTotals } from "@/lib/outbound-log";
import { formatInt } from "@/lib/format";
import { t } from "@/lib/i18n";

/**
 * Uygulamanın imzası: cihaz sınırının iki yakası. Solda tarayıcıda kalan veri, sağda yapay zekâya
 * şimdiye kadar giden bilgi. Sağ taraf giden istek kaydından türetilir; tıklayınca gövdelerin kendisi açılır.
 */
export function PrivacyLedger({
  rowCount,
  sent,
  onOpen,
}: {
  rowCount: number | null;
  sent: OutboundTotals;
  onOpen: () => void;
}) {
  const local = rowCount === null ? t("veri yok") : t("{n} satır", { n: formatInt(rowCount) });
  const outbound =
    sent.requests === 0
      ? t("hiçbir şey")
      : [
          t("{n} sütun adı", { n: sent.columns }),
          ...(sent.sampleValues > 0 ? [t("{n} örnek değer", { n: sent.sampleValues })] : []),
          ...(sent.glossaryTerms > 0 ? [t("{n} tanım", { n: sent.glossaryTerms })] : []),
          ...(sent.summaryRows > 0 ? [t("{n} özet satırı", { n: sent.summaryRows })] : []),
        ].join(" + ");

  return (
    <button
      type="button"
      onClick={onOpen}
      data-ledger
      className="flex items-stretch overflow-hidden rounded-md border border-border bg-card text-left text-xs font-medium transition-colors hover:border-input"
      aria-label={t("Veri sınırı: cihazında {local}, modele giden {outbound}. Gönderilenleri göster.", { local, outbound })}
    >
      <span className="flex items-center gap-1.5 bg-local-soft/70 px-2.5 py-1.5">
        <HardDrive className="size-3.5 text-local" aria-hidden />
        <span className="hidden text-muted-foreground xl:inline">{t("Cihazında")}</span>
        <span className="tabular font-semibold whitespace-nowrap text-local">{local}</span>
      </span>
      <span className="relative hidden w-px bg-border sm:block" aria-hidden>
        <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border bg-background" />
      </span>
      <span className="hidden items-center gap-1.5 px-2.5 py-1.5 sm:flex">
        <Cpu className="size-3.5 text-outbound" aria-hidden />
        <span className="hidden text-muted-foreground xl:inline">{t("Modele giden")}</span>
        <span className="tabular font-semibold whitespace-nowrap text-outbound">{outbound}</span>
      </span>
    </button>
  );
}
