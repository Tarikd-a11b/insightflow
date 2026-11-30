import type { GlossaryEntry } from "./glossary";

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
    files: ["eticaret_satis.parquet"],
    title: "E-ticaret satışları",
    description: "2024–2025 siparişleri: şehir, kategori, kanal, indirim, iade.",
    sample: "Kasım kampanyası hangi kategoriyi büyüttü?",
    rows: 26_403,
    columns: 11,
    format: "parquet",
    glossary: [
      { term: "net ciro", definition: "İade edilmeyen siparişlerin (iade_edildi = false) toplam_tutar toplamı." },
      { term: "büyük sipariş", definition: "toplam_tutar değeri 5000 TL ve üzeri olan sipariş." },
      { term: "kampanya dönemi", definition: "Her yılın Kasım ayı (siparis_tarihi Kasım)." },
    ],
  },
  {
    id: "saas",
    files: ["saas_musteri_churn.parquet"],
    title: "SaaS müşteri kaybı",
    description: "6.200 müşteri: plan, bölge, destek talebi, NPS, churn.",
    sample: "Hangi planda müşteri kaybı en yüksek?",
    rows: 6_200,
    columns: 11,
    format: "parquet",
    glossary: [
      { term: "MRR", definition: "Churn olmamış müşterilerin (churn_oldu = false) aylik_gelir_usd toplamı." },
      { term: "riskli müşteri", definition: "Henüz churn olmamış, son_giristen_gun 30'dan büyük ve nps_puani 6 veya altı olan müşteri." },
    ],
  },
  {
    id: "finans",
    files: ["finans_gelir_gider.parquet"],
    title: "Gelir & gider",
    description: "Departman ve kalem bazında iki yıllık işlem kayıtları.",
    sample: "Aylık net kâr nasıl değişti?",
    rows: 1_068,
    columns: 6,
    format: "parquet",
    glossary: [
      { term: "net kâr", definition: "islem_turu 'Gelir' olan tutar_try toplamı eksi islem_turu 'Gider' olan tutar_try toplamı." },
      { term: "sabit gider", definition: "kalem değeri 'Kira', 'Maaş' veya 'Yazılım Lisansı' olan giderler." },
    ],
  },
  {
    id: "magaza",
    files: ["siparisler.parquet", "musteriler.parquet"],
    title: "Siparişler + müşteriler",
    description: "13.530 sipariş ve 1.500 müşteri, musteri_id ile birleşiyor.",
    sample: "Hangi segmentteki müşteriler en çok harcıyor?",
    badge: "2 tablo",
    rows: 15_030,
    columns: 11,
    format: "parquet ×2",
    glossary: [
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
      if (!res.ok) throw new Error(`Demo veri seti indirilemedi (${res.status}).`);
      return new File([await res.blob()], name);
    }),
  );
}
