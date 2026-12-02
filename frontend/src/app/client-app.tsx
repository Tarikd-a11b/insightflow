"use client";

import dynamic from "next/dynamic";

/*
 * Uygulama yalnızca tarayıcıda çizilir: dil tercihi tarayıcıda (localStorage) tutulur ve modül düzeyindeki metinler
 * yüklenirken bu dille üretilir (bkz. lib/i18n.ts). Sunucuda çizim, dil farkı yüzünden uyumsuzluk üretirdi.
 * Uygulama zaten tamamen istemci tarafında çalışıyor (DuckDB-WASM).
 */
const Workspace = dynamic(() => import("@/components/workspace/workspace").then((m) => m.Workspace), {
  ssr: false,
  loading: () => <div className="min-h-screen bg-background" aria-busy="true" />,
});

export function ClientApp() {
  return <Workspace />;
}
