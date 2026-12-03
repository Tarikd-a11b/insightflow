import type { GlossaryEntry } from "./glossary";
import { getLang, t } from "@/lib/i18n";

/**
 * Her demo setin iki dili var: arayüz İngilizceyken İngilizce dosya (sütun adları ve değerler İngilizce) açılır.
 * İki dosyada satırlar ve sayılar aynıdır (bkz. backend/scripts/generate_demo_data.py). Sözlük tanımları sütun
 * adlarını andığı için dile göre ayrı yazılır.
 */
const EN = getLang() === "en";

export interface DemoDataset {
  id: string;
  /** İlk dosya ana tablo (`data`), diğerleri ek tablolar olur. */
  files: string[];
  title: string;
  description: string;
  sample: string;
  /** Kartta gösterilecek kısa etiket (ör. "2 tablo"). */
  badge?: string;
  /** Dosyadaki gerçek satır sayısı (çoklu tabloda toplam). Kartta gösterilir. */
  rows: number;
  /** Gerçek kolon sayısı (çoklu tabloda toplam). */
  columns: number;
  /** Dosya biçimi etiketi. */
  format: string;
  /** Sözlük penceresinde tek tıkla eklenebilen örnek terimler (bu veriye özgü, uydurma değil: sütun ve değerler gerçek). */
  glossary?: GlossaryEntry[];
}

export const DEMO_DATASETS: DemoDataset[] = [
  {
    id: "eticaret",
    files: [EN ? "ecommerce_sales.parquet" : "eticaret_satis.parquet"],
    title: t("E-ticaret satışları"),
    description: t("2024–2025 siparişleri: şehir, kategori, kanal, indirim, iade."),
    sample: t("Kasım kampanyası hangi kategoriyi büyüttü?"),
    rows: 26_403,
    columns: 11,
    format: "parquet",
    glossary: EN
      ? [
          { term: "net revenue", definition: "Sum of total_amount for orders that weren't returned (returned = false)." },
          { term: "large order", definition: "An order whose total_amount is 5000 or more." },
          { term: "campaign period", definition: "November of each year (order_date in November)." },
        ]
      : [
          { term: "net ciro", definition: "İade edilmeyen siparişlerin (iade_edildi = false) toplam_tutar toplamı." },
          { term: "büyük sipariş", definition: "toplam_tutar değeri 5000 TL ve üzeri olan sipariş." },
          { term: "kampanya dönemi", definition: "Her yılın Kasım ayı (siparis_tarihi Kasım)." },
        ],
  },
  {
    id: "saas",
    files: [EN ? "saas_customer_churn.parquet" : "saas_musteri_churn.parquet"],
    title: t("SaaS müşteri kaybı"),
    description: t("6.200 müşteri: plan, bölge, destek talebi, NPS, churn."),
    sample: t("Hangi planda müşteri kaybı en yüksek?"),
    rows: 6_200,
    columns: 11,
    format: "parquet",
    glossary: EN
      ? [
          { term: "MRR", definition: "Sum of mrr_usd for customers who haven't churned (churned = false)." },
          { term: "at-risk customer", definition: "A customer who hasn't churned yet, with days_since_last_login above 30 and nps_score of 6 or below." },
        ]
      : [
          { term: "MRR", definition: "Churn olmamış müşterilerin (churn_oldu = false) aylik_gelir_usd toplamı." },
          { term: "riskli müşteri", definition: "Henüz churn olmamış, son_giristen_gun 30'dan büyük ve nps_puani 6 veya altı olan müşteri." },
        ],
  },
  {
    id: "finans",
    files: [EN ? "finance_income_expense.parquet" : "finans_gelir_gider.parquet"],
    title: t("Gelir & gider"),
    description: t("Departman ve kalem bazında iki yıllık işlem kayıtları."),
    sample: t("Aylık net kâr nasıl değişti?"),
    rows: 1_068,
    columns: 6,
    format: "parquet",
    glossary: EN
      ? [
          { term: "net profit", definition: "Sum of amount where type is 'Income' minus sum of amount where type is 'Expense'." },
          { term: "fixed cost", definition: "Expenses whose item is 'Rent', 'Salaries' or 'Software Licenses'." },
        ]
      : [
          { term: "net kâr", definition: "islem_turu 'Gelir' olan tutar_try toplamı eksi islem_turu 'Gider' olan tutar_try toplamı." },
          { term: "sabit gider", definition: "kalem değeri 'Kira', 'Maaş' veya 'Yazılım Lisansı' olan giderler." },
        ],
  },
  {
    id: "magaza",
    files: EN ? ["orders.parquet", "customers.parquet"] : ["siparisler.parquet", "musteriler.parquet"],
    title: t("Siparişler + müşteriler"),
    description: t("13.530 sipariş ve 1.500 müşteri, musteri_id ile birleşiyor."),
    sample: t("Hangi segmentteki müşteriler en çok harcıyor?"),
    badge: t("2 tablo"),
    rows: 15_030,
    columns: 11,
    format: "parquet ×2",
    glossary: EN
      ? [
          { term: "active customer", definition: "A customer with at least one order in the last 90 days (relative to the latest order date in the data)." },
          { term: "loyal customer", definition: "A customer with at least 10 orders." },
        ]
      : [
          { term: "aktif müşteri", definition: "Son 90 günde (verideki en son sipariş tarihine göre) en az bir siparişi olan müşteri." },
          { term: "sadık müşteri", definition: "En az 10 siparişi olan müşteri." },
        ],
  },
];

/** Hazır setlerdeki toplam satır — boş durumda "elinin altındaki veri" ölçüsü. */
export const DEMO_TOTAL_ROWS = DEMO_DATASETS.reduce((sum, d) => sum + d.rows, 0);

/** Demo setleri arayüzde başlıklarıyla açılır; sözlük önerileri başlıktan bulunur. */
export function demoGlossary(datasetName: string): GlossaryEntry[] {
  return DEMO_DATASETS.find((d) => d.title === datasetName)?.glossary ?? [];
}

export async function fetchDemoFiles(demo: DemoDataset): Promise<File[]> {
  return Promise.all(
    demo.files.map(async (name) => {
      const res = await fetch(`/demo/${name}`);
      if (!res.ok) throw new Error(t("Demo veri seti indirilemedi ({status}).", { status: res.status }));
      return new File([await res.blob()], name);
    }),
  );
}
