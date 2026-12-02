import { Fragment, type ReactNode } from "react";
import { t } from "./i18n";

/**
 * İçinde öğe (vurgulu sayı, bağlantı…) olan cümleyi tek parça çevirir: kelime sırası dile göre değişebildiği için
 * cümle parçalanmaz. `{ad}` yer tutucuları `vars` içindeki React düğümleriyle değiştirilir.
 */
export function rich(tr: string, vars: Record<string, ReactNode>): ReactNode {
  const parts = t(tr).split(/(\{\w+\})/);
  return parts.map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part);
    return <Fragment key={i}>{m && m[1] in vars ? vars[m[1]] : part}</Fragment>;
  });
}
