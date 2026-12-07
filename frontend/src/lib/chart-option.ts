import type { EChartsCoreOption } from "echarts/core";
import { humanize, type ChartSpec } from "./chart-spec";
import { locale, getLang, t } from "@/lib/i18n";

export type PlotSpec = Exclude<ChartSpec, { kind: "kpi" } | { kind: "table" }>;

/*
 * Modern Canlı & Yüksek Kontrastlı Dataviz Paleti:
 * FinTech & Modern AI standardı (Cyber Indigo, Cyan, Emerald, Amber, Electric Coral, Violet, Azure)
 */
export const PALETTE = {
  light: ["#2563eb", "#0891b2", "#059669", "#d97706", "#db2777", "#7c3aed", "#64748b"],
  dark: ["#60a5fa", "#22d3ee", "#34d399", "#fbbf24", "#f472b6", "#a78bfa", "#94a3b8"],
};

/** Grafiğin ekrandan ya da rapordan bağımsız çizilebilmesi için gereken tüm görsel değerler. */
export interface ChartTheme {
  ink: string;
  muted: string;
  grid: string;
  surface: string;
  popover: string;
  palette: string[];
  dataFont: string;
  bodyFont: string;
  interactive: boolean;
}

/** Ekran okuyucu açıklaması: ECharts varsayılanı İngilizce, şablonlar Türkçe verilir. */
const ARIA_TR = {
  general: { withTitle: t("“{title}” başlıklı grafik."), withoutTitle: t("Grafik.") },
  series: {
    maxCount: 10,
    single: { prefix: "", withName: t(" {seriesName} serisi."), withoutName: "" },
    multiple: { prefix: t(" {seriesCount} seri var."), withName: t(" {seriesName} serisi."), withoutName: t(" {seriesId}. seri."), separator: { middle: "", end: "" } },
  },
  data: {
    maxCount: 12,
    allData: t(" Değerler: "),
    partialData: t(" İlk {displayCnt} değer: "),
    withName: "{name}: {value}",
    withoutName: "{value}",
    separator: { middle: ", ", end: "." },
  },
};

/** PDF rapor teması: ekran temasından bağımsız, her zaman açık zemin. */
export const PRINT_THEME: ChartTheme = {
  ink: "#0f172a",
  muted: "#64748b",
  grid: "#e2e8f0",
  surface: "#ffffff",
  popover: "#ffffff",
  palette: PALETTE.light,
  dataFont: "IBMPlexSans",
  bodyFont: "IBMPlexSans",
  interactive: false,
};

