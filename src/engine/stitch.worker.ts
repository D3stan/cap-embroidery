import { checkDesign, type MaskIn } from './stitch';
import type { CheckReport } from './types';

export interface StitchJob { id: number; masks: MaskIn[]; xh: number; inkW: number; inkH: number }
export interface StitchResult { id: number; report: CheckReport }

self.onmessage = (e: MessageEvent<StitchJob>) => {
  const { id, ...rest } = e.data;
  (self as unknown as Worker).postMessage({ id, report: checkDesign(rest) } satisfies StitchResult);
};
