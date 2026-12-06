import { canvasPalette } from '../../lib/tokens.ts';
import { position, stageWidth, stageHeight, type Motion } from '../../lib/stage.ts';

export function mountStage(host:HTMLElement, initial:Motion, onChange?: (step:number,gain:number)=>void) {
  const get = <T extends HTMLElement>(selector:string) => {
    const found = host.querySelector<T>(selector);
    if (!found) throw new Error(host.id+' missing '+selector);
    return found;
  };
  const canvas=get<HTMLCanvasElement>('canvas'), still=host.querySelector<SVGElement>('[data-still]')!;
  const context=canvas.getContext('2d');
  if (!context) return;
  const ctx=context;
  const controls=get('[data-transport]'), play=get<HTMLButtonElement>('[data-play]'), single=get<HTMLButtonElement>('[data-step-once]');
  const scrub=get<HTMLInputElement>('[data-scrub]'), readout=get('[data-stage-readout]'), hud=get('[data-gain]');
  const scale=host.querySelector<HTMLButtonElement>('[data-scale]');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const nominal=Number(host.dataset.magnification);
  let model=initial, step=0, gain=nominal, animation=0, running=false, visible=false, previous=0, remainder=0;
  scrub.max=String(model.steps);
  function draw() {
    const box=canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const width=Math.round(box.width*devicePixelRatio), height=Math.round(box.height*devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width=width; canvas.height=height; }
    const palette=canvasPalette(host), frame=model.snapshot(step);
    ctx.setTransform(width/stageWidth,0,0,height/stageHeight,0,0);
    ctx.fillStyle=palette['--figure-bg']; ctx.fillRect(0,0,stageWidth,stageHeight);
    for (const line of frame.strokes) {
      ctx.beginPath(); ctx.strokeStyle=palette[line.ink]; ctx.lineWidth=line.width ?? 2; ctx.setLineDash(line.dashed ? [5,4] : []);
      line.points.forEach((point,index)=>{const [x,y]=position(point,gain); if(index) ctx.lineTo(x,y); else ctx.moveTo(x,y);});
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const mark of frame.marks) {
      const [x,y]=position(mark,gain); ctx.beginPath();ctx.arc(x,y,mark.radius,0,2*Math.PI);
      ctx.strokeStyle=palette[mark.ink];ctx.fillStyle=mark.hollow ? palette['--figure-bg'] : palette[mark.ink];
      ctx.lineWidth=1.5;ctx.fill();ctx.stroke();
    }
    host.dataset.step=String(step);host.dataset.gain=String(gain);
    scrub.value=String(step);scrub.setAttribute('aria-valuetext',frame.readout);
    readout.textContent=frame.readout;hud.textContent='Displacement ×'+gain;
    scale?.setAttribute('aria-pressed',String(gain===1));
    onChange?.(step,gain);
  }
  function pause() {
    const wasRunning=running;
    running=false;readout.setAttribute('aria-live',document.activeElement===scrub?'off':'polite');cancelAnimationFrame(animation);play.textContent='Play';host.dataset.playing='false';
    if(wasRunning)onChange?.(step,gain);
  }
  function frame(now:number) {
    if (!running) return;
    remainder+=Math.min(100,Math.max(0,now-previous))*model.framesPerSecond/1000;previous=now;
    const increment=Math.floor(remainder);
    if (increment) {remainder-=increment;step=Math.min(model.steps,step+increment);draw();}
    if (step===model.steps) pause(); else animation=requestAnimationFrame(frame);
  }
  play.addEventListener('click',()=>{
    if (running) {pause();return;}
    if (reduced.matches || !visible || document.hidden) return;
    if (step===model.steps) {step=0;draw();}
    previous=performance.now();remainder=0;running=true;readout.setAttribute('aria-live','off');play.textContent='Pause';host.dataset.playing='true';animation=requestAnimationFrame(frame);
  });
  single.addEventListener('click',()=>{pause();step=Math.min(model.steps,step+1);draw();});
  scrub.addEventListener('focus',()=>readout.setAttribute('aria-live','off'));
  scrub.addEventListener('blur',()=>readout.setAttribute('aria-live',running?'off':'polite'));
  scrub.addEventListener('input',()=>{pause();step=Number(scrub.value);draw();});
  get('[data-reset]').addEventListener('click',()=>{pause();step=0;gain=nominal;draw();});
  scale?.addEventListener('click',()=>{gain=gain===1 ? nominal : 1;draw();});
  const preference=()=>{pause();play.disabled=reduced.matches;single.disabled=reduced.matches;get('[data-reduced]').hidden=!reduced.matches;};
  preference();reduced.addEventListener('change',preference);
  new IntersectionObserver(([entry])=>{visible=Boolean(entry?.isIntersecting);if (!visible) pause();}).observe(host);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-base','data-accent']});
  const resize=new ResizeObserver(draw);
  try {resize.observe(canvas,{box:'device-pixel-content-box'});} catch {resize.observe(canvas);}
  function watchDensity() {
    matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',()=>{draw();watchDensity();},{once:true});
  }
  watchDensity();
  canvas.hidden=false;still.setAttribute('hidden','');controls.hidden=false;draw();
  return { update(next:Motion) {pause();model=next;step=0;scrub.max=String(next.steps);draw();},
    seek(index:number,magnification=gain) {pause();step=Math.max(0,Math.min(model.steps,Math.round(index)));gain=magnification===1?1:nominal;draw();} };
}
