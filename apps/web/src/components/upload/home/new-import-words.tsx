import { Spinner } from "@/components/spinner";
import { HomeIcon } from "./home-icons";

/** What New / Import says: its words, or that a file is going up (Survey's
 * uploadButtonBody), so the work shows without covering Home. */
export function NewImportWords({ uploading }: { uploading: boolean }) {
  return uploading ? (
    <>
      <Spinner size={14} color="currentColor" />
      Uploading…
    </>
  ) : (
    <>
      <HomeIcon name="plus" />
      New / Import
    </>
  );
}
