/* Standalone exploration preview. Every node is a real configured keyword. */
(function(){
'use strict';
const base='index.html',container=document.getElementById('topicGroups');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const H=430;
const layouts=[
 [[100,120,62],[290,116,79],[487,130,63],[205,295,51],[388,295,52],[70,300,44],[545,295,44]],
 [[105,121,70],[300,114,77],[493,130,58],[210,283,54],[510,314,44],[365,310,50]],
 [[108,125,80],[340,105,66],[458,262,68],[222,285,59]],
 [[205,154,91],[430,220,78]]
];
const palettes=[['#f5b57b','#d882a1'],['#88c6ec','#478ad7'],['#a4d6be','#4faeaa'],['#c2d5f0','#71b9ce']];
const vertex='attribute vec2 position;void main(){gl_Position=vec4(position,0.,1.);}';
const fragment=`precision highp float;
uniform vec2 resolution;
uniform int count;
uniform vec4 nodes[7];
uniform vec3 tint;
uniform vec3 tint2;
uniform vec2 pointer;
uniform float time;
void main(){
 vec2 p=vec2(gl_FragCoord.x/resolution.x*600.,430.-gl_FragCoord.y/resolution.y*430.);
 vec3 color=vec3(1.);float front=-1000.;
 for(int i=0;i<7;i++){
  if(i>=count)break;
  vec4 s=nodes[i];vec2 delta=(p-s.xy)/s.z;float d=dot(delta,delta);
  if(d<1.012){
   float depth=s.w+sqrt(max(0.,1.-d))*s.z;
   if(depth>front){
    front=depth;
    vec3 n=normalize(vec3(delta.x,-delta.y,sqrt(max(.001,1.-d))));
    float phase=s.w*.73;
    vec2 q=delta*.90+pointer*.035;
    float bend=sin(q.y*3.8-time*.20+phase)*.7;
    float flow=sin(q.x*3.7+bend+time*.16+phase)+cos(q.y*3.1+sin(q.x*3.5-time*.13));
    float stream=smoothstep(-.6,1.15,flow);
    float layer=.5+.5*sin(q.y*4.2-q.x*2.4+sin(q.x*3.2+time*.12)*1.2+phase);
    vec3 liquid=mix(tint,tint2,smoothstep(.15,.85,layer));
    float depthColor=.30+.43*stream;
    vec3 glass=mix(vec3(.997),liquid,depthColor);
    float edge=sqrt(d);
    float rim=pow(clamp(edge,0.,1.),8.);
    glass=mix(glass,mix(tint,tint2,.5)*.86+.13,rim*.72);
    float inner=.12*exp(-pow((flow-.05)*3.6,2.));
    glass=mix(glass,vec3(1.),inner);
    vec3 light=normalize(vec3(-.65+pointer.x*.15,.9-pointer.y*.12,1.1));
    vec3 halfLight=normalize(light+vec3(0.,0.,1.));
    float highlight=pow(max(0.,dot(n,halfLight)),78.);
    glass=mix(glass,vec3(1.),highlight*.87);
    float crescent=exp(-pow((n.x*.52+n.y*.85-.72)*26.,2.))*smoothstep(.1,.65,n.z);
    glass=mix(glass,vec3(1.),crescent*.23);
    glass=mix(glass,vec3(.995),(1.-smoothstep(.03,.72,d))*.50);
    float silhouette=1.-smoothstep(.989,1.006,d);
    color=mix(color,glass,silhouette);
   }
  }
 }
 gl_FragColor=vec4(color,1.);
}`;
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
function graphics(canvas,tint,tint2){
 let gl;
 try{
  gl=canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});
  if(!gl)return null;
  const program=gl.createProgram();gl.attachShader(program,shader(gl,gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl,gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const uniform=name=>gl.getUniformLocation(program,name);
  const u={resolution:uniform('resolution'),nodes:uniform('nodes[0]'),count:uniform('count'),pointer:uniform('pointer'),time:uniform('time')};
  gl.uniform3fv(uniform('tint'),rgb(tint));gl.uniform3fv(uniform('tint2'),rgb(tint2));
  return function(nodes,pointer,time){
   const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.25),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
   gl.uniform2f(u.resolution,w,h);gl.uniform1i(u.count,nodes.length);gl.uniform2fv(u.pointer,pointer);
   const n=new Float32Array(28);nodes.forEach((s,i)=>n.set(s,i*4));gl.uniform4fv(u.nodes,n);gl.uniform1f(u.time,time);gl.drawArrays(gl.TRIANGLES,0,6);
  };
 }catch(e){if(gl)gl.getExtension('WEBGL_lose_context')?.loseContext();return null;}
}
function scene(group,index){
 const section=document.createElement('section');section.className='group';
 const head=document.createElement('div');head.className='group-head';
 const h=document.createElement('h2');h.textContent=group.category;head.append(h);
 const total=document.createElement('span');total.className='group-count';total.textContent=group.items.length+' 个主题';head.append(total);section.append(head);
 const stage=document.createElement('div');stage.className='stage';stage.setAttribute('role','group');stage.setAttribute('aria-label',group.category);section.append(stage);
 const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');stage.append(canvas);
 const count=group.items.length;if(count>7)throw new Error('Too many topics in one group');
 const palette=palettes[group.palette_index??index%palettes.length],layout=group.dimension==='sector'?[[150,110,92],[450,110,92],[150,320,92],[450,320,92]]:['company','event'].includes(group.dimension)?[[100,115,76],[300,115,76],[500,115,76],[100,315,76],[300,315,76],[500,315,76]]:count===5?layouts[0]:layouts.slice().sort((a,b)=>a.length-b.length).find(l=>l.length>=count)||layouts[0];let hovering=-1,focused=-1,pointer=[0,0],visible=true;
 const items=group.items.map((item,i)=>{
  const a=document.createElement('a');a.className='sphere'+(layout[i][2]<45?' is-small':'');const params=new URLSearchParams(item.sector?{sector:item.sector}:item.event?{event:item.event}:item.company?{company:item.company}:{keyword:item.name});a.href=base+'#/archive?'+params.toString();a.setAttribute('aria-label',item.name+'，'+item.count+'篇');a.style.setProperty('--base',palette[0]);a.style.setProperty('--shade',palette[1]);
  const surface=document.createElement('span');surface.className='surface';surface.setAttribute('aria-hidden','true');a.append(surface);
  const caption=document.createElement('span');caption.className='caption';
  const names=item.name.split('/');
  const label=document.createElement('span');label.className='sphere-name';if(item.lines){item.lines.forEach(line=>{const span=document.createElement('span');span.className='label-line';span.textContent=line;label.append(span);});}else label.textContent=names[0];caption.append(label);
  const count=document.createElement('span');count.className='sphere-count';if(names[1]){const alias=document.createElement('span');alias.className='alias-inline';alias.textContent=names[1]+' · ';count.append(alias);}count.append(document.createTextNode(item.count+'篇'));caption.append(count);a.append(caption);
  a.addEventListener('pointerenter',()=>{hovering=i;});a.addEventListener('pointerleave',()=>{hovering=-1;});
  a.addEventListener('focus',()=>{focused=i;});a.addEventListener('blur',()=>{focused=-1;});stage.append(a);return a;
 });
 let draw=graphics(canvas,palette[0],palette[1]),lastDraw="";
 if(!draw)canvas.remove();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;stage.classList.remove('webgl-ready');canvas.style.display='none';});
 stage.addEventListener('pointermove',e=>{const r=stage.getBoundingClientRect();pointer=[(e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1];});stage.addEventListener('pointerleave',()=>{pointer=[0,0];});
 const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;},{rootMargin:'80px'});observer.observe(stage);
 let last=performance.now(),clock=0,initialized=false;const emphasis=new Float32Array(items.length);
 function frame(now){
  requestAnimationFrame(frame);if((!visible||document.hidden)&&initialized){last=now;return;}if(now-last<32&&initialized)return;
  const dt=Math.min((now-last)/1000,.08);last=now;const active=focused>=0?focused:hovering;
  if(!reduced.matches&&active<0)clock+=dt;const t=reduced.matches?0:clock;
  const nodes=[];const scale=stage.getBoundingClientRect().width/600;
  group.items.forEach((item,i)=>{
   const [x,y,r]=layout[i],phase=i*1.7+index*.9;
   const lift=reduced.matches?0:Math.sin(t*(.82+i*.045)+phase)*(15+i%3*3);
   const sway=reduced.matches?0:Math.cos(t*.47+phase)*4;
   emphasis[i]+=((active===i?1:0)-emphasis[i])*(1-Math.exp(-dt*14));
   const radius=r*(1+emphasis[i]*.055),cy=y+lift-emphasis[i]*10,cx=x+sway;
   nodes.push([cx,cy,radius,i*2]);
   const a=items[i],diameter=r*2*scale;
   a.style.left=x/6+'%';a.style.top=(y-r)/H*100+'%';
   a.style.width=diameter+'px';a.style.height=diameter+'px';
   a.style.setProperty('--diameter',diameter+'px');
   a.style.setProperty('--orb-x',sway*scale+'px');a.style.setProperty('--orb-y',(lift-emphasis[i]*10)*scale+'px');a.style.setProperty('--orb-scale',1+emphasis[i]*.055);

  });
  initialized=true;
  if(draw){const signature=JSON.stringify([nodes,pointer,t,canvas.clientWidth,canvas.clientHeight]);if(signature!==lastDraw){draw(nodes,pointer,t);lastDraw=signature;}stage.classList.add('webgl-ready');}
 }
 requestAnimationFrame(frame);return section;
}
function timeReady(){
 if(typeof SiteTime!=='undefined')return Promise.resolve();
 return new Promise(function(resolve,reject){var script=document.createElement('script');script.src='assets/time.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});
}
timeReady().then(()=>fetch('topics-taxonomy.json',{cache:'no-store'})).then(r=>{if(!r.ok)throw new Error();return r.json();}).then(data=>{
 if(data.site&&data.site.title){document.querySelectorAll('.brand,.footer-brand').forEach(el=>{el.textContent=data.site.title;});document.title='主题 · '+data.site.title;}
 const note=document.getElementById('taxonomyNote');if(note){note.textContent='产业方向依据现有标签与标题摘要整理。企业入口合并中英文名称，并包含旗下团队与产品关联；同篇只计一次，各入口篇数不可相加。';if(data.review_count){const a=document.createElement('a');a.href=base+'#/archive?review=1';a.textContent='查看待确认 '+data.review_count+' 篇';note.append(document.createTextNode(' '),a);}}
 container.replaceChildren(...data.groups.map(scene));container.setAttribute('aria-busy','false');
 document.getElementById('archiveMeta').textContent='累计归档 '+data.total.toLocaleString()+' 篇 · '+(data.update_label||'数据更新')+' '+SiteTime.minute(data.updated_at||data.date)+'（北京时间）'+(data.partial?' · 部分内容获取受限':'');
}).catch(()=>{container.setAttribute('aria-busy','false');container.innerHTML='<p class="loading">主题暂未载入，请刷新重试。</p>';});
})();
