import { SuiteIcon } from "@/components/ui/suite-icon";
import { iconImage, iconVideo } from "@/vendor/survey-look/suiteIcons";

/** Stands in for a photo or video that can't be shown now. */
export function MissingPicture({ video, className }: { video: boolean; className: string }) {
  return (
    <span
      role="img"
      aria-label={video ? "Video unavailable" : "Photo unavailable"}
      data-missing-picture=""
      className={`${className} grid place-items-center text-[var(--text-muted)]`}
    >
      <SuiteIcon icon={video ? iconVideo : iconImage} className="h-5 w-5" />
    </span>
  );
}
