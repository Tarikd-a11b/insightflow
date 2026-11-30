import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/workspace";

export const metadata: Metadata = {
  title: "InsightFlow — Uygulama",
  description: "Verini tarayıcına bırak, Türkçe sor. Dosya cihazından çıkmaz; yapay zekâya yalnızca tablonun şeması gider.",
};

export default function AppPage() {
  return <Workspace />;
}
