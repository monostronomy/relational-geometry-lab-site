import type { Ink } from './tokens.ts';

export interface Point { x:number; y:number; baseX?:number; baseY?:number }
export interface Mark extends Point { name:string; ink:Ink; radius:number; hollow?:boolean }
export interface Stroke { points:Point[]; ink:Ink; dashed?:boolean; width?:number }
export interface Snapshot { marks:Mark[]; strokes:Stroke[]; readout:string }
export interface Motion { steps:number; framesPerSecond:number; snapshot:(step:number)=>Snapshot }
export const stageWidth=600, stageHeight=300;
// Both renderers use the same design coordinates. Magnification affects only displacement.
export function position(point:Point, gain:number) {
  const x = point.baseX ?? point.x, y = point.baseY ?? point.y;
  return [x + gain*(point.x-x),y + gain*(point.y-y)] as const;
}
