(function(root){
 'use strict';
 function parse(value){
  var text=String(value||'').trim();
  if(!text)return null;
  // SQLite CURRENT_TIMESTAMP and legacy naive timestamps are UTC.
  if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text)&&!/(Z|[+-]\d{2}:?\d{2})$/i.test(text))text=text.replace(' ','T')+'Z';
  text=text.replace(/\.(\d+)/,function(_,digits){return '.'+(digits+'000').slice(0,3);});
  var date=new Date(text);return Number.isNaN(date.getTime())?null:date;
 }
 function format(value,minute){
  if(/^\d{4}-\d{2}-\d{2}$/.test(String(value||'')))return String(value);
  var date=parse(value);if(!date)return '';
  var options={timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'};
  if(minute){options.hour='2-digit';options.minute='2-digit';options.hourCycle='h23';}
  var parts=new Intl.DateTimeFormat('en-CA',options).formatToParts(date),p={};parts.forEach(function(x){p[x.type]=x.value;});
  return p.year+'-'+p.month+'-'+p.day+(minute?' '+p.hour+':'+p.minute:'');
 }
 var api={day:function(value){return format(value,false);},minute:function(value){return format(value,true);}};
 root.SiteTime=api;if(typeof module!=='undefined')module.exports=api;
})(typeof self!=='undefined'?self:globalThis);
