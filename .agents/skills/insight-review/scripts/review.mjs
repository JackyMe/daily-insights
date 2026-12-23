import { mkdtemp, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import axe from 'axe-core';
import autocorrect from 'autocorrect-node';

if (process.argv.length !== 3) {
  console.error('Usage: node review.mjs path/to/lesson.html');
  process.exit(2);
}

const article = pathToFileURL(await realpath(process.argv[2])).href;
const output = await mkdtemp(join(tmpdir(), 'insight-review-'));
console.log('检查材料目录', output);
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: 'chrome' });
const problems = new Set();
const review = new Set();

// Collect the reading order from rendered text, excluding hidden answers and inline image data.
function readPage() {
  const missing = [];
  const notes = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) missing.push('页面横向溢出');
  const ids = new Set();
  for (const node of document.querySelectorAll('[id]')) {
    if (ids.has(node.id)) missing.push('重复 ID #' + node.id);
    ids.add(node.id);
  }
  const links = new Set();
  for (const link of document.links) {
    const href = link.getAttribute('href');
    if (href?.startsWith('#') && href.length > 1) {
      const id = decodeURIComponent(href.slice(1));
      if (!ids.has(id) && !document.getElementsByName(id).length) missing.push('缺少锚点 ' + href);
    } else if (/^https?:/.test(link.protocol)) {
      links.add(link.href);
    }
  }
  for (const [index, img] of [...document.images].entries()) {
    if (img.getClientRects().length && !img.naturalWidth) missing.push('图片加载失败 #' + (index + 1));
  }
  const paragraphs = [];
  for (const node of document.querySelectorAll('h1,h2,h3,p,blockquote,li,legend,figcaption,summary')) {
    if (!node.getClientRects().length) continue;
    const text = node.innerText.trim();
    if (!text) continue;
    const style = getComputedStyle(node);
    const length = text.replace(/\s/g, '').length;
    if (node.matches('p,li') && length >= 35) {
      const size = parseFloat(style.fontSize);
      if (size < 16 || parseFloat(style.lineHeight) / size < 1.45) {
        notes.push('复看字号或行距 ' + text.slice(0, 28));
      }
      if (node.clientWidth / size > 46) notes.push('复看行长 ' + text.slice(0, 28));
    }
    if (node.matches('p,h1,h2,h3,legend') && node.clientWidth &&
        node.scrollWidth > node.clientWidth + 2 && ['hidden','clip'].includes(style.overflowX)) {
      notes.push('疑似裁字 ' + text.slice(0, 28));
    }
    if (!node.querySelector('p,li,blockquote')) {
      const prose = node.cloneNode(true);
      for (const item of prose.querySelectorAll('a,code,kbd,samp,math,ruby,sup,sub,[hidden]')) {
        item.replaceWith('\n');
      }
      paragraphs.push(...prose.textContent.split('\n').map(part => part.trim()).filter(Boolean));
    }
  }
  return { missing, notes, paragraphs, links: [...links], text: document.body.innerText };
}

async function inspect(width, height) {
  const context = await browser.newContext({
    viewport: { width, height }, reducedMotion: 'reduce', offline: true,
  });
  const page = await context.newPage();
  const report = message => problems.add(width + 'px ' + message);
  page.on('pageerror', error => report('脚本异常 ' + error.message.slice(0, 180)));
  page.on('requestfailed', request => {
    if (/^https?:/.test(request.url())) review.add('离线缺少外部资源 ' + request.url().split('?')[0]);
    if (request.url().startsWith('file:')) report('本地请求失败 ' + request.url());
  });
  await page.goto(article, { waitUntil: 'load', timeout: 20000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const img of document.images) {
      if (img.getClientRects().length) img.loading = 'eager';
    }
    await Promise.allSettled([...document.images].filter(img => img.currentSrc || img.src).map(img => img.decode()));
  });
  const data = await page.evaluate(readPage);
  data.missing.forEach(report);
  for (const note of data.notes) review.add(width + 'px ' + note);
  await page.screenshot({ path: join(output, width + '.png'), fullPage: true, animations: 'disabled' });
  if (width === 390) {
    await writeFile(join(output, '正文.txt'), data.text);
    await writeFile(join(output, '链接.txt'), data.links.join('\n'));
    for (const line of data.paragraphs) {
      const suggestion = autocorrect.format(line);
      const clean = text => text.replace(/([。？！]) +/gu, '$1');
      if (clean(suggestion) !== clean(line)) review.add('混排建议 ' + line + '\n可比较　 ' + suggestion);
      if (/([\u3400-\u9fff])\1{2,}/u.test(line)) review.add('重字待确认 ' + line);
    }
    console.log('初始页面可见字符约', data.text.replace(/\s/g, '').length, '外部链接', data.links.length);
  }
  await page.addScriptTag({ content: axe.source });
  const issues = await page.evaluate(async () => {
    const results = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] },
      resultTypes: ['violations', 'incomplete'],
    });
    const violations = results.violations.flatMap(rule => rule.nodes.map(node =>
      [rule.id, node.target.join(' '), node.failureSummary].join(' ')));
    const uncertain = results.incomplete.map(rule => {
      const targets = rule.nodes.map(node => node.target.join(' '));
      return rule.id + ' (' + targets.length + ') ' + targets.join(', ');
    });
    return { violations, uncertain };
  });
  issues.violations.forEach(report);
  for (const item of issues.uncertain) review.add(width + 'px 需目视核对 ' + item);
  await context.close();
}

try {
  for (const [width, height] of [[1360, 900], [390, 844], [320, 700]]) {
    await inspect(width, height);
  }
} finally {
  await browser.close();
}
await writeFile(join(output, '待复核.txt'), [...problems, ...review].join('\n\n'));
console.log('需排查', problems.size, '待编辑复核', review.size);
for (const issue of [...problems].slice(0, 10)) console.log(issue);
if (problems.size) process.exitCode = 1;
