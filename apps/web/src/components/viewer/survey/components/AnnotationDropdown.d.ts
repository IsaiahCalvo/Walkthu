import type { ComponentType, ReactNode, CSSProperties } from "react";
export type SurveyDropdownOption = { value: string | number; label: ReactNode; style?: CSSProperties };
declare const AnnotationDropdown: ComponentType<{
 open: boolean; onOpenChange: (open: boolean) => void; label: string; value?: string | number;
 options?: SurveyDropdownOption[]; onSelect?: (value: string | number) => void;
 preview?: ReactNode; triggerContent?: ReactNode; width?: string; contentWidth?: string;
 renderOption?: (option: SurveyDropdownOption) => ReactNode; className?: string; contentClassName?: string;
 dataMarker?: string; preserveFocus?: boolean;
 children?: ReactNode; compact?: boolean; outsideBoundarySelector?: string;
}>;
export default AnnotationDropdown;
