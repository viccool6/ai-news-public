/* Same glass material as the approved topic page, scoped to loading feedback. */
(function(root){
'use strict';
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
  const render=function(nodes,pointer,time){
   const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.25),w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
   gl.uniform2f(u.resolution,w,h);gl.uniform1i(u.count,nodes.length);gl.uniform2fv(u.pointer,pointer);
   const n=new Float32Array(28);nodes.forEach((s,i)=>n.set(s,i*4));gl.uniform4fv(u.nodes,n);gl.uniform1f(u.time,time);gl.drawArrays(gl.TRIANGLES,0,6);
  };
  render.dispose=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();return render;
 }catch(e){if(gl)gl.getExtension('WEBGL_lose_context')?.loseContext();return null;}
}

function mount(container,kind,title){
 const article=kind==='article',palette=article?['#a4d6be','#4faeaa']:['#88c6ec','#478ad7'];
 const box=document.createElement('div');box.className='shell empty loading-view '+(article?'loading-article':'loading-catalog');
 box.setAttribute('role','status');box.setAttribute('aria-live','polite');
 const orb=document.createElement('div');orb.className='loading-glass';orb.setAttribute('aria-hidden','true');
 const surface=document.createElement('span');surface.className='loading-surface';orb.append(surface);
 const canvas=document.createElement('canvas');canvas.className='loading-canvas';canvas.width=112;canvas.height=80;orb.append(canvas);box.append(orb);
 const heading=document.createElement('h1');heading.textContent=title;box.append(heading);
 const note=document.createElement('p');note.className='loading-note';note.textContent=article?'正在读取这篇新闻，请稍候。':'正在读取新闻列表，请稍候。';box.append(note);
 container.replaceChildren(box);
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');let draw=null,alive=true,frameId=0,last=0,clock=0;
 function paint(now){
  if(!alive)return;
  if(!document.hidden&&now-last>=32){
   clock+=Math.min((now-last)/1000,.08);last=now;
   if(draw){const t=reduced.matches?0:clock;draw([[300+Math.cos(t)*4,215+Math.sin(t*2.1)*12,180,0]],[0,0],t);box.classList.add('loading-webgl');}
  }
  if(draw&&!reduced.matches)frameId=requestAnimationFrame(paint);
 }
 function visibility(){box.classList.toggle('loading-paused',document.hidden);}
 function motion(){cancelAnimationFrame(frameId);last=performance.now()-40;clock=0;paint(performance.now());}
 function lost(event){event.preventDefault();if(!alive)return;draw=null;cancelAnimationFrame(frameId);box.classList.remove('loading-webgl');}
 canvas.addEventListener('webglcontextlost',lost);document.addEventListener('visibilitychange',visibility);reduced.addEventListener('change',motion);
 visibility();motion();
 const warmup=setTimeout(()=>{if(alive&&!document.hidden){draw=graphics(canvas,...palette);motion();}},180);
 const slow=setTimeout(()=>{if(alive)note.textContent='加载时间稍长，请稍候。';},6000);
 return function(){alive=false;clearTimeout(warmup);clearTimeout(slow);cancelAnimationFrame(frameId);document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',motion);canvas.removeEventListener('webglcontextlost',lost);if(draw)draw.dispose();};
}
root.SiteLoading={mount};
})(typeof self!=='undefined'?self:globalThis);
