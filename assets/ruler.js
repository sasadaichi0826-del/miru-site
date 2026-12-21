/* 137cm定規：スクロール位置を表示（上端=頭、下端=くつ）。外すときは index.html の1行を消す */
(function(){
  var H=137;
  var marks=[{p:0,n:'ベレー'},{p:.28,n:'リボン'},{p:.6,n:'トースト'},{p:1,n:'くつ'}];
  var el=document.createElement('div');el.className='ruler';el.setAttribute('aria-hidden','true');
  var t='';for(var c=0;c<=H;c+=1){var big=c%10===0;if(c%5===0)t+='<u class="'+(big?'b':'')+'" style="top:'+((1-c/H)*100)+'%"></u>';}
  marks.forEach(function(m){t+='<span class="rl-m" style="top:'+(m.p*100)+'%">'+m.n+'</span>'});
  el.innerHTML='<div class="rl-line">'+t+'<i class="rl-pin"><b class="rl-cm">137</b></i></div>';
  document.body.appendChild(el);
  var pin=el.querySelector('.rl-pin'),cm=el.querySelector('.rl-cm'),tick=0;
  function upd(){tick=0;
    var max=document.documentElement.scrollHeight-innerHeight,p=max>0?Math.min(1,Math.max(0,scrollY/max)):0;
    pin.style.top=(p*100)+'%';cm.textContent=Math.round(H*(1-p));}
  addEventListener('scroll',function(){if(!tick)tick=requestAnimationFrame(upd)},{passive:true});
  addEventListener('resize',upd);upd();
})();
