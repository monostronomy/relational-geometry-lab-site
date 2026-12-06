import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import Slugger from 'github-slugger';
import remarkMath from 'remark-math';

export function walk(node, action) {
  action(node);
  for (const child of node.children ?? []) walk(child, action);
}

export function words(node) {
  return node.value ?? (node.children ?? []).map(words).join('');
}

// First ask the Markdown parser where literal examples, links and existing
// math live. Only rewrite alternate delimiters outside those source spans.
export async function prepareMarkdown(source, path) {
  const protectedRanges = [];
  const headings = new Map();
  const headingDepths = new Map();
  const slugger = new Slugger();
  const inspect = () => tree => {
    walk(tree, node => {
      if (node.type === 'heading') {
        headings.set(node.position.start.line, slugger.slug(words(node)));
        headingDepths.set(node.position.start.line,node.depth);
      }
      if (['inlineCode','code','inlineMath','math','html','definition'].includes(node.type)) {
        protectedRanges.push([node.position.start.offset,node.position.end.offset]);
      }
      if (['link','image'].includes(node.type) && node.children?.length) {
        protectedRanges.push([node.children.at(-1).position.end.offset,node.position.end.offset]);
      }
    });
    tree.children = [];
  };
  await (await createMarkdownProcessor({ syntaxHighlight: false, smartypants: false, remarkPlugins: [remarkMath, inspect] })).render(source);
  protectedRanges.sort((a,b) => a[0]-b[0]);
  let range = 0;
  let normalized = '';
  const offsets = [];
  const emit = (value, start, end) => {
    for (let i = 0; i < value.length; i++) offsets.push(start + Math.floor(i*(end-start)/value.length));
    normalized += value;
  };
  let closer = '', openingLine = 1;
  for (let i = 0; i < source.length;) {
    while (range < protectedRanges.length && protectedRanges[range][1] <= i) range++;
    const span = protectedRanges[range];
    if (!closer && span && span[0] <= i) {
      emit(source.slice(i,span[1]),i,span[1]); i = span[1]; continue;
    }
    const pair = source.slice(i,i+2);
    if (pair === '\\\\') { emit(pair,i,i+2); i+=2; continue; }
    if (!closer && (pair === '\\(' || pair === '\\[')) {
      openingLine = source.slice(0,i).split('\n').length;
      closer = pair === '\\(' ? '\\)' : '\\]';
      emit(closer === '\\)' ? '$' : '$$',i,i+2); i+=2; continue;
    }
    if (closer && source[i] === '$') throw new Error(path+':'+String(source.slice(0,i).split('\n').length)+': dollar inside alternate TeX delimiters');
    if (closer && pair === closer) {
      emit(closer === '\\)' ? '$' : '$$',i,i+2); closer=''; i+=2; continue;
    }
    emit(source[i],i,i+1); i++;
  }
  if (closer) throw new Error(path + ':' + openingLine + ': missing closing TeX delimiter ' + closer);
  offsets.push(source.length);
  return { normalized, headings, headingDepths, lineCount:source.split('\n').length, original: node => source.slice(offsets[node.position.start.offset],offsets[node.position.end.offset]) };
}
