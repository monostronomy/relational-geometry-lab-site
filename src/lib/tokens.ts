export const modes = [
  { key:'shear', name:'Shear', token:'--series-1', shape:'circle' },
  { key:'breathing', name:'Breathing', token:'--series-2', shape:'square' },
  { key:'centroid_shift', name:'Centroid shift', token:'--series-3', shape:'triangle' },
  { key:'parallel_field', name:'Parallel field', token:'--series-4', shape:'diamond' },
  { key:'perpendicular_field', name:'Perpendicular field', token:'--series-5', shape:'triangle-down' },
] as const;
export type Ink = (typeof modes)[number]['token'] | '--series-ref' | '--text-primary';
export function canvasPalette(element: Element) {
  const style = getComputedStyle(element);
  return Object.fromEntries([...modes.map(mode=>mode.token),'--series-ref','--text-primary','--figure-bg']
    .map(token=>[token,style.getPropertyValue(token).trim()])) as Record<Ink | '--figure-bg',string>;
}
