import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";

export const metadata: Metadata = {
  title: "InsightFlow — Verine Türkçe sor, verin cihazında kalsın",
  description:
    "İşletme verisi için gizliliği koruyan, doğal dille çalışan analiz asistanı. Sorgu motoru tarayıcıda çalışır; yapay zekâya yalnızca şema gider, sayıları model değil veritabanı hesaplar.",
};

export default function Home() {
  return <LandingPage />;
}
