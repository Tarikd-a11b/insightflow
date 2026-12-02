/*
 * Dil desteği: İngilizce varsayılan, Türkçe seçilebilir.
 *
 * Kaynak metinler Türkçe yazılır ve anahtar olarak kalır: t("Dosya yükle") Türkçe modda olduğu gibi döner,
 * İngilizce modda messages-en.ts'teki karşılığı döner. Sözlükte karşılığı olmayan anahtar i18n.test.ts'te yakalanır.
 *
 * Dil sayfa yüklenirken bir kez belirlenir (localStorage) ve dil değişince sayfa yenilenir. Böylece modül
 * düzeyindeki sabitler dahil her metin doğru dilde üretilir. Uygulama yalnızca tarayıcıda çizilir (bkz. app/page.tsx),
 * sunucu/istemci farkı oluşmaz.
 */

import { EN } from "./messages-en";

export type Lang = "en" | "tr";
export const LANG_KEY = "lang";

function initialLang(): Lang {
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(LANG_KEY) === "tr") return "tr";
  } catch {
    /* gizli pencere vb. */
  }
  return "en";
}

let current: Lang = initialLang();

export const getLang = () => current;

/** Yalnızca testler için: dili sayfa yenilemeden değiştirir. */
export function setLang(lang: Lang) {
  current = lang;
}

/** Dili kaydedip sayfayı yeniler. */
export function switchLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* kaydedilemezse yine de yenile; varsayılan dile döner */
  }
  location.reload();
}

/** Intl için yerel ayar. */
export const locale = () => (current === "tr" ? "tr-TR" : "en-US");

/** Metni geçerli dile çevirir. `{ad}` yer tutucuları `vars` ile doldurulur. */
export function t(tr: string, vars?: Record<string, string | number>): string {
  let s = current === "tr" ? tr : (EN[tr] ?? tr);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}
