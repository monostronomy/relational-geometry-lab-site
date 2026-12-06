import {modes} from '../../lib/tokens.ts';

const sqrt=Math.sqrt;
const predictions=[1555/84816,91*sqrt(2)/1488,4643*sqrt(2)/10416,-48077*sqrt(7)/296856,-193*sqrt(7)/5208];
const expressions=['1555/84816','91√2/1488','4643√2/10416','−48077√7/296856','−193√7/5208'];
const limits=[1/8,sqrt(2)/8,sqrt(2)/8,sqrt(7)/4-.5,sqrt(7)/4-.5];
const limitNames=['1/8','√2/8','√2/8','√7/4 − 1/2','√7/4 − 1/2'];
const amplitudes=[.01,.02,.04,.08], resolutions=[128,256];
const close=(value,target)=>Number.isFinite(value) && Math.abs(value-target)<=1e-12;
const fail=message=>{throw new Error('V3 data/EXP-003.json '+message);};
const checkModes=(values,path)=>{
  if (!values || Object.keys(values).sort().join()!==modes.map(m=>m.key).sort().join()) fail(path+' expected five named modes');
};
export function frequencies(data) {
  if(data.experiment!=='EXP-003' || !Array.isArray(data.measurements) || data.measurements.length!==8) fail('measurements expected eight source rows');
  checkModes(data.predicted_half_coefficients,'predicted_half_coefficients');
  checkModes(data.half_phase_limits,'half_phase_limits');
  if (!close(data.predicted_coefficient,1555/42408)) fail('predicted_coefficient full-return shear disagrees with R-027');
  const byKey=new Map();
  for(const row of data.measurements) {
    const address=row.amplitude+'/'+row.steps_per_quarter;
    if(!amplitudes.includes(row.amplitude) || !resolutions.includes(row.steps_per_quarter) || byKey.has(address)) fail('unexpected or duplicate amplitude/resolution '+address);
    checkModes(row.half_phase_turns,address+' half_phase_turns');
    checkModes(row.half_detuning_coefficients,address+' half_detuning_coefficients');
    if (!close(row.detuning_coefficient,(row.shear_phase_turns-.25)/row.amplitude**2)) fail(address+' full shear coefficient differs from original phase');
    byKey.set(address,row);
  }
  const series=modes.map((mode,i)=>{
    const prediction=data.predicted_half_coefficients[mode.key],limit=data.half_phase_limits[mode.key];
    if (!close(prediction,predictions[i]) || !close(limit,limits[i])) fail(mode.key+' prediction or phase limit disagrees with R-033');
    const points=amplitudes.flatMap(amplitude=>resolutions.map(steps=>{
      const row=byKey.get(amplitude+'/'+steps);
      if(!row) fail('missing '+amplitude+'/'+steps);
      const phase=row.half_phase_turns[mode.key],value=row.half_detuning_coefficients[mode.key],a2=amplitude**2;
      if(!close(value,(phase-limit)/a2)) fail(mode.key+' '+amplitude+'/'+steps+' coefficient differs from half-return phase');
      return {amplitude,a2,steps,value,phase,error:Math.abs(value-prediction)};
    }));
    const [first,second]=points.filter(p=>p.steps===256);
    const extrapolated=(4*first.value-second.value)/3;
    return {...mode,expression:expressions[i],limitExpression:limitNames[i],prediction,limit,points,extrapolated,extrapolationError:Math.abs(extrapolated-prediction)};
  });
  const phaseSpread=Math.max(...amplitudes.map(a=>Math.abs(byKey.get(a+'/256').shear_phase_turns-byKey.get(a+'/128').shear_phase_turns)));
  const fullExtrapolated=(4*byKey.get('0.01/256').detuning_coefficient-byKey.get('0.02/256').detuning_coefficient)/3;
  const halfSpread=Math.max(...series.flatMap(s=>amplitudes.map(a=>Math.abs(s.points.find(p=>p.amplitude===a && p.steps===256).phase-s.points.find(p=>p.amplitude===a && p.steps===128).phase))));
  return {series,phaseSpread,halfSpread,fullExtrapolated,fullPrediction:data.predicted_coefficient};
}
// Zero sits in a separately labelled row below the smallest positive log tick.
export function logFloor(values) {
  const finite=values.filter(x=>x>0 && Number.isFinite(x));
  return finite.length ? Math.max(Number.MIN_VALUE,10**(Math.max(-323,Math.floor(Math.log10(Math.min(...finite)))-1))) : 1e-12;
}
export function frequencyRows(result) {
  const rows=[];
  const units='turns per amplitude squared';
  for(const s of result.series) {
    rows.push({layer:'prediction',label:s.name+' · half-return coefficient at zero amplitude',value:s.expression+' ≈ '+s.prediction,unit:units});
    rows.push({layer:'prediction',label:s.name+' · half-phase limit',value:s.limitExpression+' ≈ '+s.limit,unit:'turns'});
    for(const p of s.points) {
      const tag=s.name+' · A = '+p.amplitude+', A² = '+p.a2+', '+p.steps+' steps per quarter';
      rows.push({layer:'samples',label:tag,value:String(p.value),unit:units});
      rows.push({layer:'samples',label:tag+' · absolute difference from prediction',value:String(p.error),unit:units});
    }
    rows.push({layer:'extrapolation',label:s.name+' · extrapolation from A = 0.01 and 0.02 at 256 steps',value:String(s.extrapolated),unit:units});
    rows.push({layer:'extrapolation',label:s.name+' · absolute extrapolation difference',value:String(s.extrapolationError),unit:units});
  }
  rows.push({layer:'samples',label:'Maximum full-return shear phase difference between resolutions',value:String(result.phaseSpread),unit:'turns'});
  rows.push({layer:'samples',label:'Maximum half-return phase difference between resolutions across all five modes',value:String(result.halfSpread),unit:'turns'});
  rows.push({layer:'prediction',label:'Full-return shear prediction',value:String(result.fullPrediction),unit:units});
  rows.push({layer:'extrapolation',label:'Full-return shear extrapolation',value:String(result.fullExtrapolated),unit:units});
  return rows;
}
