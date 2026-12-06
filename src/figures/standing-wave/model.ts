import {rk4} from '../../lib/rk4.ts';
import type {Motion, Mark, Point, Stroke} from '../../lib/stage.ts';

export interface Shot {amplitude:number; steps_per_quarter:number; initial_radius:number; period:number}
export interface OrbitalPoint {time:number;radius:number;radialSpeed:number;field:number;fieldSpeed:number;approxRadius:number;approxField:number}
export const stepsPerQuarter=256, displayedSteps=128, magnification=40;
const tau=2*Math.PI;
export function expansion(A:number,time:number) {
  const omega=Math.sqrt(8)*(1-61*A**2/186),phase=omega*time;
  return {omega,radius:1+A**2*(-2/3+(2/93)*Math.cos(2*phase)),field:A*Math.cos(phase)+(A**3/744)*(Math.cos(3*phase)-Math.cos(phase))};
}
export function derivatives([r,v,f,w]:readonly number[]) {return [v!,1-r!-(4/3)*r!*f!**2,w!,-4*(1+r!**2)*f!];}
export function trajectory(A:number,shots:Shot[],resolution=stepsPerQuarter) {
  if (!Number.isFinite(A) || A<0 || A>.15 || !Number.isSafeInteger(resolution) || resolution<1) throw new Error('V1 invalid amplitude or integration resolution');
  const shot=shots.find(s=>s.amplitude===A && s.steps_per_quarter===resolution);
  const seed=expansion(A,0),period=shot?.period ?? tau/seed.omega;
  const radius=shot?.initial_radius ?? seed.radius;
  if(!(period>0) || !Number.isFinite(period) || !(radius>0) || !Number.isFinite(radius)) throw new Error('V1 invalid initial radius or period');
  const steps=4*resolution,dt=period/steps,points:OrbitalPoint[]=[];
  let state=[radius,0,A,0];
  for(let i=0;i<=steps;i++) {
    const time=dt*i, approx=expansion(A,time);
    points.push({time,radius:state[0]!,radialSpeed:state[1]!,field:state[2]!,fieldSpeed:state[3]!,approxRadius:approx.radius,approxField:approx.field});
    if(i<steps)state=rk4(state,dt,derivatives);
  }
  return {A,radius,period,dt,points,steps,resolution,shot:Boolean(shot),swing:(4/93)*A**2};
}
export type Orbit=ReturnType<typeof trajectory>;
export const scopeText=(A:number)=>A===0 ? 'At zero amplitude the radius is one and the field is zero.' : 'Numerical exploration. The source gives no numerical upper bound for sufficiently small amplitude.';
export const seedText=(orbit:Orbit)=>orbit.A===0?'Exact equilibrium':orbit.shot?'Initial radius and period from EXP-003 shooting':'Initial radius and period estimated from R-024. The trajectory can have a return mismatch.';
export function sample(orbit:Orbit,step:number) {return orbit.points[Math.round(step*orbit.steps/displayedSteps)]!;}
export function stageMotion(orbit:Orbit):Motion {
  return {steps:displayedSteps,framesPerSecond:24,snapshot(step) {
    const p=sample(orbit,step);
    const marks:Mark[]=[],spokes:Stroke[]=[],outer:Point[]=[];
    const center={x:300,y:140},base=94;
    for(let i=0;i<3;i++) {
      const theta=tau*i/3-Math.PI/2, dx=base*Math.cos(theta),dy=base*Math.sin(theta);
      const point={x:center.x+dx*p.radius,y:center.y+dy*p.radius,baseX:center.x+dx,baseY:center.y+dy};
      outer.push(point);marks.push({...point,name:'Outer site '+(i+1),ink:'--series-2',radius:5});
      spokes.push({ink:'--series-ref',width:1,points:[center,point]});
    }
    spokes.push({ink:'--series-2',width:2,points:[...outer,outer[0]!]});
    marks.push({...center,name:'Center site',radius:5,ink:'--series-1'});
    for(const [i,mark] of marks.entries()) {
      // A signed vertical whisker shows the internal field independently of the geometric zoom.
      const length=210*(i===3?-3:1)*p.field/Math.sqrt(12);
      spokes.push({ink:'--series-3',width:3,points:[mark,{x:mark.x,y:mark.y-length,baseX:mark.baseX,baseY:(mark.baseY ?? mark.y)-length}]});
    }
    return {marks,strokes:spokes,readout:'Time '+p.time.toFixed(5)+' · radius '+p.radius.toFixed(9)+' · mode field '+p.field.toFixed(7)};
  }};
}
