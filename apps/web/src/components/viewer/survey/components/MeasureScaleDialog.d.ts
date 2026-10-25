import type {ComponentType} from 'react';
import type {MeasureScale} from '@/lib/annotation-shape';
declare const MeasureScaleDialog:ComponentType<{pageNumber:number;lengthPt?:number|null;currentScale?:MeasureScale|null;onApply:(scale:MeasureScale)=>void;onCalibrate:()=>void;onCancel:()=>void}>;
export default MeasureScaleDialog;
