/* みる語ナビ・見出し（data/site.json の sections 駆動）。外すときは index.html の1行を消す */
(function(){
  Promise.all([fetch('data/site.json').then(r=>r.json()),fetch('assets/heads.json').then(r=>r.json()).catch(function(){return {}})]).then(function(rs){var d=rs[0],HD=rs[1];
    var S=d.sections||[];
    function apply(){
      S.forEach(function(s){
        var a=document.querySelector('.nav nav a[href="#'+s.id+'"]');
        if(a&&!a.dataset.mg){a.dataset.mg=1;a.setAttribute('aria-label',s.earth);
          a.innerHTML='<span class="mg-m">'+s.miru+'</span><small class="mg-e" aria-hidden="true">'+s.earth+'</small>';}
        var h=document.querySelector('#'+s.id+' .obs-head h2');
        if(h&&!h.dataset.mg){h.dataset.mg=1;h.setAttribute('aria-label',s.earth);
          var g=HD[s.id];h.innerHTML='<small class="mg-e" aria-hidden="true">'+s.earth+'</small>'+(g?'<span class="mg-m"><svg class="mg-svg" viewBox="0 0 '+g.w+' '+g.h+'" role="img" aria-label="'+s.miru+'"><path fill="currentColor" d="'+g.d+'"/></svg></span>':'<span class="mg-m">'+s.miru+'</span>');}
      });
    }
    apply(); setTimeout(apply,600); setTimeout(apply,2000);
  }).catch(function(){});
})();
