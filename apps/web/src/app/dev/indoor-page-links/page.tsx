import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageLinkFocusDemo } from "@/components/dev/indoor-page-links/page-link-focus-demo";

export const metadata: Metadata = {
  title: "Page connections · Walkthru prototype",
};

export default function IndoorPageLinksPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PageLinkFocusDemo />;
}
