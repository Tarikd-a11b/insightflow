import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getLang, setLang, t } from "./i18n";
import { EN } from "./messages-en";

const CALL = /\b(?:t|rich)\(\s*"((?:[^"\\]|\\.)*)"/g;
// t(koşul ? "a" : "b", …) kalıbı
const TERNARY = /\b(?:t|rich)\(\s*[^,()]*\?\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
const unescape = (s: string) => JSON.parse(`"${s}"`) as string;

/** src altındaki (test dışı) kaynaklarda t("…") / rich("…") ile çağrılan tüm anahtarlar. */
function sourceKeys(): Set<string> {
  const keys = new Set<string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(name) && !name.includes(".test.") && name !== "messages-en.ts") {
        const src = readFileSync(path, "utf8");
        for (const m of src.matchAll(CALL)) keys.add(unescape(m[1]));
        for (const m of src.matchAll(TERNARY)) {
          keys.add(unescape(m[1]));
          keys.add(unescape(m[2]));
        }
      }
    }
  };
  walk(join(__dirname, ".."));
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("i18n", () => {
  const initial = getLang();
  afterEach(() => setLang(initial));

  const keys = sourceKeys();

  it("arayüzdeki her metnin İngilizce karşılığı var", () => {
    expect([...keys].filter((k) => !(k in EN))).toEqual([]);
  });

  it("çeviriler aynı yer tutucuları kullanır", () => {
    expect(Object.entries(EN).filter(([tr, en]) => placeholders(tr).join() !== placeholders(en).join())).toEqual([]);
  });

  it("sözlükte kullanılmayan anahtar kalmaz", () => {
    expect(Object.keys(EN).filter((k) => !keys.has(k))).toEqual([]);
  });

  it("dile göre metin ve yer tutucu doldurur", () => {
    setLang("en");
    expect(t("{n} satır", { n: 3 })).toBe("3 rows");
    setLang("tr");
    expect(t("{n} satır", { n: 3 })).toBe("3 satır");
  });
});
