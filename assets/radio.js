/* 音楽室：曲＝周波数。選ぶと針が動く。外すときは index.html の1行を消す */
(function(){
  fetch('data/site.json').then(function(r){return r.json()}).then(function(d){
    var M=d.music||[];if(!M.length)return;
    var list=document.getElementById('track-list'),tt=document.getElementById('turntable');
    if(!list||!tt)return;
    var min=78,max=108;
    var dial=document.createElement('div');dial.className='rd';dial.setAttribute('aria-hidden','true');
    dial.innerHTML='<div class="rd-scale"><i class="rd-needle"></i></div><p class="rd-read"><b class="rd-f">—</b> MHz <span>みるFM</span></p>';
    tt.appendChild(dial);
    var needle=dial.querySelector('.rd-needle'),f=dial.querySelector('.rd-f');
    var ticks='';for(var x=80;x<=108;x+=4)ticks+='<u style="left:'+((x-min)/(max-min)*100)+'%"><em>'+x+'</em></u>';
    dial.querySelector('.rd-scale').insertAdjacentHTML('afterbegin',ticks);
    function show(i){var m=M[i];if(!m||m.freq==null)return;
      needle.style.left=((m.freq-min)/(max-min)*100)+'%';f.textContent=m.freq.toFixed(1);}
    function tag(){list.querySelectorAll('.track').forEach(function(b){
      var i=+b.dataset.i,m=M[i];if(!m||m.freq==null||b.querySelector('.fq'))return;
      var s=document.createElement('span');s.className='fq';s.textContent=m.freq.toFixed(1)+' MHz';
      var tx=b.querySelector('.tx');(tx||b).appendChild(s);});
      var sel=list.querySelector('.track[aria-selected=true]');if(sel)show(+sel.dataset.i);}
    tag();
    new MutationObserver(tag).observe(list,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-selected']});
  }).catch(function(){});
})();
