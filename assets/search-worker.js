'use strict';
let loadedUrl='',loading=null;
function load(url){
 if(!loading||url!==loadedUrl){
  loadedUrl=url;
  loading=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
   try{
    const response=await fetch(url,{cache:'no-cache',signal:controller.signal});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json();
    if(data.schema!==1||!Array.isArray(data.shards))throw new Error('Invalid search data');
    const documents=[],queue=data.shards.slice();
    await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{
     while(queue.length){
      const path=queue.shift(),part=await fetch(new URL(path,url),{cache:'force-cache',signal:controller.signal});
      if(!part.ok)throw new Error('HTTP '+part.status);
      const shard=await part.json();if(!Array.isArray(shard.documents))throw new Error('Invalid search shard');
      documents.push(...shard.documents);
     }
    }));
    return documents;
   }finally{clearTimeout(timer);}
  })().catch(error=>{loading=null;throw error;});
 }
 return loading;
}
self.onmessage=async event=>{
 const {id,terms,url}=event.data;
 try{
  const documents=await load(url),hits=[];
  for(const [articleId,text] of documents){
   const matched=terms.filter(term=>text.includes(term));
   if(matched.length)hits.push([articleId,matched]);
  }
  self.postMessage({id,hits});
 }catch(error){self.postMessage({id,error:'全文搜索暂不可用'});}
};
