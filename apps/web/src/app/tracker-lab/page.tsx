import { notFound } from "next/navigation";
import { TrackerLab } from "@/components/tracker-lab/tracker-lab";
import { isWebFeatureOn } from "@/lib/release-channel";

export const metadata = { title: "Tracker lab" };

// "You are here" with the worn tracker: Nightly (and local builds) only.
export default function TrackerLabPage() {
  if (!isWebFeatureOn("you-are-here")) notFound();
  return <TrackerLab />;
}
