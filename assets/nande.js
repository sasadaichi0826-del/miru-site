/* 「なんで？」ボタン：気になる所に「？」→ 付箋 → 右下の観察ノートに集まる。外すときは index.html の1行を消す */
(function(){
  var KEY='miru.nande.opened', opened=[];
  try{opened=JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(opened))}catch(e){}}
  fetch('data/site.json').then(function(r){return r.json()}).then(function(d){
    var N=(d.nande||[]);
    if(!N.length)return;
    var note=document.createElement('button');note.type='button';note.className='nd-note';
    var pop=document.createElement('div');pop.className='nd-pop';pop.hidden=true;pop.setAttribute('role','dialog');
    document.body.appendChild(note);document.body.appendChild(pop);
    var list=document.createElement('div');list.className='nd-list';
    var foot=document.querySelector('footer.sleep');
    if(foot){var gn=foot.querySelector('.good-night');foot.insertBefore(list,gn||null);}
    function count(){return opened.filter(function(id){return N.some(function(n){return n.id===id})}).length}
    function render(){
      note.textContent='きょうみつけた なんで？ '+count()+'/'+N.length;
      var got=N.filter(function(n){return opened.indexOf(n.id)>=0});
      list.innerHTML=got.length?'<p class="nd-h">きょう集めた なんで？</p><ul>'+got.map(function(n){return '<li><b>'+n.q+'</b><br><span>'+n.a+'</span></li>'}).join('')+'</ul>':'';
    }
    function close(){pop.hidden=true;pop.dataset.id=''}
    function open(n,btn){
      if(opened.indexOf(n.id)<0){opened.push(n.id);save();render();}
      pop.dataset.id=n.id;
      pop.innerHTML='<p class="nd-q">'+n.q+'</p><p class="nd-a">'+n.a+'</p><button type="button" class="nd-x" aria-label="とじる">×</button>';
      pop.hidden=false;
      var r=btn.getBoundingClientRect(),w=Math.min(300,innerWidth-24);
      pop.style.width=w+'px';
      pop.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';
      pop.style.top=Math.min(r.bottom+10,innerHeight-160)+'px';
      pop.querySelector('.nd-x').onclick=close;
    }
    N.forEach(function(n){
      var t=document.querySelector(n.target);if(!t)return;
      var b=document.createElement('button');b.type='button';b.className='nd-btn';b.textContent='?';
      b.setAttribute('aria-label','なんで？ '+n.q);
      b.onclick=function(e){e.stopPropagation();pop.dataset.id===n.id&&!pop.hidden?close():open(n,b)};
      (t.tagName==='H2'?t.parentElement:t).appendChild(b);
    });
    note.onclick=function(){if(foot)foot.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};
    document.addEventListener('click',function(e){if(!pop.hidden&&!pop.contains(e.target))close()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});
    render();
  }).catch(function(){});
})();
