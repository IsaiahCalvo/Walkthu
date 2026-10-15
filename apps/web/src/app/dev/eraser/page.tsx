import { notFound } from "next/navigation";
import { EraserHarness } from "@/components/dev/eraser-harness";
export default function EraserDevPage() {
  if(process.env.NODE_ENV === "production")notFound();
  return <EraserHarness />;
}
