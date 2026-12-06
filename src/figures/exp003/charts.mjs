import * as Plot from '@observablehq/plot';
import {parseHTML} from 'linkedom';
import {logFloor} from './series.mjs';

function diagram(title,description,options) {
  const {document}=parseHTML('<html></html>');
  const svg=Plot.plot({document,className:'frequency-chart',width:540,height:210,marginLeft:138,marginRight:20,marginBottom:40,marginTop:28,
    style:{fontSize:'13px'},ariaLabel:title,ariaDescription:description,...options});
  svg.querySelector('style')?.remove();svg.removeAttribute('style');
  for(const group of svg.querySelectorAll('g')) group.setAttribute('aria-hidden','true');
  const axisLabel=svg.querySelector('g[aria-label="x-axis label"] text');
  if(axisLabel)axisLabel.setAttribute('dy','-0.35em');
  svg.setAttribute('font-size','13');svg.setAttribute('role','img');
  return svg.outerHTML;
}
const ink=s=>'var('+s.token+')';
const symbol=s=>s.shape==='triangle-down' ? 'triangle' : s.shape;
const rotate=s=>s.shape==='triangle-down' ? 180 : 0;
const text=p=>p.steps+' steps per quarter · A = '+p.amplitude+' · '+p.value;
export function coefficientChart(s, detail=false) {
  const fit=s.points.filter(p=>p.amplitude<=.02 && p.steps===256);
  const shown=detail?s.points.filter(p=>p.amplitude<=.02):s.points;
  const values=[s.prediction,s.extrapolated,...shown.map(p=>p.value)];
  const dy=(Math.max(...values)-Math.min(...values))*.16 || .01;
  return diagram(s.name+' half-return coefficient'+(detail?' at small amplitudes':''),s.expression+' predicted. '+(detail?'Four samples at A = 0.01 and 0.02, at 128 and 256 steps per quarter.':'Eight measured samples at four amplitudes and two integration resolutions.'),{
    x:{label:'Amplitude squared (A²)',domain:detail?[-.000025,.00043]:[-.0003,.0068],ticks:detail?[0,.0002,.0004]:[0,.002,.004,.006]},
    y:{label:'Half-return coefficient',grid:true,domain:[Math.min(...values)-dy,Math.max(...values)+dy],ticks:3},
    marks:[
      Plot.ruleY([s.prediction],{stroke:ink(s),strokeWidth:1.5,className:'analytic-line',ariaLabel:()=>'Derived prediction'}),
      Plot.line([{a2:0,value:s.extrapolated},...fit],{x:'a2',y:'value',stroke:ink(s),strokeWidth:1,className:'extrapolation-line',ariaLabel:()=>'Extrapolation to zero amplitude'}),
      Plot.dot([{a2:0,value:s.prediction}],{x:'a2',y:'value',symbol:symbol(s),rotate:rotate(s),r:5,className:'prediction-zero',stroke:ink(s),fill:'var(--figure-bg)',ariaLabel:()=>'Predicted at zero'}),
      ...[128,256].map(steps=>Plot.dot(shown.filter(p=>p.steps===steps),{x:'a2',y:'value',symbol:symbol(s),rotate:rotate(s),
        r:steps===128?6:3,stroke:ink(s),strokeWidth:1.5,fill:steps===128?'none':ink(s),title:text,className:'samples-'+steps,ariaLabel:()=>'Measured '+steps})),
      Plot.dot([{a2:0,value:s.extrapolated}],{x:'a2',y:'value',symbol:'cross',r:3.8,className:'extrapolated-zero',stroke:'var(--text-primary)',fill:'var(--figure-bg)',title:()=> 'Extrapolation: '+s.extrapolated,ariaLabel:()=>'Extrapolated at zero'})
    ]});
}
export function errorChart(series) {
  const values=series.flatMap(s=>[s.extrapolationError,...s.points.map(p=>p.error)]);
  const floor=logFloor(values),hasZero=values.includes(0);
  const positive=values.filter(v=>v>0);
  const lo=Math.floor(Math.log10(Math.min(...positive))),hi=Math.ceil(Math.log10(Math.max(...positive)));
  const ticks=positive.length?Array.from({length:hi-lo+1},(_,i)=>10**(lo+i)).filter((_,i)=>i%Math.max(1,Math.ceil((hi-lo)/4))===0):[];
  if(hasZero && !ticks.includes(floor))ticks.unshift(floor);
  if(positive.length && !ticks.includes(10**hi))ticks.push(10**hi);
  const domain=positive.length?[hasZero?Math.max(Number.MIN_VALUE,floor/3):10**lo,10**hi]:[floor/3,floor*10];
  if(domain[0]===domain[1])domain[1]*=10;
  const marks=series.flatMap(s=>[
    ...[128,256].map(steps=>Plot.dot(s.points.filter(p=>p.steps===steps),{x:'amplitude',y:p=>p.error||floor,className:'errors-'+s.key+'-'+steps,symbol:symbol(s),rotate:rotate(s),r:steps===128?5.5:2.8,
      fill:steps===128?'none':ink(s),stroke:ink(s),ariaLabel:()=>s.name+' '+steps+' measured absolute differences',title:p=>s.name+' · '+p.steps+' steps · '+p.error})),
    Plot.dot([s],{x:()=>0,y:d=>d.extrapolationError||floor,className:'error-zero-'+s.key,symbol:'cross',r:4,fill:'var(--figure-bg)',stroke:ink(s),title:()=>s.name+' · extrapolation difference '+s.extrapolationError,ariaLabel:()=>s.name+' extrapolated error'})
  ]);
  if(hasZero)marks.push(Plot.ruleY([floor],{stroke:'var(--series-ref)',strokeDasharray:'3 3',ariaLabel:()=>'Exact zero displayed separately'}));
  return diagram('Absolute coefficient difference, logarithmic scale','Measured and extrapolated differences for each of the five named modes.',{
    height:290,x:{label:'Amplitude (A)',domain:[-.004,.085],ticks:[0,.02,.04,.06,.08]},y:{type:'log',domain,grid:true,label:'Absolute coefficient difference',ticks,tickFormat:v=>hasZero && v===floor?'0 (exact)':v.toExponential(0)},marks});
}
export function limitChart(series) {
  const groups=Array.from(Map.groupBy(series,s=>s.limit),([limit,items])=>({limit,names:items.map(s=>s.name).join(' + '),exact:items[0].limitExpression}));
  return diagram('Shared half-phase limits: '+groups.map(g=>g.exact+' turns for '+g.names).join('; '),'Three distinct phase values represent the five modes at zero amplitude.',{height:170,marginLeft:10,marginRight:10,
    x:{axis:null,domain:[0,1]},y:{axis:null,domain:groups.map(g=>g.names)},marks:[
      Plot.ruleY(groups,{y:'names',x1:0,x2:.09,stroke:'var(--series-ref)',ariaLabel:()=>'Three limits'}),
      Plot.text(groups,{x:.12,y:'names',text:g=>g.exact+' turns · '+g.names,textAnchor:'start',fill:'var(--text-primary)',ariaLabel:()=>'Shared mode names'})]});
}
