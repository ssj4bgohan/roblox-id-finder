import type { Metadata } from "next";
import { IdFinderApp } from "@/components/id-finder-app";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return <IdFinderApp />;
}