const nf = new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 });
const monthFmt = new Intl.DateTimeFormat(locale(), { month: "short", year: "numeric", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatValue(v: number | null | undefined, percent: boolean, short = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (percent) return pct.format(v);
  return short && Math.abs(v) >= 10_000 ? compact.format(v) : nf.format(v);
}

// Türkçe: milyar / milyon / bin; İngilizce: billion / million / thousand.
const AXIS_UNITS =
  getLang() === "en"
    ? [
        { min: 1e9, div: 1e9, suffix: "B" },
        { min: 1e6, div: 1e6, suffix: "M" },
        { min: 1e4, div: 1e3, suffix: "K" },
      ]
    : [
        { min: 1e9, div: 1e9, suffix: " Mr" },
        { min: 1e6, div: 1e6, suffix: " Mn" },
        { min: 1e4, div: 1e3, suffix: " B" },
      ];

/**
 * Eksen etiketleri için biçimleyici. Birim eksendeki en büyük değere göre bir kez seçilir: her etiket kendi
 * büyüklüğüne göre biçimlenince aynı eksende "9.000" ile "12 B" yan yana çıkıyordu.
 */
export function axisFormatter(values: Iterable<unknown>, percent: boolean): (v: number) => string {
  if (percent) return (v) => pct.format(v);
  let max = 0;
  for (const v of values) if (typeof v === "number" && Number.isFinite(v)) max = Math.max(max, Math.abs(v));
  const unit = AXIS_UNITS.find((u) => max >= u.min);
  if (!unit) return (v) => nf.format(v);
  return (v) => (v === 0 ? "0" : `${nf.format(v / unit.div)}${unit.suffix}`);
}

/** KPI kartında tek sayı var, yer sorunu yok: "26,4 B" yerine 26.403; yalnızca milyonlar kısaltılır. */
export function formatKpi(value: number, percent: boolean): string {
  return formatValue(value, percent, Math.abs(value) >= 1_000_000);
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function isMonthly(dates: string[]): boolean {
  return dates.length > 0 && dates.every((d) => d.slice(8, 10) === "01");
}

export function chartHeight(spec: PlotSpec): number {
  if (spec.kind === "bar") return Math.max(180, spec.categories.length * (spec.series.length > 1 ? 36 : 30) + 52);
  if (spec.kind === "donut") return 290;
  return 290;
}

export function buildOption(spec: PlotSpec, t: ChartTheme): EChartsCoreOption {
  const { ink, muted, grid, surface } = t;
  const multi = spec.series.length > 1;

  const axisCommon = {
    axisLine: { lineStyle: { color: grid } },
    axisTick: { show: false },
    axisLabel: { color: muted, fontSize: 11, fontFamily: t.dataFont },
    splitLine: { lineStyle: { color: grid, width: 1, type: "dashed" as const } },
  };
  const tooltipBase = {
    show: t.interactive,
    backgroundColor: t.popover,
    borderColor: grid,
    borderWidth: 1,
    padding: [8, 12],
    textStyle: { color: ink, fontSize: 12, fontFamily: t.bodyFont },
    extraCssText: "box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.2); border-radius: 10px; backdrop-filter: blur(8px);",
  };
  const base = {
    color: t.palette,
    animation: t.interactive,
    animationDuration: 600,
    aria: { enabled: t.interactive, label: ARIA_TR },
    textStyle: { fontFamily: t.bodyFont },
    legend: multi
      ? { top: 0, left: 0, icon: "roundRect", itemWidth: 12, itemHeight: 10, textStyle: { color: muted, fontSize: 12, fontFamily: t.bodyFont } }
      : { show: false },
  };
  const swatch = (color: string) =>
    `<span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${color};margin-right:6px"></span>`;

  if (spec.kind === "line" && spec.categorical) {
    const labels = (spec.series[0]?.data as [string, number | null][]).map(([c]) => c);
    return {
      ...base,
      grid: { top: multi ? 36 : 14, right: 16, bottom: 28, left: 8, containLabel: true },
      tooltip: {
        ...tooltipBase,
        trigger: "axis",
        axisPointer: { type: "line", lineStyle: { color: t.palette[0], width: 1.5, type: "dashed" } },
        formatter: (params: { name: string; color: string; seriesName: string; value: number }[]) =>
          `<div style="margin-bottom:6px;font-weight:600;color:${muted}">${esc(params[0]?.name ?? "")}</div>` +
          params
            .map((p) => `<div style="display:flex;align-items:center;margin:3px 0;">${swatch(p.color)}${multi ? `${esc(p.seriesName)}: ` : ""}<b style="margin-left:auto;padding-left:12px">${formatValue(p.value, spec.percent)}</b></div>`)
            .join(""),
      },
      xAxis: { type: "category", data: labels, boundaryGap: false, ...axisCommon, splitLine: { show: false }, axisLabel: { ...axisCommon.axisLabel, fontFamily: t.bodyFont, hideOverlap: true } },
      yAxis: {
        type: "value",
        ...axisCommon,
        axisLine: { show: false },
        axisLabel: { ...axisCommon.axisLabel, formatter: axisFormatter(spec.series.flatMap((s) => (s.data as [string, number | null][]).map(([, v]) => v)), spec.percent) },
      },
      series: spec.series.map((s, idx) => {
        const color = t.palette[idx % t.palette.length];
        return {
          name: s.name,
          type: "line",
          data: (s.data as [string, number | null][]).map(([, v]) => v),
          showSymbol: true,
          symbolSize: 7,
          lineStyle: { width: 2.8, color },
          itemStyle: { borderColor: surface, borderWidth: 2, color },
          emphasis: { focus: multi ? "series" : "none", scale: true },
        };
      }),
    };
  }

  if (spec.kind === "line") {
    const dates = (spec.series[0]?.data as [string, number | null][]).map(([d]) => d);
    const monthly = isMonthly(dates);
    const dateLabel = (ms: number) => (monthly ? monthFmt : dayFmt).format(new Date(ms));
    
    return {
      ...base,
      grid: { top: multi ? 36 : 14, right: 16, bottom: 28, left: 8, containLabel: true },
      tooltip: {
        ...tooltipBase,
        trigger: "axis",
        axisPointer: { type: "line", lineStyle: { color: t.palette[0], width: 1.5, type: "dashed" } },
        formatter: (params: { axisValue: number; color: string; seriesName: string; value: [string, number] }[]) =>
          `<div style="margin-bottom:6px;font-weight:600;color:${muted}">${dateLabel(Number(params[0]?.axisValue))}</div>` +
          params
            .map((p) => `<div style="display:flex;align-items:center;margin:3px 0;">${swatch(p.color)}${multi ? `${esc(p.seriesName)}: ` : ""}<b style="margin-left:auto;padding-left:12px">${formatValue(p.value[1], spec.percent)}</b></div>`)
            .join(""),
      },
      xAxis: { type: "time", ...axisCommon, splitLine: { show: false }, axisLabel: { ...axisCommon.axisLabel, formatter: (v: number) => dateLabel(v), hideOverlap: true } },
      yAxis: {
        type: "value",
        ...axisCommon,
        axisLine: { show: false },
        axisLabel: { ...axisCommon.axisLabel, formatter: axisFormatter(spec.series.flatMap((s) => (s.data as [string, number | null][]).map(([, v]) => v)), spec.percent) },
      },
      series: spec.series.map((s, idx) => {
        const color = t.palette[idx % t.palette.length];
        return {
          name: s.name,
          type: "line",
          data: (s.data as [string, number | null][]).map(([d, v]) => [`${d.slice(0, 10)}T00:00:00Z`, v]),
          showSymbol: false,
          smooth: 0.25,
          symbolSize: 8,
          lineStyle: { width: 2.8, color },
          itemStyle: { borderColor: surface, borderWidth: 2, color },
          emphasis: { focus: multi ? "series" : "none", scale: true },
          areaStyle: multi ? undefined : {
            opacity: 0.25,
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color },
                { offset: 1, color: "rgba(0,0,0,0)" },
              ],
            },
          },
        };
      }),
    };
  }

  if (spec.kind === "bar") {
    // Eksen ve çubuk etiketleri aynı birimde: "16,2 B" ile "5.823" yan yana çıkmasın.
    const valueFmt = axisFormatter(spec.series.flatMap((s) => s.data as number[]), spec.percent);
    const labelRoom = Math.min(160, Math.max(...spec.categories.map((c) => c.length)) * 7 + 8);
    const labelTips = !multi && spec.categories.length <= 12;
    return {
      ...base,
      grid: { top: multi ? 36 : 6, right: labelTips ? 64 : 16, bottom: 20, left: 8, containLabel: true },
      tooltip: {
        ...tooltipBase,
        trigger: "item",
        formatter: (p: { name: string; seriesName: string; value: number; color: string }) =>
          `<div style="margin-bottom:4px;color:${muted}">${esc(p.name)}</div><div>${swatch(p.color)}${multi ? `${esc(p.seriesName)}: ` : ""}<b>${formatValue(p.value, spec.percent)}</b></div>`,
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: spec.categories,
        ...axisCommon,
        splitLine: { show: false },
        axisLabel: { ...axisCommon.axisLabel, fontFamily: t.bodyFont, fontSize: 12, color: ink, width: labelRoom, overflow: "truncate" },
      },
      xAxis: {
        type: "value",
        ...axisCommon,
        axisLine: { show: false },
        axisLabel: { ...axisCommon.axisLabel, formatter: valueFmt },
      },
      series: spec.series.map((s) => ({
        name: s.name,
        type: "bar",
        data: (s.data as number[]).map((val) => ({
          value: val,
          // Tek seride kategori adı eksende yazıyor; her çubuğa ayrı renk bir şey anlatmaz, yalnız kalabalık yapar.
          itemStyle: { borderRadius: [0, 6, 6, 0] },
        })),
        barMaxWidth: 26,
        barGap: "10%",
        label: labelTips
          ? { show: true, position: "right", color: muted, fontSize: 11, fontFamily: t.dataFont, formatter: (p: { value: number }) => valueFmt(p.value) }
          : { show: false },
        emphasis: { focus: multi ? "series" : "none" },
      })),
    };
  }

  if (spec.kind === "donut") {
    return {
      ...base,
      tooltip: {
        ...tooltipBase,
        trigger: "item",
        formatter: (p: { name: string; value: number; percent: number; color: string }) =>
          `<div style="margin-bottom:4px;color:${muted}">${esc(p.name)}</div><div>${swatch(p.color)}<b>${formatValue(p.value, spec.percent)}</b> <span style="color:${muted};margin-left:6px">(${p.percent}%)</span></div>`,
      },
      legend: {
        orient: "horizontal",
        bottom: 6,
        left: "center",
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: muted, fontSize: 11, fontFamily: t.bodyFont },
      },
      series: [
        {
          name: spec.yLabel,
          type: "pie",
          radius: ["44%", "72%"],
          center: ["50%", "45%"],
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 6,
            borderColor: surface,
            borderWidth: 2,
          },
          label: {
            show: spec.series.length <= 6,
            formatter: "{b}: {d}%",
            fontSize: 11,
            color: muted,
            fontFamily: t.bodyFont,
          },
          emphasis: {
            scale: true,
            scaleSize: 6,
            label: { show: true, fontWeight: "bold", color: ink },
          },
          data: spec.series,
        },
      ],
    };
  }

  return {
    ...base,
    grid: { top: 14, right: 16, bottom: 36, left: 8, containLabel: true },
    tooltip: {
      ...tooltipBase,
      trigger: "item",
      formatter: (p: { value: [number, number] }) =>
        `<div>${esc(humanize(spec.x))}: <b>${nf.format(p.value[0])}</b></div><div>${esc(humanize(spec.y))}: <b>${nf.format(p.value[1])}</b></div>`,
    },
    xAxis: {
      type: "value",
      name: humanize(spec.x),
      nameLocation: "middle",
      nameGap: 26,
      nameTextStyle: { color: muted, fontSize: 11, fontFamily: t.bodyFont },
      scale: true,
      ...axisCommon,
      axisLabel: { ...axisCommon.axisLabel, formatter: axisFormatter(spec.series.flatMap((s) => (s.data as [number, number][]).map(([x]) => x)), false) },
    },
    yAxis: {
      type: "value",
      name: humanize(spec.y),
      nameTextStyle: { color: muted, fontSize: 11, align: "left", fontFamily: t.bodyFont },
      scale: true,
      ...axisCommon,
      axisLine: { show: false },
      axisLabel: { ...axisCommon.axisLabel, formatter: axisFormatter(spec.series.flatMap((s) => (s.data as [number, number][]).map(([, y]) => y)), false) },
    },
    series: spec.series.map((s, idx) => ({
      name: s.name,
      type: "scatter",
      data: s.data,
      symbolSize: t.interactive ? 10 : 6,
      itemStyle: {
        color: t.palette[idx % t.palette.length],
        opacity: 0.85,
        borderColor: surface,
        borderWidth: 1.5,
        shadowBlur: 6,
        shadowColor: t.palette[idx % t.palette.length],
      },
      emphasis: { scale: 1.5, itemStyle: { opacity: 1 } },
    })),
  };
}
