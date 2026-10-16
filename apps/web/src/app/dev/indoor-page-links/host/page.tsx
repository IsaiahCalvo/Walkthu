import { notFound } from "next/navigation";
import { PageLinkHostFixture } from "@/components/dev/indoor-page-links/host-fixture";

export default function PageLinkHostFixturePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PageLinkHostFixture />;
}
