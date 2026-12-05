(function(){
 'use strict';
 var main=document.getElementById('main'),catalog,homeData,catalogLoading=null,rows=[],groups=[],config={},cache=new Map(),worker=null,searchId=0,pending=new Map(),renderId=0,loadingCleanup=null,carouselCleanup=null,featuredIndex=0,featuredAutoplay=null;
 var E=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
 function icon(name,size){var paths={pause:'<path d="M9 5v14M15 5v14"/>',play:'<path d="m8 5 11 7-11 7Z"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',back:'<path d="M20 12H5m6-6-6 6 6 6"/>',search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 4.5 4.5"/>',chevron:'<path d="m7 10 5 5 5-5"/>',copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',link:'<path d="m9 15 6-6m-4-3 1-1a4 4 0 0 1 6 6l-3 3a4 4 0 0 1-6 0m4 4-1 1a4 4 0 0 1-6-6l3-3a4 4 0 0 1 6 0"/>'};return '<svg width="'+(size||20)+'" height="'+(size||20)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.arrow)+'</svg>';}
 function sourceURL(s){try{var u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch(e){return '';}}
 function route(){var s=location.hash.slice(1)||'/';var p=s.indexOf('?');return{path:p<0?s:s.slice(0,p),q:new URLSearchParams(p<0?'':s.slice(p+1))};}
 function href(params){var q=new URLSearchParams(params);return '#/archive'+(q.toString()?'?'+q.toString():'');}
 function pref(k,d){try{return localStorage.getItem('public.'+k)||d;}catch(e){return d;}}
 function setPref(k,v){try{localStorage.setItem('public.'+k,v);}catch(e){}}
 function toast(s){var t=document.getElementById('toast');t.textContent=s;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(function(){t.classList.remove('show');},2200);}
 async function json(path){
  var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},45000);
  try{var r=await fetch(path,{cache:'no-cache',signal:controller.signal});if(!r.ok){var error=new Error('读取失败 '+r.status);error.status=r.status;throw error;}return await r.json();}
  catch(e){if(e.name==='AbortError')throw new Error('加载时间过长，请重试。');throw e;}
  finally{clearTimeout(timer);}
 }
 function endLoading(){if(loadingCleanup){loadingCleanup();loadingCleanup=null;}}
 function showLoading(kind,title){endLoading();loadingCleanup=SiteLoading.mount(main,kind,title);}
 function clearCarousel(){if(carouselCleanup){carouselCleanup();carouselCleanup=null;}}
 function article(id){
  if(!Number.isSafeInteger(id)||id<1)return Promise.reject(new Error('这篇新闻暂不可用，请返回全部情报查找。'));
  if(!cache.has(id))cache.set(id,json('articles/'+id+'.json').then(function(a){if(a.id!==id)throw new Error('Invalid article data');return a;}).catch(function(e){cache.delete(id);throw new Error(e.status===404?'这篇新闻暂不可用，请返回全部情报查找。':'新闻暂未载入，请重试。');}));
  return cache.get(id);
 }
 function updateFooter(c){
  var status=c.collection_status||{},stamp=status.completed_at||c.last_crawled_at;
  document.getElementById('footerMeta').textContent='累计归档 '+Number(c.total||c.articles.length).toLocaleString()+' 篇 · '+(status.completed_at?'最近采集 ':'数据更新 ')+SiteTime.minute(stamp)+'（北京时间）';
 }
 function ensureCatalog(){
  if(!catalogLoading)catalogLoading=json('catalog.json').then(function(c){catalog=c;rows=c.articles;updateFooter(c);return c;}).catch(function(e){catalogLoading=null;throw e;});
  return catalogLoading;
 }
 function searchBodies(terms){
  return new Promise(function(resolve,reject){
   try{
    if(!worker){
     worker=new Worker(homeData.search_worker);
     worker.onmessage=function(event){var m=event.data,task=pending.get(m.id);if(!task)return;pending.delete(m.id);if(m.error)task.reject(new Error(m.error));else task.resolve(new Map(m.hits.map(function(hit){return [hit[0],new Set(hit[1])];})));};
     worker.onerror=function(){pending.forEach(function(task){task.reject(new Error('全文搜索暂不可用'));});pending.clear();worker.terminate();worker=null;};
    }
    var id=++searchId;pending.set(id,{resolve:resolve,reject:reject});worker.postMessage({id:id,terms:terms,url:new URL((catalog||homeData).search_index,location.href).href});
   }catch(e){reject(e);}
  });
 }
 function date(a){return SiteTime.day(a.published_at||a.rss_published_at||a.crawled_at||a.archived_at);}
 function title(a){return a.title_cn||a.title_original||'无标题';}
 function byline(a){return a.publisher||a.source_name||'未知信源';}
 function verified(a){return ['jsonld.datePublished','meta.article:published_time','visible.labelled_publish_date','webpage','rss.trusted'].includes(a.date_source)&&Boolean(a.published_at);}
 function keywords(a){return Array.isArray(a.keywords)?a.keywords:String(a.matched_keywords||'').split('|').filter(Boolean);}
 function summary(a){return a.summary_cn||a.rss_summary||'';}
 function lines(s){return String(s||'').split(/\n+/).map(function(s){return s.trim();}).filter(Boolean);}
 function readingState(a){
  if(['full','excerpt','summary'].includes(a.reading_state))return a.reading_state;
  if(typeof a.article_text==='string'||typeof a.article_text_cn==='string'){
   var en=Boolean(String(a.article_text||'').trim()),zh=Boolean(String(a.article_text_cn||'').trim());
   return !en&&!zh?'summary':a.fetch_status==='success'||(en&&zh&&a.translate_status==='success')?'full':'excerpt';
  }
  return 'unknown';
 }
 function readingBadge(a){
  var state=readingState(a),label={full:'有正文',excerpt:'原文摘录',summary:'仅摘要',unknown:'查看详情'}[state];
  var help={full:'可在本站阅读来源正文',excerpt:'已取得部分原文，内容可能不完整',summary:'本站目前提供摘要，可前往来源网站',unknown:'打开文章查看可用内容'}[state];
  return '<span class="reading-badge" data-reading-state="'+state+'" title="'+help+'">'+label+'</span>';
 }
 function readingNote(a){
  var text={full:'正文已提供，可在下方阅读。',excerpt:'当前仅取得部分原文，可展开阅读摘录。',summary:'当前仅提供摘要，可通过“阅读原文”前往来源网站。',unknown:''}[readingState(a)];
  var basis={body:'已获取的正文',excerpt:'原文片段',rss:'来源摘要'}[a.summary_basis];
  return '<p class="reading-note">'+text+(basis?' <span class="summary-basis">摘要依据：'+basis+'。</span>':'')+'</p>';
 }
 function directionText(a){
  var selected=route().q.get('sector');
  if(a.sectors){var id=selected&&a.sectors.includes(selected)?selected:a.sectors[0];return id?facetLabel('sectors',id):a.sector_review?'方向待确认':'';}
  return (a.industry_tags||[])[0]||'';
 }
 function metadata(a){return '<span class="meta-source">'+E(byline(a))+'</span><span class="meta-dot">·</span><time>'+E(date(a))+(verified(a)?'':' 归档')+'</time>'+(directionText(a)?'<span class="meta-dot">·</span><span class="meta-direction">'+E(directionText(a))+'</span>':'')+'<span class="row-score">'+E(a.score||'—')+'分</span>'+readingBadge(a);}
 function row(a){return '<article class="news-row" data-article="'+a.id+'"><div class="news-row-main"><h3 class="news-row-title"><a href="#/article/'+a.id+'">'+E(title(a))+'</a>'+(a.ai_status==='success'?'':'<span class="fallback-tag">规则打分</span>')+'</h3><p class="news-row-summary">'+E(summary(a))+'</p></div><div class="news-row-meta">'+metadata(a)+'</div><a class="row-arrow" href="#/article/'+a.id+'" aria-label="阅读 '+E(title(a))+'">'+icon('arrow')+'</a></article>';}
 function options(values,current,empty){return '<option value="">'+E(empty)+'</option>'+values.map(function(v){return '<option value="'+E(v)+'"'+(String(v)===String(current)?' selected':'')+'>'+E(v)+'</option>';}).join('');}
 function entityCatalog(kind){return (catalog||homeData||{})[kind==='company'?'company_catalog':'product_catalog']||[];}
 function entity(kind,id){return entityCatalog(kind).find(function(x){return x.id===id;});}
 function entityLabel(kind,id){var x=entity(kind,id);return x?x.name:id;}
 function companyOptions(current){return '<option value="">全部企业与团队</option>'+entityCatalog('company').map(function(x){return '<option value="'+E(x.id)+'"'+(current===x.id?' selected':'')+'>'+E(x.name)+(x.kind==='公司'?'':' · '+E(x.kind))+'</option>';}).join('');}
 function companySearchText(a){return (a.related_company_ids||[]).map(function(id){var x=entity('company',id);return x?[x.name].concat(x.aliases||[]).join(' '):'';}).join(' ');}
 function facetDefinitions(kind){
  var t=(catalog||homeData||{}).taxonomy;if(t)return t[kind]||[];
  var fallback=kind==='sectors'?{chips:'芯片与半导体',infrastructure:'算力与基础设施',models:'模型与智能体',applications:'应用与商业化'}:{capex:'资本开支',policy:'政策监管',earnings:'财报业绩',funding:'融资并购',product:'产品发布',business:'合作采购'};
  return Object.keys(fallback).map(function(id){return {id:id,name:fallback[id]};});
 }
 function facetLabel(kind,id){var item=facetDefinitions(kind).find(function(x){return x.id===id;});return item?item.name:id;}
 function facetOptions(kind,current,label){return '<option value="">'+label+'</option>'+facetDefinitions(kind).map(function(x){return '<option value="'+E(x.id)+'"'+(current===x.id?' selected':'')+'>'+E(x.name)+'</option>';}).join('');}
 function taxonomyNote(review){var count=catalog&&catalog.taxonomy?catalog.taxonomy.review_count:0;return '<p class="taxonomy-note">'+(review?'当前显示产业方向待确认的新闻，仍可正常阅读；待确认仅指分类边界。':'一篇新闻可涉及多个产业方向，技术、企业与事件可分别筛选。')+(count&&!review?' <a href="#/archive?review=1">查看待确认 '+count+' 篇</a>':'')+'</p>';}
 function companyNote(params){var id=params.get('company');if(!id)return '';var x=entity('company',id);if(!x)return '<p class="taxonomy-note">这个企业入口暂不可用，可重新选择。</p>';var parent=x.parent?entityLabel('company',x.parent):'';return '<p class="taxonomy-note company-note"><strong>'+E(x.name)+'</strong> · '+E(x.kind)+(parent?' · 关联 '+E(parent):'')+'。按原有企业字段、标题与摘要整理，包含已配置的旗下团队及产品关联；同篇仅计一次，各企业篇数不可相加。</p>';}
 function companyDetails(a){
  function links(ids,kind){return ids.map(function(id){var x=entity(kind,id);if(!x)return '';var note=kind==='company'?x.kind+(x.parent?' · '+entityLabel('company',x.parent):''):'关联 '+entityLabel('company',x.owner);var p={};p[kind]=id;return '<a class="entity-link" href="'+E(href(p))+'">'+E(x.name)+'<small>'+E(note)+'</small></a>';}).join('');}
  var companies=links(a.company_ids||[],'company'),products=links(a.product_ids||[],'product');
  return (companies?'<dt>提及企业与团队</dt><dd class="entity-links">'+companies+'</dd>':'')+(products?'<dt>提及产品与模型</dt><dd class="entity-links">'+products+'</dd>':'')+((a.companies||[]).length?'<dt>原有企业记录</dt><dd>'+E(a.companies.join(' · '))+'</dd>':'');
 }
 function filterForm(params){var sources=Array.from(new Set(rows.map(function(a){return a.source_name||byline(a);}))).sort();var q=params.get('q')||'';
  return '<form id="searchForm" role="search"><label class="sr-only" for="q">搜索标题、摘要、正文、公司或信源</label><div class="search-field">'+icon('search',18)+'<input id="q" name="q" type="search" autocomplete="off" placeholder="搜索情报" value="'+E(q)+'"><button class="search-submit" type="submit" aria-label="提交搜索">'+icon('arrow',18)+'</button></div><div class="filters"><div class="filter-bar"><label class="filter-pick"><select name="source" aria-label="信源">'+options(sources,params.get('source'),'全部信源')+'</select>'+icon('chevron',14)+'</label><label class="filter-pick"><select name="score" aria-label="最低评分"><option value="">全部评分</option>'+[5,4,3,2].map(function(n){return '<option value="'+n+'"'+(params.get('score')===String(n)?' selected':'')+'>'+n+'分及以上</option>';}).join('')+'</select>'+icon('chevron',14)+'</label><label class="filter-pick"><select name="days" aria-label="时间范围"><option value="">全部时间</option>'+[1,7,30,90].map(function(n){return '<option value="'+n+'"'+(params.get('days')===String(n)?' selected':'')+'>最近'+n+'天</option>';}).join('')+'</select>'+icon('chevron',14)+'</label><label class="filter-pick"><select name="sector" aria-label="产业方向">'+facetOptions('sectors',params.get('sector'),'全部产业方向')+'</select>'+icon('chevron',14)+'</label><label class="filter-pick"><select name="event" aria-label="事件类型">'+facetOptions('events',params.get('event'),'全部事件')+'</select>'+icon('chevron',14)+'</label><label class="filter-pick"><select name="company" aria-label="企业与团队">'+companyOptions(params.get('company'))+'</select>'+icon('chevron',14)+'</label><a class="text-action" href="topics.html">主题关键词</a></div></div></form>';
 }
 function bindForm(params){var form=document.getElementById('searchForm');if(!form)return;function submit(e){if(e)e.preventDefault();var p=new URLSearchParams();new FormData(form).forEach(function(v,k){if(String(v).trim())p.set(k,String(v).trim());});params.getAll('keyword').forEach(function(v){p.append('keyword',v);});if(params.get('review')==='1')p.set('review','1');if(params.get('product'))p.set('product',params.get('product'));var next=href(p);if(location.hash===next)render();else location.hash=next.slice(1);}form.addEventListener('submit',submit);form.querySelectorAll('select').forEach(function(s){s.addEventListener('change',submit);});}
 function header(mode){document.querySelectorAll('[data-nav]').forEach(function(a){if(a.dataset.nav===mode)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});document.body.classList.remove('menu-open');document.getElementById('menuButton').setAttribute('aria-expanded','false');}
 function topicTabs(){return '<nav class="topic-tabs" aria-label="快速产业方向"><a href="#/archive">全部</a>'+[{id:'chips',name:'芯片'},{id:'infrastructure',name:'算力'},{id:'models',name:'模型'},{id:'applications',name:'应用'}].map(function(x){return '<a href="'+href({sector:x.id})+'">'+x.name+'</a>';}).join('')+'</nav>';}
 function featuredMarkup(items){
  if(!items.length)return '';
  return '<section class="featured-carousel" aria-label="今日关注" aria-roledescription="轮播"><p class="sr-only" id="featuredHint">每 8 秒自动切换，可暂停；也可左右滑动，或使用切换按钮和方向键浏览。</p><div class="featured-track" id="featuredTrack" tabindex="0" aria-describedby="featuredHint">'+items.map(function(a,i){return '<a class="lead-story featured-slide" draggable="false" data-featured-id="'+a.id+'" href="#/article/'+a.id+'" aria-label="第 '+(i+1)+' 条，共 '+items.length+' 条：'+E(title(a))+'"><p class="lead-label">今日关注</p><h2 class="lead-title">'+E(title(a))+'</h2><p class="lead-meta">'+E(byline(a))+' · '+E(date(a))+' '+readingBadge(a)+'</p><span class="lead-action">详情</span></a>';}).join('')+'</div><div class="featured-controls"><span class="featured-position" id="featuredPosition" aria-live="polite" aria-atomic="true"></span><div class="featured-dots" role="group" aria-label="选择今日关注新闻">'+items.map(function(a,i){return '<button type="button" data-slide="'+i+'" aria-label="显示第 '+(i+1)+' 条今日关注"><span></span></button>';}).join('')+'</div><div class="featured-arrows"><button class="icon-button" type="button" id="featuredRotation" aria-label="暂停自动切换">'+icon('pause')+'</button><button class="icon-button" type="button" id="featuredPrev" aria-label="上一条今日关注">'+icon('back')+'</button><button class="icon-button" type="button" id="featuredNext" aria-label="下一条今日关注">'+icon('arrow')+'</button></div></div></section>';
 }
 function bindFeatured(){
  var track=document.getElementById('featuredTrack');if(!track)return;
  var section=track.closest('.featured-carousel'),slides=Array.from(track.querySelectorAll('.featured-slide')),dots=Array.from(section.querySelectorAll('[data-slide]')),prev=document.getElementById('featuredPrev'),next=document.getElementById('featuredNext'),rotation=document.getElementById('featuredRotation'),position=document.getElementById('featuredPosition');
  var reduced=matchMedia('(prefers-reduced-motion:reduce)'),enabled=slides.length>1&&(featuredAutoplay===null?!reduced.matches:featuredAutoplay),hovered=false,focused=false,focusOverride=false,interacting=false,visible=true,alive=true,timer=0,frame=0,listeners=[];
  featuredIndex=Math.min(featuredIndex,slides.length-1);
  function on(target,type,handler,options){target.addEventListener(type,handler,options);listeners.push([target,type,handler,options]);}
  function schedule(){clearTimeout(timer);timer=0;if(alive&&enabled&&!document.hidden&&visible&&!hovered&&(!focused||focusOverride)&&!interacting)timer=setTimeout(function(){var nextIndex=(featuredIndex+1)%slides.length;go(nextIndex,nextIndex!==0,true);},8000);}
  function rotationState(){rotation.disabled=slides.length<2;rotation.setAttribute('aria-label',enabled?'暂停自动切换':'开启自动切换');rotation.title=enabled?'暂停自动切换':'开启自动切换';rotation.innerHTML=icon(enabled?'pause':'play');position.setAttribute('aria-live',enabled?'off':'polite');}
  function paint(index){featuredIndex=index;slides.forEach(function(slide,i){slide.tabIndex=i===index?0:-1;});var text=(index+1)+' / '+slides.length;if(position.textContent!==text)position.textContent=text;prev.disabled=index===0;next.disabled=index===slides.length-1;dots.forEach(function(dot,i){dot.setAttribute('aria-pressed',String(i===index));});}
  function go(index,smooth,automatic){if(!alive)return;index=Math.max(0,Math.min(slides.length-1,index));position.setAttribute('aria-live',automatic?'off':'polite');paint(index);track.scrollTo({left:slides[index].offsetLeft-slides[0].offsetLeft,behavior:smooth&&!reduced.matches?'smooth':'auto'});schedule();}
  function scrolled(){clearTimeout(timer);cancelAnimationFrame(frame);frame=requestAnimationFrame(function(){var step=slides.length>1?slides[1].offsetLeft-slides[0].offsetLeft:1;paint(Math.max(0,Math.min(slides.length-1,Math.round(track.scrollLeft/step))));schedule();});}
  function keyed(event){var target=event.target;if(target.tagName==='INPUT'||target.tagName==='SELECT')return;var index=featuredIndex;if(event.key==='ArrowRight')index++;else if(event.key==='ArrowLeft')index--;else if(event.key==='Home')index=0;else if(event.key==='End')index=slides.length-1;else return;event.preventDefault();go(index,true,false);if(target.closest('.featured-slide'))slides[Math.max(0,Math.min(slides.length-1,index))].focus({preventScroll:true});}
  dots.forEach(function(dot,i){on(dot,'click',function(){go(i,true,false);});});
  on(prev,'click',function(){go(featuredIndex-1,true,false);});on(next,'click',function(){go(featuredIndex+1,true,false);});
  on(rotation,'click',function(){enabled=!enabled;featuredAutoplay=enabled;focusOverride=enabled;rotationState();schedule();});
  on(track,'scroll',scrolled,{passive:true});on(track,'keydown',keyed);
  on(section,'pointerenter',function(event){if(event.pointerType==='mouse'){hovered=true;schedule();}});
  on(section,'pointerleave',function(event){if(event.pointerType==='mouse'){hovered=false;schedule();}});
  on(section,'focusin',function(event){focused=event.target.matches(':focus-visible');focusOverride=false;schedule();});
  on(section,'focusout',function(){queueMicrotask(function(){if(!alive)return;focused=section.contains(document.activeElement)&&document.activeElement.matches(':focus-visible');if(!focused)focusOverride=false;schedule();});});
  on(section,'pointerdown',function(){interacting=true;position.setAttribute('aria-live','polite');schedule();});
  function released(){if(interacting){interacting=false;schedule();}}
  on(window,'pointerup',released);on(window,'pointercancel',released);
  on(track,'wheel',schedule,{passive:true});on(document,'visibilitychange',schedule);
  function motionChanged(){if(reduced.matches){enabled=false;featuredAutoplay=false;}rotationState();schedule();}
  if(reduced.addEventListener)on(reduced,'change',motionChanged);
  var visibilityObserver=new IntersectionObserver(function(entries){visible=entries[0].isIntersecting&&entries[0].intersectionRatio>=.2;schedule();},{threshold:[0,.2]});visibilityObserver.observe(section);
  var width=track.clientWidth,observer=new ResizeObserver(function(){if(track.clientWidth!==width){width=track.clientWidth;go(featuredIndex,false,false);}});observer.observe(track);
  rotationState();go(featuredIndex,false,false);schedule();
  return function(){alive=false;clearTimeout(timer);cancelAnimationFrame(frame);observer.disconnect();visibilityObserver.disconnect();listeners.forEach(function(item){item[0].removeEventListener(item[1],item[2],item[3]);});};
 }
 function brandTitle(){return typeof SiteBrand!=='undefined'?SiteBrand.title(config):config.title;}
 function home(){
  header('home');document.body.className='page-search home-view';document.title=brandTitle();
  var latest=homeData.articles,featured=homeData.leads||(homeData.lead?[homeData.lead]:latest.slice(0,5));
  main.innerHTML='<div class="shell"><section class="home-toolbar" aria-label="日期与搜索"><h1 class="sr-only">'+E(brandTitle())+'</h1><time class="home-date" datetime="'+SiteTime.day(new Date().toISOString())+'">'+E(new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'long',day:'numeric'}).format(new Date()))+'</time><a class="search-field home-search" href="#/archive" aria-label="搜索情报">'+icon('search',18)+'<span>搜索情报</span></a></section>'+featuredMarkup(featured)+'<section class="news-section"><div class="section-heading"><h2>最新情报</h2>'+topicTabs()+'</div><div class="results">'+latest.slice(0,6).map(row).join('')+'</div><a class="browse-more" href="#/archive">查看更多情报 '+icon('arrow',18)+'</a></section><section class="theme-band"><h2>持续关注的主题</h2><div class="theme-band-links">'+facetDefinitions('sectors').map(function(g){return '<a href="'+href({sector:g.id})+'">'+E(g.name)+'</a>';}).join('')+'</div></section></div>';
  carouselCleanup=bindFeatured();
 }
 async function archive(params,token){
  header('archive');document.body.className='page-search';document.title='全部情报 · '+brandTitle();
  if(!catalog){showLoading('catalog','正在载入新闻目录');await ensureCatalog();if(token!==renderId)return;endLoading();}
  var q=String(params.get('q')||'').trim().toLowerCase(),terms=q.split(/\s+/).filter(Boolean),selected=params.getAll('keyword'),bodies,searchLimited=false,searchPending=Boolean(q);
  main.innerHTML='<div class="shell"><section class="intro archive-intro page-intro"><div><h1>'+(q?'搜索结果':'全部情报')+'</h1><p class="intro-description">从新闻、公司与技术主题中，找到你关心的进展。</p></div></section>'+filterForm(params)+taxonomyNote(params.get('review')==='1')+companyNote(params)+'<p class="public-status" role="status">'+(q?'正在搜索新闻…':'正在筛选新闻…')+'</p><div id="archiveResults"></div></div>';
  bindForm(params);
  function draw(){
  if(token!==renderId)return;
  var now=Date.now(),days=Number(params.get('days')||0),min=Number(params.get('score')||0),source=params.get('source')||'',sector=params.get('sector')||'',eventType=params.get('event')||'',company=params.get('company')||'',product=params.get('product')||'',review=params.get('review')==='1';
  var found=rows.filter(function(a){
   if(company&&!(a.related_company_ids||[]).includes(company))return false;if(product&&!(a.product_ids||[]).includes(product))return false;
   if(sector&&!(a.sectors||[]).includes(sector))return false;if(eventType&&!(a.event_types||[]).includes(eventType))return false;if(review&&!a.sector_review)return false;
   if(source&&(a.source_name||byline(a))!==source)return false;if(Number(a.score||0)<min)return false;
   if(days&&date(a)<new Date(now-days*86400000+8*3600000).toISOString().slice(0,10))return false;
   if(!selected.every(function(k){return keywords(a).includes(k);}))return false;
   var text=(title(a)+' '+a.title_original+' '+summary(a)+' '+byline(a)+' '+(a.industry_tags||[]).join(' ')+' '+(a.companies||[]).join(' ')+' '+companySearchText(a)+' '+keywords(a).join(' ')+' '+(a.sectors||[]).map(function(id){return facetLabel('sectors',id);}).join(' ')).toLowerCase();
   return terms.every(function(t){return text.includes(t)||(bodies&&bodies.has(a.id)&&bodies.get(a.id).has(t));});
  });
  var sort=params.get('sort')||(q||selected.length?'relevance':'date');
  function weight(a){return terms.reduce(function(n,t){return n+(title(a).toLowerCase().includes(t)?3:0)+(summary(a).toLowerCase().includes(t)?2:0)+(bodies&&bodies.has(a.id)&&bodies.get(a.id).has(t)?1:0);},0);}
  found.sort(function(a,b){return (sort==='score'?Number(b.score||0)-Number(a.score||0):sort==='relevance'&&terms.length?weight(b)-weight(a):0)||date(b).localeCompare(date(a))||b.id-a.id;});
  var total=found.length,size=config.page_size||20,pages=Math.max(1,Math.ceil(total/size)),requested=Number(params.get('page')||1),page=Number.isFinite(requested)?Math.max(1,Math.min(pages,Math.floor(requested))):1;
  document.querySelector('.public-status').textContent='共 '+total.toLocaleString()+' 篇 · 第 '+page+'/'+pages+' 页'+(searchPending?' · 标题与摘要结果，正在补充全文匹配…':searchLimited?' · 全文暂未载入，当前仅搜索标题、摘要与元信息；重新提交可重试。':'');
  var chips=selected.map(function(k){var p=new URLSearchParams(params);p.delete('keyword');selected.filter(function(v){return v!==k;}).forEach(function(v){p.append('keyword',v);});p.delete('page');return '<a class="applied-chip" href="'+E(href(p))+'">'+E(k)+' ×</a>';}).join('');
  chips+=['sector','event','review','company','product'].filter(function(key){return params.get(key);}).map(function(key){var p=new URLSearchParams(params);p.delete(key);p.delete('page');var label=key==='review'?'产业方向待确认':key==='company'||key==='product'?entityLabel(key,params.get(key)):facetLabel(key==='sector'?'sectors':'events',params.get(key));return '<a class="applied-chip" href="'+E(href(p))+'">'+E(label)+' ×</a>';}).join('');
  var toolbar='<div class="result-toolbar"><div class="applied">'+chips+(q||selected.length||source||min||days||sector||eventType||company||product||review?'<a class="applied-clear" href="#/archive">清空条件</a>':'')+'</div><label>排序 <select id="sortSelect"><option value="date">时间</option><option value="relevance">相关度</option><option value="score">重要性</option></select></label></div>';
  var nav='';if(pages>1){var controls=[];function link(p,label){var v=new URLSearchParams(params);v.set('page',String(p));return '<a href="'+E(href(v))+'">'+label+'</a>';}if(page>1)controls.push(link(page-1,'上一页'));for(var p=Math.max(1,page-2);p<=Math.min(pages,page+2);p++)controls.push(p===page?'<span class="current" aria-current="page">'+p+'</span>':link(p,p));if(page<pages)controls.push(link(page+1,'下一页'));nav='<nav class="pagination" aria-label="新闻分页">'+controls.join('')+'</nav>';}
  var active=document.activeElement,focusedRow=active&&active.closest?active.closest('[data-article]'):null,focusedArticle=focusedRow?focusedRow.dataset.article:null,focusedSort=active&&active.id==='sortSelect';
  document.getElementById('archiveResults').innerHTML=toolbar+(total?'<div class="results">'+found.slice((page-1)*size,page*size).map(row).join('')+'</div>'+nav:'<div class="empty"><h2>没有符合条件的情报</h2><p>试试其他关键词或调整筛选条件。</p><a class="btn btn-ghost" href="#/archive">清空筛选</a></div>');
  var focusTarget=focusedArticle?document.querySelector('[data-article=\"'+Number(focusedArticle)+'\"] a'):focusedSort?document.getElementById('sortSelect'):null;if(focusTarget)focusTarget.focus({preventScroll:true});
  var select=document.getElementById('sortSelect');select.value=sort;select.addEventListener('change',function(){var p=new URLSearchParams(params);p.set('sort',select.value);p.delete('page');location.hash=href(p).slice(1);});
  }
  draw();
  if(q){
   try{bodies=await searchBodies(terms);}catch(e){searchLimited=true;}
   searchPending=false;if(token===renderId)draw();
  }
 }
 function topics(){location.replace('topics.html');}
 async function detail(id,params,token){
  header('archive');document.body.className='page-article';showLoading('article','正在读取新闻');
  var a=await article(id);if(token!==renderId)return;endLoading();
  var en=lines(a.article_text),zh=lines(a.article_text_cn),has=en.length>0||zh.length>0,mode=params.get('view')==='cn'?'cn':'both',url=sourceURL(a.canonical_url||a.url),sourceLink=url?'<a class="text-action" href="'+E(url)+'" target="_blank" rel="noopener noreferrer">阅读原文 '+icon('arrow',16)+'</a>':'';
  var complete=readingState(a)==='full',readingLabel=complete?(zh.length&&en.length?'中英正文':zh.length?'中文正文':'新闻正文'):'原文摘录';
  document.title=title(a)+' · '+brandTitle();document.body.className='page-article'+(has?' has-body':'');
  var body='';
  if(has){body='<section class="body-section" id="body"><div class="body-toolbar"><h2>'+E(readingLabel)+'</h2><div class="reading-controls">'+(zh.length&&en.length?'<span class="seg" id="viewSeg"><button data-view="both" aria-pressed="'+String(mode==='both')+'" class="'+(mode==='both'?'on':'')+'" type="button">中英对照</button><button data-view="cn" aria-pressed="'+String(mode==='cn')+'" class="'+(mode==='cn'?'on':'')+'" type="button">只看中文</button></span>':'')+'<div class="font-control"><span>字号</span><span class="seg" id="fsSeg"><button data-fs="0.9" type="button">小</button><button data-fs="1" type="button">中</button><button data-fs="1.15" type="button">大</button></span></div></div></div>'+(!complete?'<p class="translation-note">以下为已获取的原文片段，可能不完整。</p>':!zh.length?'<p class="translation-note">以下为来源原文。</p>':'')+'<div id="articleBody" class="article-body'+(zh.length&&(mode==='cn'||!en.length)?' only-cn':'')+'">'+en.map(function(p,i){return '<div class="pair"><span class="lang-label label-en" aria-hidden="true">EN</span><p class="en" lang="en">'+E(p)+'</p>'+(zh[i]?'<span class="lang-label label-zh" aria-hidden="true">中文</span><p class="zh" lang="zh-CN">'+E(zh[i])+'</p>':'')+'</div>';}).join('')+zh.slice(en.length).map(function(p){return '<div class="pair"><span class="lang-label label-zh">中文</span><p class="zh">'+E(p)+'</p></div>';}).join('')+'</div></section>';}
  if(has&&(Number(a.score||0)<4||!complete))body='<details class="body-disclosure"><summary>'+(complete?'阅读全文':'阅读原文摘录')+'</summary>'+body+'</details>';
  var actions=(url?'<a class="btn" href="'+E(url)+'" target="_blank" rel="noopener noreferrer">阅读原文 '+icon('arrow',18)+'</a>':'')+'<button class="text-action" data-copy="summary" type="button">'+icon('copy',16)+'复制摘要</button><button class="text-action" data-copy="link" type="button">'+icon('link',16)+'复制链接</button>';
  var related=rows.filter(function(r){return r.id!==a.id&&(r.industry_tags||[]).some(function(t){return(a.industry_tags||[]).includes(t);});}).slice(0,3);
  main.innerHTML='<article class="article-shell"><a class="back-link" href="#/archive">'+icon('back',16)+'返回全部情报</a><header class="article-head"><div class="article-tags">'+(a.industry_tags||[]).slice(0,3).map(function(t){return '<span>'+E(t)+'</span>';}).join('')+'<span class="score-badge">重要性 '+E(a.score||'—')+' / 5</span>'+readingBadge(a)+(a.ai_status==='success'?'':'<span class="fallback-tag">规则打分（未经 AI）</span>')+'</div><h1 class="article-title">'+E(title(a))+'</h1>'+(a.title_original&&a.title_cn&&a.title_original!==a.title_cn?'<p class="en-title" lang="en">'+E(a.title_original)+'</p>':'')+'<div class="article-byline-row"><p class="byline">'+E(byline(a))+' · '+E(date(a))+(verified(a)?'':' 归档')+'</p><div class="header-copy-actions"><button class="text-action" data-copy="link" type="button">'+icon('link',16)+'复制链接</button>'+sourceLink+'</div></div></header>'+(!has?'<div class="article-art" aria-hidden="true"></div>':'')+'<div class="article-layout"><div class="article-reading"><section id="summary"><h2 class="reading-heading">摘要</h2>'+readingNote(a)+'<div class="summary-prose" id="summaryText">'+lines(summary(a)||'暂无摘要。').map(function(p){return '<p>'+E(p)+'</p>';}).join('')+'</div></section>'+body+'<section id="source" class="'+(has?'source-actions':'')+'"><div class="article-actions">'+actions+'</div><p class="verify-note">关键数字请回到原文核验。</p></section></div><aside class="article-aside">'+(has?'<nav class="article-toc"><h2>本文导航</h2><a href="#" data-jump="summary">摘要</a><a href="#" data-jump="body">'+E(readingLabel)+'</a><a href="#" data-jump="source">原文与来源</a></nav>':'')+'<h2>本文信息</h2><dl><dt>来源</dt><dd>'+E(byline(a))+'</dd><dt>'+(verified(a)?'发布时间':'日期')+'</dt><dd>'+E(date(a))+'</dd><dt>产业方向</dt><dd>'+E((a.sectors||[]).map(function(id){return facetLabel('sectors',id);}).join(' · ')||'待确认')+'</dd><dt>事件类型</dt><dd>'+E((a.event_types||[]).map(function(id){return facetLabel('events',id);}).join(' · ')||'未标注')+'</dd><dt>原有标签</dt><dd>'+E((a.industry_tags||[]).join(' · '))+'</dd>'+companyDetails(a)+'</dl>'+(a.sector_review?'<p class="taxonomy-note">'+E(a.sector_review_reason||'产业分类边界待确认')+'，原文与原标签均保留。</p>':'')+'</aside></div>'+(!has&&related.length?'<section class="related"><h2>继续阅读</h2><ul class="related-list">'+related.map(function(r){return '<li><a href="#/article/'+r.id+'"><div><h3 class="related-title">'+E(title(r))+'</h3><p class="related-meta">'+E(byline(r))+' · '+E(date(r))+'</p></div>'+icon('arrow')+'</a></li>';}).join('')+'</ul></section>':'')+'</article>';
  main.querySelectorAll('[data-jump]').forEach(function(link){link.addEventListener('click',function(e){e.preventDefault();var target=document.getElementById(link.dataset.jump),disclosure=target.closest('details');if(disclosure)disclosure.open=true;target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});});});
  main.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',async function(){try{await navigator.clipboard.writeText(b.dataset.copy==='summary'?summary(a):location.href);toast('已复制');}catch(e){toast('复制未完成，请手动选择文字复制');}});});
  var articleBody=document.getElementById('articleBody');
  if(articleBody){function size(v){articleBody.style.setProperty('--fs',v);main.querySelectorAll('[data-fs]').forEach(function(b){var on=b.dataset.fs===v;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});}var fs=pref('bodyFs','1');size(['0.9','1','1.15'].includes(fs)?fs:'1');main.querySelectorAll('[data-fs]').forEach(function(b){b.addEventListener('click',function(){size(b.dataset.fs);setPref('bodyFs',b.dataset.fs);});});main.querySelectorAll('[data-view]').forEach(function(b){b.addEventListener('click',function(){articleBody.classList.toggle('only-cn',b.dataset.view==='cn');main.querySelectorAll('[data-view]').forEach(function(c){c.classList.toggle('on',c===b);c.setAttribute('aria-pressed',String(c===b));});var p=new URLSearchParams(params);p.set('view',b.dataset.view);history.replaceState(null,'','#/article/'+a.id+'?'+p.toString());});});}
 }
 async function render(){if(!homeData)return;endLoading();clearCarousel();var token=++renderId,r=route();main.classList.remove('topics-paused');main.setAttribute('aria-busy','true');try{if(r.path==='/topics')topics();else if(r.path.startsWith('/article/'))await detail(Number(r.path.split('/')[2]),r.q,token);else if(r.path==='/archive')await archive(r.q,token);else home();}catch(e){if(token===renderId){endLoading();main.innerHTML='<div class="shell empty"><h1>暂时无法读取新闻</h1><p>'+E(e.message)+'</p><button class="btn" type="button" id="retryLoad">重试</button> <a class="text-action" href="#/archive">返回全部情报</a></div>';document.getElementById('retryLoad').addEventListener('click',render);}}if(token===renderId)main.setAttribute('aria-busy','false');}
 document.querySelector('.skip-link').addEventListener('click',function(e){e.preventDefault();main.setAttribute('tabindex','-1');main.focus();});
 document.getElementById('menuButton').addEventListener('click',function(){var open=document.body.classList.toggle('menu-open');this.setAttribute('aria-expanded',String(open));});
 document.addEventListener('keydown',function(e){if(e.key==='Escape'){document.body.classList.remove('menu-open');document.getElementById('menuButton').setAttribute('aria-expanded','false');}if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();var q=document.getElementById('q');if(q)q.focus();else location.hash='/archive';}});
 window.addEventListener('hashchange',function(){window.scrollTo(0,0);render();});
 function timeReady(){
 if(typeof SiteTime!=='undefined')return Promise.resolve();
 return new Promise(function(resolve,reject){var script=document.createElement('script');script.src='assets/time.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
}
 function loadingReady(){
  if(typeof SiteLoading!=='undefined')return Promise.resolve();
  return new Promise(function(resolve,reject){var script=document.createElement('script');script.src='assets/loading.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
 }
 function bootstrap(){
  main.setAttribute('aria-busy','true');
  Promise.all([timeReady(),loadingReady()]).then(function(){showLoading('catalog','正在载入最新新闻');return json('home.json');}).then(function(c){homeData=c;rows=c.articles;groups=c.groups;config=c.site;if(typeof SiteBrand!=='undefined')SiteBrand.apply(config);updateFooter(c);render();}).catch(function(e){endLoading();main.innerHTML='<div class="shell empty"><h1>新闻目录暂未载入</h1><p>'+E(e.message||'加载暂未完成')+'，请重试。</p><button class="btn" type="button" id="retryBootstrap">重试</button></div>';document.getElementById('retryBootstrap').addEventListener('click',bootstrap);main.setAttribute('aria-busy','false');});
 }
 bootstrap();
})();
