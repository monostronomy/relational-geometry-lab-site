import * as Plot from '@observablehq/plot';
import {parseHTML} from 'linkedom';
import {logFloor} from './series.mjs';

function diagram(title,description,options) {
  const {document}=parseHTML('<html></html>');
  const svg=Plot.plot({document,className:'frequency-chart',width:540,height:210,marginLeft:64,marginRight:20,marginBottom:40,marginTop:28,
    style:{fontSize:'13px'},ariaLabel:title,ariaDescription:description,...options});
  svg.querySelector('style')?.remove();svg.removeAttribute('style');
  for(const mark of svg.querySelectorAll('line[aria-label],path[aria-label],circle[aria-label],text[aria-label]')) mark.setAttribute('role','img');
  svg.setAttribute('font-size','13');svg.setAttribute('role','img');
  return svg.outerHTML;
}
const ink=s=>'var('+s.token+')';
const symbol=s=>s.shape==='triangle-down' ? 'triangle' : s.shape;
const rotate=s=>s.shape==='triangle-down' ? 180 : 0;
const text=p=>p.steps+' steps per quarter · A = '+p.amplitude+' · '+p.value;
export function coefficientChart(s) {
  const last=s.points.find(p=>p.amplitude===.01 && p.steps===256);
  const values=[s.prediction,s.extrapolated,...s.points.map(p=>p.value)];
  const dy=(Math.max(...values)-Math.min(...values))*.16 || .01;
  return diagram(s.name+' half-return coefficient',s.expression+' predicted. Eight measured samples at four amplitudes and two integration resolutions.',{
    x:{label:'Amplitude squared (A²)',domain:[-.0003,.0068],ticks:[0,.002,.004,.006]},
    y:{label:'Half-return coefficient',grid:true,domain:[Math.min(...values)-dy,Math.max(...values)+dy],ticks:4,tickFormat:'.5~f'},
    marks:[
      Plot.ruleY([s.prediction],{stroke:ink(s),strokeWidth:1.5,className:'analytic-line',ariaLabel:()=>'Derived prediction'}),
      Plot.line([{a2:0,value:s.extrapolated},last],{x:'a2',y:'value',stroke:ink(s),strokeWidth:1,className:'extrapolation-line',ariaLabel:()=>'Extrapolation to zero amplitude'}),
      Plot.dot([{a2:0,value:s.prediction}],{x:'a2',y:'value',symbol:symbol(s),rotate:rotate(s),r:5,stroke:ink(s),fill:'var(--figure-bg)',ariaLabel:()=>'Predicted at zero'}),
      ...[128,256].map(steps=>Plot.dot(s.points.filter(p=>p.steps===steps),{x:'a2',y:'value',symbol:symbol(s),rotate:rotate(s),
        r:steps===128?6:3,stroke:ink(s),strokeWidth:1.5,fill:steps===128?'none':ink(s),title:text,className:'samples-'+steps,ariaLabel:()=>'Measured '+steps})),
      Plot.dot([{a2:0,value:s.extrapolated}],{x:'a2',y:'value',symbol:'diamond',r:3.2,stroke:'var(--text-primary)',fill:'var(--figure-bg)',title:()=> 'Extrapolation: '+s.extrapolated,ariaLabel:()=>'Extrapolated at zero'})
    ]});
}
export function errorChart(series) {
  const values=series.flatMap(s=>[s.extrapolationError,...s.points.map(p=>p.error)]);
  const floor=logFloor(values),hasZero=values.includes(0);
  const marks=series.flatMap(s=>[
    ...[128,256].map(steps=>Plot.dot(s.points.filter(p=>p.steps===steps),{x:'a2',y:p=>p.error||floor,symbol:symbol(s),rotate:rotate(s),r:steps===128?5.5:2.8,
      fill:steps===128?'none':ink(s),stroke:ink(s),ariaLabel:()=>s.name+' '+steps+' measured absolute differences',title:p=>s.name+' · '+p.steps+' steps · '+p.error})),
    Plot.dot([s],{x:()=>0,y:d=>d.extrapolationError||floor,symbol:symbol(s),rotate:rotate(s),r:4,fill:'var(--figure-bg)',stroke:ink(s),title:()=>s.name+' · extrapolation difference '+s.extrapolationError,ariaLabel:()=>s.name+' extrapolated error'})
  ]);
  if(hasZero)marks.push(Plot.ruleY([floor],{stroke:'var(--series-ref)',strokeDasharray:'3 3',ariaLabel:()=>'Exact zero displayed separately'}));
  return diagram('Absolute coefficient difference, logarithmic scale','Measured and extrapolated differences for each of the five named modes.',{
    height:290,x:{label:'Amplitude squared (A²)',domain:[-.0003,.0068],ticks:[0,.002,.004,.006]},y:{type:'log',grid:true,label:'Absolute coefficient difference',ticks:5,
      ...(hasZero?{tickFormat:v=>v===floor?'0 (exact)':v.toExponential(0)}:{})},marks});
}
export function limitChart(series) {
  const groups=Array.from(Map.groupBy(series,s=>s.limit),([limit,items])=>({limit,names:items.map(s=>s.name).join(' + '),exact:items[0].limitExpression}));
  return diagram('Shared half-phase limits','Three distinct phase values represent the five modes at zero amplitude.',{height:170,marginLeft:10,marginRight:10,
    x:{axis:null,domain:[0,1]},y:{axis:null,domain:groups.map(g=>g.names)},marks:[
      Plot.ruleY(groups,{y:'names',x1:0,x2:.09,stroke:'var(--series-ref)',ariaLabel:()=>'Three limits'}),
      Plot.text(groups,{x:.12,y:'names',text:g=>g.exact+' turns · '+g.names,textAnchor:'start',fill:'var(--text-primary)',ariaLabel:()=>'Shared mode names'})]});
}
