import {readFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.svg':'image/svg+xml'};
export async function openStatic(browser,dist,path,options={}) {
  const context=await browser.newContext(options),requests=[],failures=[];
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());requests.push(url.pathname);
    if(url.origin!=='https://reader.test'){failures.push(url.origin);return route.abort();}
    const target=resolve(dist,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
    if(!target.startsWith(resolve(dist)+sep)){failures.push(url.pathname);return route.abort();}
    try{await route.fulfill({contentType:mime[extname(target)]??'application/octet-stream',body:readFileSync(target)});}
    catch{failures.push(url.pathname);await route.fulfill({status:404,body:'Missing static resource'});}
  });
  const page=await context.newPage();page.on('pageerror',e=>failures.push(e.message));
  await page.goto('https://reader.test'+path);
  return {page,context,requests,failures};
}
