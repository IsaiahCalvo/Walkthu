import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IndoorPageLinks } from "@/components/dev/indoor-page-links/indoor-page-links";

export const metadata: Metadata = {
  title: "Page connections · Walkthru prototype",
};

export default function IndoorPageLinksPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <IndoorPageLinks />;
}
