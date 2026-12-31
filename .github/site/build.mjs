// Build the public site without mutating local, self-contained reading files.
import {readFileSync, mkdirSync, writeFileSync, existsSync, readdirSync, lstatSync} from 'node:fs';
import {dirname, join, posix} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../../',import.meta.url)));
const base='https://jackyme.github.io/daily-insights/';
const repo='https://github.com/JackyMe/daily-insights';
const name='每日认知拓展';
const read=f=>readFileSync(f,'utf8');
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const json=v=>JSON.stringify(v).replaceAll('<','\\u003c');
const dir=process.argv[2]||'_site';
assert(!existsSync(dir)||(!lstatSync(dir).isSymbolicLink()&&!readdirSync(dir).length),'请使用一个新的空目录作为构建目标');
function put(file,content){
 assert(!file.startsWith('/')&&!file.includes('..'));
 const dst=join(dir,file);
 mkdirSync(dirname(dst),{recursive:true});
 writeFileSync(dst,content);
}
const routes=JSON.parse(read('.github/site/routes.json'));
const source='阅读目录.html';
const home=read(source);
const library=JSON.parse(home.match(/id="library">([^<]*)<\/script>/)[1]);
const list=library.rows.flatMap(r=>[r,...(r.links||[])]);
const published=list.filter(r=>['单篇','章节','研读实验'].includes(r.kind));
const route=f=>routes[f]?.[0];
const pathMap=new Map([[source,'']]);
for(const item of list){
 const f=item.file;
 assert(/^(?:作品|专题)\/[^/]+\/[^/]+\.html$/.test(f)&&!f.includes('..')&&!lstatSync(f).isSymbolicLink(),f);
 assert(route(f)&&/^[a-z0-9-]+\/[a-z0-9-]+\.html$/.test(route(f)),'请在 .github/site/routes.json 登记独立网址与简介：'+f);
 pathMap.set(f,route(f));
}
assert.equal(Object.keys(routes).length,list.length);
assert.equal(new Set(pathMap.values()).size,list.length+1);
const logo='assets/social-preview.jpg';
put(logo,readFileSync(logo));
put('assets/icon.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#174f45"/><path d="M6 11Q14 11 19 16V32Q13 27 6 27Z" fill="#f8efd3"/><path d="M34 11Q26 11 21 16V32Q27 27 34 27Z" fill="#b5d9c6"/><path d="M19 13Q19 7 28 5Q27 12 19 13Z" fill="#ffb470"/></svg>');
const dateCache=new Map();
function dates(file){
 if(!dateCache.has(file)){
  const values=execFileSync('git',['log','--follow','--format=%cI','--',file],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
  assert(values.length,'无法取得发布记录 '+file);
  dateCache.set(file,{datePublished:values.at(-1),dateModified:values[0]});
 }
 return dateCache.get(file);
}
const publisher={'@type':'Organization',name,url:repo};
function makeMeta(title,description,path,details){
 const url=base+path;
 const label=title.includes(name)?title:title+' · '+name;
 const schema={'@context':'https://schema.org',url,name:title,description,inLanguage:'zh-CN',image:base+logo,...details};
 const pairs={'og:type':details['@type']==='Article'?'article':'website','og:title':label,'og:url':url,'og:site_name':name,'og:locale':'zh_CN','og:description':description,'og:image':base+logo,'og:image:width':'1280','og:image:height':'640','og:image:alt':name+' · 打开的书页上架起一座拱桥','twitter:card':'summary_large_image','twitter:title':label,'twitter:description':description,'twitter:image':base+logo};
 return '<title>'+esc(label)+'</title>\n<meta name="description" content="'+esc(description)+'">\n<link rel="canonical" href="'+url+'">\n'+
 '<link rel="icon" type="image/svg+xml" href="'+base+'assets/icon.svg">\n<link rel="alternate" type="application/atom+xml" title="'+name+'" href="'+base+'feed.xml">\n'+
 Object.entries(pairs).map(([k,v])=>'<meta '+(k.startsWith('og:')?'property':'name')+'="'+k+'" content="'+esc(v)+'">').join('\n')+
 '\n<script type="application/ld+json">'+json(schema)+'</script>';
}
function links(html,file){
 return html.replace(/\bhref=(?:"([^"]+)"|'([^']+)')/g,(m,attr,prop)=>{
  const href=attr??prop, quote=attr?'"':"'";
  if(/^(?:#|https?:|mailto:|data:|')/.test(href))return m;
  const split=href.search(/[?#]/),f=split<0?href:href.slice(0,split),suffix=split<0?'':href.slice(split);
  const target=posix.join(posix.dirname(file),f);
  if(target==='选题库.md')return 'href="'+repo+'/blob/main/'+encodeURIComponent(target)+suffix+'"';
  assert(pathMap.has(target),'缺少站内目标 '+target+'，来自 '+file);
  return 'href='+quote+(file===source?'./':'../')+pathMap.get(target)+suffix+quote;
 });
}
const footer='<div class="di-site" role="navigation" aria-label="站点与反馈" style="clear:both;background:#153e37;color:#fff9eb;display:flex;align-items:center;justify-content:center;gap:12px 26px;flex-wrap:wrap;padding:22px 6%;font:16px/1.7 system-ui,sans-serif"><a style="color:inherit" href="'+base+'">每日认知拓展 · 全部作品</a><a style="color:inherit" href="'+repo+'">在 GitHub 上收藏 ★</a><a style="color:inherit" href="'+repo+'/issues/new">反馈与勘误</a></div>';
const urlList=[base];
for(const r of list){
 const [out,title,desc]=routes[r.file];
 const url=base+out;
 urlList.push(url);
 let page=links(read(r.file),r.file);
 // Keep the readable document small. This extracts original bytes only for the web build.
 page=page.replace(/src="data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)"/g,(_,ext,b64)=>{
  const bytes=Buffer.from(b64,'base64');
  const dest='assets/'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.'+ext;
  put(dest,bytes);return 'src="../'+dest+'"'
 });
 // Keep model parameters and vocabularies outside the HTML in the hosted edition.
 page=page.replace(/<script( type="application\/octet-stream" id="(data\d+)")?>([\s\S]*?)<\/script>/g,(original,attrs,id,body)=>{
  if(body.length<250000)return original;
  const code=id?'document.getElementById("'+id+'").textContent='+JSON.stringify(body)+';':body;
  const dest='assets/'+createHash('sha256').update(code).digest('hex').slice(0,16)+'.js';
  put(dest,code);
  return (id?'<script'+attrs+'></script>':'')+'<script src="../'+dest+'"></script>';
 });
 const data=published.includes(r)?{'@type':'Article',headline:r.title,articleSection:r.topic,author:publisher,mainEntityOfPage:url,...dates(r.file)}:{'@type':r.kind==='专题'||r.kind==='资料'?'CollectionPage':'WebPage'};
 const meta=makeMeta(title,desc,out,data);
 page=page.replace(/<title>[^<]+<\/title>/,()=>meta).replace('</body>',()=>footer+'</body>');
 assert(page.includes('rel="canonical"')&&page.includes('class="di-site"'),out);
 put(out,page);
}
const summary='中文互动科普读物。用可操作的实验和真实数据学习大语言模型、心理学、经济、自然科学与视觉设计。每篇正式作品附来源和三道自测，可下载离线阅读。';
const collection={'@type':'CollectionPage',alternateName:'Daily Insights',mainEntity:{'@type':'ItemList',numberOfItems:list.length,itemListElement:list.map((r,i)=>({'@type':'ListItem',position:i+1,name:r.title,url:base+route(r.file)}))}};
function remap(key,v){
 if(['file','parent'].includes(key)&&typeof v==='string'){
  const [f,hash]=v.split('#');
  assert(pathMap.has(f),f);
  return pathMap.get(f)+(hash?'#'+hash:'');
 }
 return v
}
const embedded=JSON.stringify(library,remap).replaceAll('<','\\u003c');
const firstPaint='<div class="di-public"><h2>每日认知拓展 · 中文互动科普</h2><p>'+summary+'</p>'+list.map(r=>'<article style="margin-top:22px"><h3><a href="'+route(r.file)+'">'+esc(r.title)+'</a></h3><p>'+esc(routes[r.file][2])+'</p></article>').join('')+'</div>';
let index=links(home,source)
 .replace(/<title>[^<]+<\/title>/,()=>makeMeta('每日认知拓展 Daily Insights｜中文互动科普与 AI 模型入门',summary,'',collection))
 .replace(/(<script type="application\/json" id="library">)[^<]*/,(_,start)=>start+embedded)
 .replace('<div id="shelf"></div>',()=>'<div id="shelf">'+firstPaint+'</div>')
 .replace(/<noscript><ul>[\s\S]*?<\/noscript>/,'')
 .replace('<body id="top">','<body id="top"><noscript><style>#rail,.find,.utility,#tools,.foot{display:none!important}.shell,#shelf{display:block}.di-public a{text-decoration:underline}</style></noscript>')
 .replace('<button id="help"','<a class="flat" href="'+repo+'" aria-label="到 GitHub 收藏项目">GitHub ↗</a><button id="help"')
 .replace('</body>',()=>footer+'</body>');
// Limit the online link to the desktop header. The footer works at every width.
index=index.replace('</style>','@media(max-width:959px){.utility a.flat{display:none}}.di-public{grid-column:1/-1}</style>');
put('index.html',index);
put('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urlList.map(u=>'  <url><loc>'+esc(u)+'</loc></url>').join('\n')+'\n</urlset>\n');
const entries=published.map(r=>({...dates(r.file),url:base+route(r.file),title:r.title,desc:routes[r.file][2]})).sort((a,b)=>Date.parse(b.datePublished)-Date.parse(a.datePublished));
const updated=entries.map(r=>r.dateModified).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
put('feed.xml','<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><id>'+base+'</id><title>'+name+'</title><link rel="self" href="'+base+'feed.xml"/><link href="'+base+'"/><updated>'+updated+'</updated><author><name>'+name+'</name></author>\n'+entries.map(r=>'<entry><id>'+r.url+'</id><title>'+esc(r.title)+'</title><link href="'+r.url+'"/><published>'+r.datePublished+'</published><updated>'+r.dateModified+'</updated><summary>'+esc(r.desc)+'</summary></entry>').join('\n')+'\n</feed>\n');
put('404.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>没有找到这篇读物</title><main style="margin:15vh 10vw;font:20px/1.8 system-ui;color:#173f36"><h1>这一页没找到</h1><p>还记得标题里的几个字吗？<a href="'+base+'">回阅读目录搜一搜</a></p></main></html>');
// A plain-text, human-readable index for anyone who needs a compact list of sources.
const describe=r=>'- ['+r.title+']('+base+route(r.file)+'): '+routes[r.file][2];
const lineUp=(group)=>list.filter(r=>group.includes(r.kind)).map(describe).join('\n');
put('llms.txt',[
 '# 每日认知拓展 · Daily Insights',
 '> '+summary,
 '优先链接独立文章。课程计划与研读札记并非已发布课程。实验中的虚构情境与实际观测数据请按原文区分，引用研究结论时请同时查阅文内的一手来源。',
 '## 专题和资料索引\n\n'+lineUp(['专题','资料']),
 '## 已发布章节\n\n'+lineUp(['章节']),
 '## 研读实验\n\n'+lineUp(['研读实验']),
 '## 独立文章\n\n'+lineUp(['单篇']),
 '## 选读与更新\n\n'+lineUp(['选读'])+'\n- [完整阅读目录]('+base+')\n- [Atom]('+base+'feed.xml)\n- [GitHub]('+repo+')'
].join('\n\n')+'\n');
console.log(urlList.length+' public pages, '+entries.length+' articles, output '+dir);
