import type { Motion, Snapshot } from '../../src/lib/stage.ts';
export const fixtureMotion:Motion={
  steps:60, framesPerSecond:30,
  snapshot(step:number):Snapshot {
    return { marks:[{x:300+step,y:125,baseX:300,baseY:125,radius:5,name:'Moving point',ink:'--series-1'}],
      strokes:[{points:[{x:80,y:125},{x:520,y:125}],ink:'--series-ref'}],readout:'Step '+step+' of 60, displacement '+step+' model units'};
  }
};
