import * as Plot from '@observablehq/plot';
export function timeTraces(document,orbit) {
  const sampled=orbit.points.filter((_,i)=>i%8===0 || i===orbit.steps);
  return [['radius','approxRadius','Radius','--series-2'],['field','approxField','Field amplitude','--series-3']].map(([value,approx,name,ink])=>{
    const svg=Plot.plot({document,className:'wave-trace',width:500,height:145,marginLeft:76,marginRight:16,marginBottom:38,marginTop:24,
      ariaLabel:name+' in model time',x:{domain:[0,orbit.period],label:'Model time',ticks:5},y:{label:name,grid:true,ticks:3,tickFormat:value==='radius'?'.6~f':'.3~f'},
      marks:[Plot.line(sampled,{x:'time',y:approx,stroke:'var('+ink+')',strokeWidth:1.5,className:'expansion'}),
        Plot.dot(sampled.filter((_,i)=>i%4===0),{x:'time',y:value,fill:'var(--text-primary)',r:1.7,className:'integration'})]});
    for(const group of svg.querySelectorAll('g[aria-label]')) group.setAttribute('role','group');
    svg.querySelector('style')?.remove();svg.removeAttribute('style');svg.setAttribute('role','img');svg.setAttribute('font-size','12');
    const cursor=document.createElementNS('http://www.w3.org/2000/svg','line');
    cursor.setAttribute('data-clock','');cursor.setAttribute('x1','76');cursor.setAttribute('x2','76');cursor.setAttribute('y1','22');cursor.setAttribute('y2','107');
    cursor.setAttribute('stroke','var(--series-ref)');cursor.setAttribute('stroke-dasharray','3 3');svg.appendChild(cursor);
    return svg;
  });
}
