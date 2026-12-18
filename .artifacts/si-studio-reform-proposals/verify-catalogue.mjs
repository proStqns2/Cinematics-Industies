import {chromium} from '@playwright/test';
import chrome from '/tmp/si-spark-b0-browser/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'node:fs/promises';
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args,headless:true});
const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('file://'+process.cwd()+'/.artifacts/si-studio-reform-proposals/propositions-visuelles.html',{waitUntil:'load'});
const result=await page.evaluate(()=>({title:document.title,sections:document.querySelectorAll('main section.section').length,cards:document.querySelectorAll('.card').length,ids:[...document.querySelectorAll('.id')].map(e=>e.textContent),nav:document.querySelectorAll('.nav a').length}));
if(result.cards!==106||result.sections!==25||result.nav!==25)throw Error('Catalogue render count does not match expected inventory: '+JSON.stringify(result));
await page.emulateMedia({reducedMotion:'reduce'});
await page.addStyleTag({content:'header{position:relative!important;top:auto!important;backdrop-filter:none!important}.nav{position:static!important}'});
await fs.mkdir('.artifacts/si-studio-reform-proposals/boards',{recursive:true});
const boardPaths=[];
for(let i=0;i<result.sections;i++){const section=page.locator(`#group-${i}`);const heading=(await section.locator('h2').textContent()).trim();const slug=heading.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');const file=`.artifacts/si-studio-reform-proposals/boards/${String(i+1).padStart(2,'0')}-${slug}.png`;await section.screenshot({path:file,animations:'disabled',timeout:30000});boardPaths.push(file)}
console.log(JSON.stringify({...result,ids:undefined,boardPaths,errors},null,2));if(errors.length)process.exitCode=1;await browser.close();
