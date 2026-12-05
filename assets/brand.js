(function(){
 'use strict';
 function title(site){return [site.title,site.title_en].filter(Boolean).join(' ');}
 function apply(site){
  document.querySelectorAll('.wordmark,.brand').forEach(function(link){
   var name=document.createElement('span');name.className='brand-cn';name.textContent=site.title;
   var parts=[name];
   if(site.title_en){var english=document.createElement('span');english.className='brand-en';english.lang='en';english.textContent=site.title_en;parts.push(document.createTextNode(' '),english);}
   link.classList.add('brand-lockup');link.replaceChildren.apply(link,parts);
  });
 }
 window.SiteBrand={title:title,apply:apply};
})();
