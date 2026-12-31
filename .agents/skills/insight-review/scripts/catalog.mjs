// README 是公开索引的唯一数据源。页面样式、封面和搜索逻辑保留在阅读目录.html。
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {join,relative,resolve,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../../../../',import.meta.url)));
const name='阅读目录.html', read=f=>readFileSync(f,'utf8'), page=read(name);
const routes=JSON.parse(read('.github/site/routes.json'));
const paths=new Map(Object.entries(routes).map(([f,[url]])=>[url,f]));
// GitHub 上的标题直接进入网页。离线目录仍指向同一篇的本机文件。
const localLinks=text=>text.replace(/https:\/\/jackyme\.github\.io\/daily-insights\/([a-z0-9/-]+\.html)/g,(_,url)=>{
 check(paths.has(url),'未登记的在线网址 '+url);
 return paths.get(url);
});
const md=localLinks(read('README.md'));
const rows=[],seen=new Set(),series=new Map();
const esc=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const walk=d=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
function check(ok,msg){if(!ok)throw new Error(msg)}
// 从正式文章小标题、题库和专题章纲补全查找线索，不把备选题当作已刊作品。
const source = localLinks(read('选题库.md'));
// 索引与网页共用原文。把每段的链接起点、长度和去向留给网页渲染。
function passage(body){
 const refs=[];
 let text='',start=0;
 body=body.replaceAll('**','').replace(/^[\s·]+|[\s·]+$/g,'');
 for(const m of body.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)){
  text+=body.slice(start,m.index);
  refs.push([text.length,m[1].length,m[2]]);
  text+=m[1];
  start=m.index+m[0].length;
 }
 text+=body.slice(start);
 check(!text.includes(']('),'选题里有未识别的链接 '+text);
 return {text,...(refs.length?{refs}:{})};
}
const topics = [];
let field='';
for(const line of source.split('\n')){
 if(/^#{2,3} /.test(line))field=line.replace(/^#+ /,'').split(' · ')[0];
 const row=line.match(/^\| ([A-Z]\d+) \| (.*?) \| (.*?) \| (.*?) \|$/);
 if(!row)continue;
 const [,id,title,note]=row,extra=[],jumps=[];
 let file;
 const body=note.replace(/\[([^\]]+)\]\(((?:作品|专题)\/[^)]+)\)/g,(_,label,f)=>{
  if(f.includes('#'))jumps.push({title:label,file:f});
  else file=f;
  return '';
 }).replace(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g,(_,label,anchor)=>{
  // 表格里的附注就在本条下展开。离线读者不必跳到另一份 Markdown 文件找位置。
  const section=source.split('<a id="'+anchor+'"></a>')[1]?.split(/<a id=|^#{1,3} /m)[0].trim();
  check(section?.startsWith('**'+id+'　'),'选题附注缺失或编号不符 '+id);
  const [heading,...paragraphs]=section.split(/\n\s*\n/);
  extra.push({label,heading:heading.replaceAll('**','').slice(id.length).trim(),parts:paragraphs.map(passage)});
  return '';
 });
 topics.push({id,field,title,file,...passage(body),...(extra.length?{extra}:{}),...(jumps.length?{jumps}:{})});
}
check(topics.length&&new Set(topics.map(t=>t.id)).size===topics.length,'检查选题编号是否重复或缺失');
const keywords={
 '集体决策':'灯塔 山谷 夜车 电影 伯灵顿 投票 选举 选票 计票 多数 孔多塞 放映社',
 '心理学':'回忆 记忆 错觉 目击者 认知偏差',
 '天文':'冬至 天文学 日出 黄昏 香港 地球 昼长',
 '版画':'美术 浮世绘 浮世絵 北斋 北齋 日本 浪花 神奈川沖浪裏 富士山 木刻 木版画 大英博物馆 大都会 Hokusai Great Wave JP10',
 '视觉设计':'UI UX 界面 美学 色彩 颜色 搭配 配色 构图 海报',
 '动物行为':'生物 鸟类 迁徙 导航 椋鸟 科学',
 '货币银行':'银行 贷款 借钱 放款 存款 货币 金融 财经',
 '建筑力学':'力学 建筑 拱顶 拱桥 结构 受力 承重',
 '逻辑与判断':'思维 逻辑 认知 推理 举一反三 学习',
 '人工智能':'AI 大语言模型 LLM',
};
function entry(title,file,kind,category,topic,desc,stage=''){
 const cover=page.includes('id="图-'+topic+'"')?topic:'通用';
 const extra=topics.filter(t=>t.file===file).map(t=>[t.id,t.title,t.text].join(' ')).join(' ');
 check(/^(?:作品|专题)\//.test(file)&&!file.split('/').includes('..')&&existsSync(file),'只索引已登记的公开文件 '+file);
 const raw=file.endsWith('.html')?read(file):'';
 const headings=raw?Array.from(raw.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi),
   m=>m[1].replace(/<[^>]+>/g,'').trim()).join(' ').slice(0,1800):'';
 const body=raw.replace(/<(script|style|svg|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 const passages=['单篇','章节','研读实验'].includes(kind)?Array.from(body.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi),m=>m[1].replace(/<[^>]*>/g,'').trim()).join(' ').slice(0,18000):'';
 return {title,file,kind,category,topic,desc,cover,stage,body:passages,keys:[keywords[topic]||'',extra,headings].join(' ')};
}

for(const m of md.matchAll(/^\| ([^|]+?) \| ([^|]+?) \| \[([^\]]+)\]\(([^)]+)\) \| (?:([^|]+?) \| )?([^|]+?) \|$/gm)){
 const [,category,topic,title,file,stage,desc]=m;
 const kind=file.startsWith('专题/')?'专题':category==='选读'?'选读':'单篇';
 if(kind==='专题'){
  const folder=dirname(file);
  check(stage?.trim()&&!series.has(folder),'专题进度为空或存在两个总入口 '+folder);
  series.set(folder,file);
 }else check(!stage,'单篇和选读按四列登记 '+file);
 check(!seen.has(file)&&existsSync(file),'重复或缺失 '+file);
 check(!/^(?:【[^】]+】)?\d{4}[-.年]\d{1,2}[-.月]\d{1,2}/.test(file.split('/').at(-1)),'勿以发布日期命名 '+file);
 check(kind==='专题'?/^专题\/[^/]+\//.test(file):file.startsWith('作品/'+category+'/'+(kind==='选读'?'':'【'+topic+'】')),'检查分类与文件名 '+file);
 rows.push(entry(title,file,kind,category,topic,desc,stage));
 seen.add(file);
}
check(rows.length,'找不到索引条目');
// 从已确认的专题反查索引。若只遍历成品，尚未发布第一章的专题会从检查中消失。
const line=source.split('\n').find(l=>l.startsWith('**长期专题**'));
const registered=new Set(Array.from((line||'').matchAll(/\]\((专题\/[^)]+)\)/g),m=>m[1]));
check(registered.size,'选题库缺少长期专题入口');
for(const f of registered)check(series.get(dirname(f))===f,'选题库已列出，阅读目录缺少专题入口 '+f);
for(const f of series.values())check(registered.has(f),'选题库缺少专题入口 '+f);
for(const dir of readdirSync('专题',{withFileTypes:true})){
 if(dir.isDirectory()&&!dir.name.startsWith('.'))check(series.has(join('专题',dir.name)),'专题文件夹没有总入口 '+dir.name);
}
if(existsSync('学习记录.md')){
 const active=read('学习记录.md').match(/^## 当前长期专题\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
 if(active)for(const [,f] of active[1].matchAll(/\]\((专题\/[^)]+)\)/g))check(registered.has(f),'本机已登记的长期专题缺少入口 '+f);
}
const plan=[];
for(const seriesItem of rows.filter(r=>r.kind==='专题')){
 const {file,category,topic,title}=seriesItem;
 const folder=dirname(file);
 const related=[...md.matchAll(/\[([^\]]+)\]\((专题\/[^)#]+\.html)\)/g)]
  .filter(([,text,f])=>dirname(f)===folder && f!==file);
 const used=new Set();
 seriesItem.links=[];
 for(const [,caption,f] of related){
  if(used.has(f))continue;
  used.add(f);
  const no=basename(f).match(/^(\d+)-/);
  const k=no?'章节':basename(f).startsWith('研读-')?'研读实验':'资料';
  const child=entry(caption,f,k,category,topic,title);
  child.parent=file;
  if(k==='研读实验')child.desc=routes[f][2];
  if(no) child.no=Number(no[1]);
  child.keys+=' '+title;
  if(f.endsWith('/资料室.html')){
    child.keys+=' '+Array.from(read(f).matchAll(/"name":"([^"]+)","tip":/g),m=>m[1]).join(' ');
  }
  seriesItem.links.push(child);
 }
 const contents=read(file).match(/\bchapters=(\[\{.*?\}\]),refs=/);
 if(contents){
  for(const c of JSON.parse(contents[1])){
   const child=seriesItem.links.find(r=>r.no===c.id);
   if(child){child.keys+=' '+[c.title,c.terms,c.goal,c.lab].join(' ');child.desc=c.goal}
   else plan.push({parent:file,file:file+'#c'+c.id,no:c.id,title:c.title,desc:c.goal,keys:[title,c.terms,c.lab].join(' ')});
  }
 }
}

const files=new Set(rows.flatMap(r=>[r.file,...(r.links||[]).map(l=>l.file)]));
for(const t of topics){
 if(t.file)check(files.has(t.file),'选题关联了没有入口的作品 '+t.id);
 for(const j of t.jumps||[]){
  const [f,id]=j.file.split('#');
  check(files.has(f)&&read(f).includes('id="'+id+'"'),'选题链接的段落不存在 '+t.id);
 }
}
check(files.size===rows.reduce((n,r)=>n+1+(r.links||[]).length,0),'专题或章节重复');
const data=JSON.stringify({rows,topics,plan}).replaceAll('<','\\u003c');
const fallback=rows.map(r=>[r,...(r.links||[])].map(t=>'<li><a href="'+esc(t.file)+'">'+esc(t.title)+'</a></li>').join('')).join('\n');
const block='<!-- 作品开始 -->\n<script type="application/json" id="library">'+data+'</script>\n<noscript><ul>'+fallback+'</ul></noscript>\n<!-- 作品结束 -->';
const re=/<!-- 作品开始 -->[\s\S]*?<!-- 作品结束 -->/;
check(re.test(page),'找不到目录标记');
const result=page.replace(re,()=>block);
const all=[...walk('作品'),...walk('专题')].filter(x=>/\.(html|mp4|webm)$/i.test(x));
for(const f of all){
 check(!/^\d{4}[-.]/.test(f.split('/').at(-1)),'文件名仍使用日期 '+f);
 check(files.has(f)||f.includes('/资源/'),'README 缺少入口 '+f);
}
for(const f of [name,...all.filter(x=>x.endsWith('.html')),'README.md','选题库.md']){
 const s=f===name?result:f==='选题库.md'?source:f==='README.md'?md:read(f);
 const links=f.endsWith('.md')?s.matchAll(/(?:\]\(|<img src=")([^)"]+)(?:\)|")/g):s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').matchAll(/\bhref="([^"]+)"/g);
 for(const [,link]of links){
  if(/^(?:[a-z]+:|#|'\+)|[{}$]/i.test(link))continue;
  const path=relative('.',resolve(dirname(f),decodeURIComponent(link.split(/[?#]/)[0])));
  check(existsSync(path)&&/^(作品\/|专题\/|assets\/[a-z0-9-]+\.(?:png|jpg|svg)$|阅读目录\.html$|README\.md$|选题库\.md$)/.test(path),f+' 中的路径有误 '+link)
 }
}
if(process.argv.includes('--check'))check(result===page,'阅读目录未同步，请去掉 --check 生成');
else if(result!==page)writeFileSync(name,result);
console.log('已核对 '+rows.length+' 个入口，其中长期专题 '+series.size+' 项，共 '+all.length+' 个公开内容文件');
