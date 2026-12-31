// 离线操作目录。使用独立浏览器上下文，不改读者的清单。
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
process.chdir(fileURLToPath(new URL('../../../../',import.meta.url)));
const home = pathToFileURL(resolve('阅读目录.html')).href;
const {rows,topics} = JSON.parse(readFileSync('阅读目录.html','utf8').match(/id="library">([^<]+)<\/script>/)[1]);
// 从题库原文独立取出链接。生成器即便把整条出处或附注删掉，检查也不能跟着漏掉。
const source=readFileSync('选题库.md','utf8');
const bank=new Map(source.split('\n').filter(l=>/^\| [A-Z]\d+ \|/.test(l)).map(l=>{
 const [,id,,note]=l.split('|').map(p=>p.trim());
 const extra=[...note.matchAll(/\[([^\]]+)\]\(#([^)]+)\)/g)].map(([,label,name])=>{
  const block=source.split('<a id="'+name+'"></a>')[1].split(/<a id=|^#{1,3} /m)[0];
  return {label,block};
 });
 const links=[note,...extra.map(e=>e.block)].flatMap(block=>[...block.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)]
  .filter(([,label,url])=>!url.startsWith('https://jackyme.github.io/daily-insights/')).map(([,label,url])=>[label,url]));
 return [id,{extra,links}];
}));
assert.deepEqual(topics.map(t=>t.id),[...bank.keys()]);
const browser = await chromium.launch(process.env.CHROME_PATH
  ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
try {
  for(const [width,height] of [[1280,720],[390,844],[320,700]]){
    const page = await browser.newPage({offline:true,viewport:{width,height}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    const visible=()=>page.locator('#shelf article:visible').count();
    const click=selector=>page.locator(selector).first().click();
    const side=async selector=>{
      if(await page.isVisible('#menu'))await click('#menu');
      await click('#rail '+selector);
    };
    await page.goto(home);
    for (const mode of ['#byKind','#byField']){
      await click(mode);
      const initial=await visible();
      assert(initial>0&&initial<=rows.length);
      await click('#fold');
      assert.equal(await visible(),0);
      await click('#fold');
      await click('#shelf .toggle');
      const count=await visible();
      assert(count<initial);
      await page.reload();
      assert.equal(await visible(),count);
      await click('#shelf .toggle');
      assert.equal(await visible(),initial);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    await click('#rich');
    await click('#brief');
    await click('#byKind');
    for (const r of rows.filter(r=>r.kind==="专题").slice(0,4)){
      const scope=page.locator('#shelf');
      const destinations=await scope.locator('[data-read]').evaluateAll(links=>links.map(a=>a.dataset.read));
      assert(destinations.includes(r.file),r.title);
    }
    for(const series of rows.filter(r=>r.kind==='专题')){
      const entries=series.links.filter(r=>r.kind==='章节'||r.kind==='研读实验');
      if(!entries.length)continue;
      await click('#shelf [data-open="'+series.file+'"]');
      assert.equal(await page.locator('#dialog article').count(),entries.length);
      const last=entries.at(-1);
      await click('#dialog a[data-read="'+last.file+'"]');
      await page.waitForURL(url=>decodeURIComponent(url.pathname).endsWith(last.file));
      await click('header a[href*="阅读目录"]');
      await page.waitForSelector('#dialog[open]');
      assert.equal(await page.locator('#dialog article').count(),entries.length);
      await click('#close');
    }
    await page.fill('#q','NAT 和路由器');
    assert.equal(await visible(),1);
    await click('.mainLink');
    await page.waitForURL(/02-.*html$/);
    await click('header a[href*="阅读目录"]');
    await page.waitForSelector('#q');
    assert.equal(await page.inputValue('#q'),'NAT 和路由器');
    await click('#clear');
    await side('[data-field="自然与科学"]');
    await page.fill('#q','候鸟');
    assert.equal(await visible(),1);
    await click('#shelf [data-mark="saved"]');
    await click('#shelf [data-mark="done"]');
    await click('.mainLink');
    await page.waitForSelector('a[href*="阅读目录"]');
    await page.goBack();
    await page.waitForSelector('#q');
    assert.equal(await page.inputValue('#q'),'候鸟');
    assert.equal(await page.locator('#rail [aria-pressed="true"]').getAttribute('data-field'),'自然与科学');
    for (const list of ['稍后读','已读']){
      await side('[data-group="'+list+'"]');
      assert.equal(await visible(),1);
    }
    await click('#home');
    await page.fill('#q','配色');
    assert.match(await page.innerText('#shelf'),/审美/);
    await click('#bank');
    await page.fill('#q',topics[0].id);
    assert((await page.innerText('#shelf')).includes(topics[0].title));
    for(const t of topics){
      const {extra,links}=bank.get(t.id);
      if(!links.length&&!extra.length&&!t.jumps)continue;
      await page.fill('#q',t.id);
      const card=page.locator('#shelf .idea').filter({has:page.locator('code',{hasText:t.id})}).first();
      if(t.text)assert.equal(await card.locator('div > p').first().textContent(),t.text);
      assert.equal(await card.locator('details').count(),extra.length);
      for(const [i,{label}] of extra.entries()){
        const d=card.locator('details').nth(i);
        assert.equal(await d.locator('summary').textContent(),label);
        await d.locator('summary').press('Enter');
        assert(await d.locator('p').first().isVisible());
      }
      assert.deepEqual(await card.locator('a.sourceLink').evaluateAll(as=>as.map(a=>[a.textContent,a.getAttribute('href')])),links,t.id);
      assert.equal(await card.locator('a[data-read]').count(),t.file?1:0);
      for(const j of t.jumps||[])assert.equal(await card.locator('a').filter({hasText:j.title}).getAttribute('href'),j.file);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,t.id+' 横向溢出');
    }
    const example=topics.find(t=>t.extra?.[0]?.heading);
    if(example){
      await page.fill('#q',example.extra[0].heading);
      assert(await page.locator('#shelf details[open]').filter({hasText:example.extra[0].heading}).first().isVisible());
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width+'px 目录分区、章节、返回、阅读标记与选题检索通过');
  }
} finally {
  await browser.close();
}
