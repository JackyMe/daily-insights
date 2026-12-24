// README 是公开索引的唯一数据源。页面样式、封面和搜索逻辑保留在阅读目录.html。
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {join,relative,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../../../../',import.meta.url)));
const name='阅读目录.html', read=f=>readFileSync(f,'utf8'), md=read('README.md'), page=read(name);
const rows=[],seen=new Set();
const esc=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
function check(ok,msg){if(!ok)throw new Error(msg)}
for(const m of md.matchAll(/^\| ([^|]+?) \| ([^|]+?) \| \[([^\]]+)\]\(([^)]+)\) \| ([^|]+?) \|$/gm)){
 const [,category,topic,title,file,desc]=m;
 const kind=file.startsWith('专题/')?'专题':category==='选读'?'选读':'单篇';
 check(!seen.has(file)&&existsSync(file),'重复或缺失 '+file);
 check(!/\d{4}[-.年]/.test(file+title+topic),'用主题命名 '+file);
 check(kind==='专题'?/^专题\/[^/]+\//.test(file):file.startsWith('作品/'+category+'/'+(kind==='选读'?'':'【'+topic+'】')),'检查分类与文件名 '+file);
 const covers=page.includes('id="图-'+topic+'"')?topic:'通用';
 rows.push('<a class="entry" data-group="'+esc(category)+'" data-kind="'+kind+'" href="'+esc(file)+'"><svg aria-hidden="true" viewBox="0 0 120 84"><use href="#图-'+esc(covers)+'"/></svg><div><small>'+esc(category)+'　/　'+esc(topic)+(kind==='专题'?'　·　专题':'')+'</small><h2>'+esc(title)+'</h2><p>'+esc(desc)+'</p></div><span aria-hidden="true">↗</span></a>');
 seen.add(file);
}
check(rows.length,'找不到索引条目');
const block='<!-- 作品开始 -->\n'+rows.join('\n')+'\n<!-- 作品结束 -->';
const re=/<!-- 作品开始 -->[\s\S]*?<!-- 作品结束 -->/;
check(re.test(page),'找不到目录标记');
const result=page.replace(re,()=>block);
const all=[...walk('作品'),...walk('专题')].filter(x=>/\.(html|mp4|webm)$/i.test(x));
for(const f of all){
 check(!/^\d{4}[-.]/.test(f.split('/').at(-1)),'文件名仍使用日期 '+f);
 check(seen.has(f)||md.includes(']('+f+')')||f.includes('/资源/'),'README 缺少入口 '+f);
}
for(const f of [name,...all.filter(x=>x.endsWith('.html')),'README.md','选题库.md']){
 const s=f===name?result:read(f);
 const links=f.endsWith('.md')?s.matchAll(/\]\(([^)]+)\)/g):s.matchAll(/\bhref="([^"]+)"/g);
 for(const [,link]of links){
  if(/^(?:[a-z]+:|#|'\+)|[{}$]/i.test(link))continue;
  const path=relative('.',resolve(dirname(f),decodeURIComponent(link.split(/[?#]/)[0])));
  check(existsSync(path)&&/^(作品\/|专题\/|阅读目录\.html$|README\.md$|选题库\.md$)/.test(path),f+' 中的路径有误 '+link)
 }
}
if(process.argv.includes('--check'))check(result===page,'阅读目录未同步，请去掉 --check 生成');
else if(result!==page)writeFileSync(name,result);
console.log('已核对 '+rows.length+' 个阅读入口和 '+all.length+' 个作品文件');
