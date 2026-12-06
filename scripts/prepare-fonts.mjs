import { prepareFonts } from './fonts.mjs';
await prepareFonts(process.cwd(), { online: true });
console.log('Five publisher webfonts are ready for the offline build.');
