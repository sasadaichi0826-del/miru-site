/* ぺーたん（1体だけ）：画面の下端から顔を出し、セクションが変わると一言。外すときは index.html の1行を消す */
(function(){
  fetch('data/site.json').then(function(r){return r.json()}).then(function(d){
    var L=(d.companion&&d.companion.lines)||{};
    var el=document.createElement('button');el.type='button';el.className='cp';el.setAttribute('aria-label','ぺーたん');
    el.innerHTML='<span class="cp-say" role="status" aria-live="polite"></span><img src="assets/img/petan.png" alt="" width="64" height="64">';
    document.body.appendChild(el);
    var say=el.querySelector('.cp-say'),timer=null,cur='',reduced=function(){return document.documentElement.dataset.motion==='reduce'||matchMedia('(prefers-reduced-motion: reduce)').matches};
    function talk(t){if(!t)return;say.textContent=t;el.classList.add('on');clearTimeout(timer);timer=setTimeout(function(){el.classList.remove('on')},4200)}
    el.onclick=function(){talk(L[cur]||'ぺたん。')};
    var io=new IntersectionObserver(function(es){es.forEach(function(e){
      if(e.isIntersecting&&e.target.id!==cur){cur=e.target.id;if(L[cur])talk(L[cur]);}
    })},{rootMargin:'-45% 0px -45% 0px'});
    Object.keys(L).forEach(function(id){var s=document.getElementById(id);if(s)io.observe(s)});
  }).catch(function(){});
})();
