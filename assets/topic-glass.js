/* Topic directory. Links and counts come from the same public browse facets. */
(function(){
 'use strict';
 const container=document.getElementById('topicGroups');
 let nav=document.getElementById('topicNav');
 if(!nav){nav=document.createElement('nav');nav.id='topicNav';nav.className='topic-nav';nav.setAttribute('aria-label','主题目录');nav.hidden=true;container.before(nav);}
 const dimensions=[
  {id:'directions',key:'sector',name:'产业方向'},
  {id:'technology',key:'keyword',name:'技术主题'},
  {id:'companies',key:'company',name:'重点企业'},
  {id:'events',key:'event',name:'事件类型'}
 ];
 const subgroupNames={'技术主题 · 计算存储':'计算与存储','技术主题 · 制造基建':'制造与基建'};
 let updateCurrent,scrollFrame=0;
 window.addEventListener('scroll',()=>{if(scrollFrame)return;scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;if(updateCurrent)updateCurrent();});},{passive:true});
 function node(tag,className,text){
  const el=document.createElement(tag);if(className)el.className=className;
  if(text!==undefined)el.textContent=text;return el;
 }
 function topicLink(item){
  const params=new URLSearchParams(item.sector?{sector:item.sector}:item.event?{event:item.event}:item.company?{company:item.company}:{keyword:item.name});
  const link=node('a','topic-link');link.href='index.html#/archive?'+params.toString();
  link.append(node('span','topic-name',item.name),node('span','topic-count',Number(item.count).toLocaleString('zh-CN')+' 篇'));
  return link;
 }
 function list(items){
  const ul=node('ul','topic-list');
  items.forEach(item=>{const li=node('li');li.append(topicLink(item));ul.append(li);});
  return ul;
 }
 function render(data){
  const fragment=document.createDocumentFragment(),navigation=document.createDocumentFragment(),sections=[];
  dimensions.forEach(dimension=>{
   const groups=data.groups.filter(group=>(group.dimension||'keyword')===dimension.key&&group.items.length);
   if(!groups.length)return;
   const section=node('section','directory-section directory-'+dimension.key);section.id=dimension.id;
   const heading=node('h2','directory-heading',dimension.name);heading.id=dimension.id+'-heading';section.setAttribute('aria-labelledby',heading.id);section.append(heading);
   const content=node('div','directory-content');
   if(dimension.key==='sector'||dimension.key==='event'){
    content.append(list(groups.flatMap(group=>group.items)));
   }else{
    content.classList.add('directory-columns');
    groups.forEach(group=>{
     const sub=node('div','directory-group');sub.append(node('h3','group-heading',subgroupNames[group.category]||group.category),list(group.items));content.append(sub);
    });
   }
   section.append(content);fragment.append(section);sections.push(section);
   const link=node('a','',dimension.name);link.href='#'+dimension.id;navigation.append(link);
  });
  if(!sections.length){fragment.append(node('p','directory-empty','暂无可浏览的主题。'));}
  container.replaceChildren(fragment);nav.replaceChildren(navigation);nav.hidden=!sections.length;
  const links=Array.from(nav.querySelectorAll('a'));
  function setCurrent(id){links.forEach(link=>{if(link.hash==='#'+id)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});}
  if(sections.length){
   setCurrent(sections[0].id);
   updateCurrent=()=>{
    const passed=sections.filter(section=>section.getBoundingClientRect().top<=140);
    setCurrent((window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-2?sections[sections.length-1]:passed[passed.length-1]||sections[0]).id);
   };
   const anchor=sections.find(section=>'#'+section.id===location.hash);
   if(anchor){anchor.scrollIntoView();setCurrent(anchor.id);}
  }
  if(data.site&&data.site.title){if(typeof SiteBrand!=='undefined')SiteBrand.apply(data.site);document.title='主题 · '+(typeof SiteBrand!=='undefined'?SiteBrand.title(data.site):data.site.title);}
  document.getElementById('archiveMeta').textContent='累计归档 '+Number(data.total).toLocaleString('zh-CN')+' 篇 · '+(data.update_label||'数据更新')+' '+SiteTime.minute(data.updated_at||data.date)+'（北京时间）'+(data.partial?' · 部分内容获取受限':'');
 }
 async function load(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  updateCurrent=null;container.setAttribute('aria-busy','true');container.replaceChildren(node('p','loading','正在载入主题…'));nav.hidden=true;
  try{
   const response=await fetch('topics-taxonomy.json',{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw new Error('Unavailable');
   const data=await response.json();if(!Array.isArray(data.groups))throw new Error('Invalid directory');
   render(data);
  }catch(error){
   const box=node('div','directory-error');box.append(node('p','',error.name==='AbortError'?'载入时间较长，请重试。':'主题暂未载入，请重试。'));
   const button=node('button','retry-button','重新载入');button.type='button';button.addEventListener('click',load);box.append(button);container.replaceChildren(box);
  }finally{clearTimeout(timer);container.setAttribute('aria-busy','false');}
 }
 load();
})();
