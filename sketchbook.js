(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const panel = byId('sketchbook');
  const canvas = byId('ink-paper');
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const ink = document.createElement('canvas');
  ink.width = w;
  ink.height = h;
  const layer = ink.getContext('2d');
  const tip = byId('paper-tip');
  const paper = window.JournalPaper;
  const pet = window.WindowPet;
  const stampKeys = Object.keys(paper.names);
  const sheet = new Image();
  const strip = panel.querySelector('.stamp-strip');
  const palette = panel.querySelector('.pencils');
  const status = byId('paper-status');
  const undo = byId('undo-mark'), redo = byId('redo-mark');
  const clear = byId('clear-paper'), rubber = byId('rubber'), save = byId('save-paper');
  const storage = 'window-journal:doodle:' + location.pathname;
  const colors = [
    ['靛蓝', '#405687'], ['松绿', '#4f7965'], ['胭脂', '#cc6374'],
    ['蜜橙', '#d58735'], ['紫藤', '#8d72b4'], ['墨色', '#373740']
  ];
  const prompts = [
    '画一扇窗，让我看看你那边的天空。',
    '给刚折好的纸鹤，添一条飞行路线吧。',
    '今天的心情，像一颗什么颜色的星星？',
    '给小鲸鱼画一片刚好够大的海。',
    '挑一枚银杏贴纸，把它变成小裙子。',
    '画一盏台灯，送给还没睡的自己。',
    '在茶杯上画一朵会下雨的云。',
    '画下你今天遇到的第一件小事。',
    '给月亮寄封信，信封里装点什么呢？'
  ];
  let tool = 'pen', color = 0, chosen = null;
  let pointer = null, stroke = null, preview = null;
  let history = [], future = [];
  let loaded = false, imageReady = false, dirty = false, persistence = true;
  let cursor = null, nextSave, prevPrompt = -1, lastSpeaker = 0;
  const clamp = (n,max) => Math.max(0, Math.min(max, n));
  const message = text => { status.textContent = text; };

  const paperBase = document.createElement('canvas');
  paperBase.width = w;
  paperBase.height = h;
  const bg = paperBase.getContext('2d');
  bg.fillStyle = '#fffaf0';
  bg.fillRect(0,0,w,h);
  bg.fillStyle = '#a68e613e';
  for (let x=24;x<w;x+=48) for(let y=30;y<h;y+=48) {
    bg.beginPath();
    bg.arc(x,y,1.8,0,Math.PI*2);
    bg.fill();
  }

  function drawStamp(g, mark) {
    if (!imageReady) return;
    const cell = sheet.naturalWidth / 3;
    const size = 235;
    const half = size / 2;
    const x = clamp(mark.x - half, w-size) + half;
    const y = clamp(mark.y - half, h-size) + half;
    const index = stampKeys.indexOf(mark.icon);
    g.save();
    g.translate(x,y);
    g.rotate(mark.tilt);
    g.shadowColor = '#58412c34';
    g.shadowBlur = 6;
    g.shadowOffsetY = 5;
    g.drawImage(sheet, index%3*cell, Math.floor(index/3)*cell, cell, cell, -half, -half, size, size);
    g.restore();
  }

  function drawLine(g, mark) {
    const points = mark.points;
    const [x,y] = points[0];
    g.save();
    g.globalCompositeOperation = mark.kind === 'erase' ? 'destination-out' : 'source-over';
    g.lineWidth = mark.kind === 'erase' ? 64 : 8;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = colors[mark.color][1];
    g.beginPath();
    g.moveTo(x,y);
    for(let i=1;i<points.length-1;i++) {
      const [a,b] = points[i], [c,d] = points[i+1];
      g.quadraticCurveTo(a,b,(a+c)/2,(b+d)/2);
    }
    if (points.length>1) g.lineTo(...points[points.length-1]);
    else g.lineTo(x+.1,y);
    g.stroke();
    g.restore();
  }

  function apply(g, mark) {
    if (mark.kind === 'clear') g.clearRect(0,0,w,h);
    else if (mark.kind === 'stamp') drawStamp(g,mark);
    else drawLine(g,mark);
  }

  // Keep finished strokes separate. An eraser affects the ink but never the paper grain.
  function render(clean = false) {
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(ink,0,0);
    if (!clean && stroke) apply(ctx,stroke);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(paperBase,0,0);
    ctx.globalCompositeOperation = 'source-over';
    if (!clean && preview && chosen) {
      ctx.globalAlpha = .62;
      drawStamp(ctx,preview);
      ctx.globalAlpha = 1;
    }
    if (!clean && cursor) {
      ctx.save();
      ctx.strokeStyle = '#355f68';
      ctx.setLineDash([8,6]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cursor.x,cursor.y,tool==='erase'?32:19,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
    }
    const empty = !history.length || history[history.length-1].kind === 'clear';
    tip.hidden = !empty || !!stroke || !!preview || !!cursor;
    save.disabled = empty || !!stroke;
    clear.disabled = empty;
    undo.disabled = !history.length;
    redo.disabled = !future.length;
  }

  function replay() {
    layer.clearRect(0,0,w,h);
    let start = history.length - 1;
    while(start >= 0 && history[start].kind !== 'clear') start--;
    for(let i=start+1;i<history.length;i++) apply(layer,history[i]);
    render();
  }

  function valid(mark) {
    if (!mark || typeof mark !== 'object') return false;
    if (mark.kind === 'stamp') return stampKeys.includes(mark.icon) && [mark.x,mark.y,mark.tilt].every(Number.isFinite);
    if (mark.kind === 'clear') return true;
    return ['pen','erase'].includes(mark.kind) && Number.isInteger(mark.color) && !!colors[mark.color] &&
      Array.isArray(mark.points) && mark.points.length && mark.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  }

  function load() {
    if (loaded) return;
    loaded = true;
    try {
      const stored = JSON.parse(localStorage.getItem(storage) || '[]');
      if (Array.isArray(stored)) history = stored.filter(valid);
    } catch { persistence = false; message('仅本次有效，请另存图片'); }
    sheet.onload = () => { imageReady = true; replay(); };
    sheet.onerror = () => message('贴纸加载失败，请刷新');
    // A file: image has an opaque origin and would block canvas PNG export.
    if (location.protocol === 'file:') {
      const loader = document.createElement('script');
      loader.src = 'assets/stationery-local.js';
      loader.onload = () => {
        sheet.src = window.DoodleSheet;
        delete window.DoodleSheet;
      };
      loader.onerror = sheet.onerror;
      document.head.append(loader);
    } else sheet.src = 'assets/stationery.webp';
    replay();
  }
  function persist() {
    clearTimeout(nextSave);
    if (!dirty || !persistence) return;
    try {
      // Keep the current page only, including after a reversible clear.
      let start = history.length - 1;
      while(start >= 0 && history[start].kind !== 'clear') start--;
      if (start+1 === history.length) localStorage.removeItem(storage);
      else localStorage.setItem(storage, JSON.stringify(history.slice(start+1)));
      dirty = false;
      message('草稿已在本机保存');
    } catch { message('未能保存草稿，请另存图片'); }
  }
  function changed() {
    dirty = true;
    clearTimeout(nextSave);
    nextSave = setTimeout(persist,420);
    if (!persistence) message('仅本次有效，请另存图片');
  }
  function commit(mark) {
    apply(layer,mark);
    history.push(mark);
    future=[];
    render();
    changed();
  }
  function step(from,to) {
    if (pointer!==null || !from.length) return;
    to.push(from.pop());
    preview=null;
    replay();
    changed();
  }
  function setTool(next,stamp=null) {
    if (pointer!==null) return;
    tool = next;
    chosen = stamp;
    preview = null;
    canvas.dataset.tool = tool;
    for (const [i,btn] of Array.from(palette.children).entries()) {
      btn.setAttribute('aria-pressed',String(tool==='pen' && i===color));
    }
    for (const btn of strip.children) btn.setAttribute('aria-pressed',String(btn.dataset.choice===stamp));
    rubber.setAttribute('aria-pressed',String(tool==='erase'));
    if (loaded) render();
  }
  function follow(x,y) {
    pet.look(x/w*1.35-.25,.25-y/h*.97,true);
  }
  function point(e) {
    const box=canvas.getBoundingClientRect();
    return {x:Math.round(clamp((e.clientX-box.left)*w/box.width,w)),y:Math.round(clamp((e.clientY-box.top)*h/box.height,h))};
  }
  function newStamp({x,y}) {
    return {kind:'stamp',icon:chosen,x,y,tilt:((stampKeys.indexOf(chosen)+history.length)%5-2)*.053};
  }
  function begin(pos,id) {
    if (pointer!==null) return;
    pointer=id;
    if (tool==='stamp') {
      if (!imageReady) { pointer=null; message('正在准备贴纸…'); return; }
      preview=newStamp(pos);
    } else stroke={kind:tool, color, points:[[pos.x,pos.y]]};
    follow(pos.x,pos.y);
    render();
  }
  function move(pos) {
    if (tool==='stamp') preview=newStamp(pos);
    else if (stroke) {
      const last=stroke.points[stroke.points.length-1];
      if (Math.hypot(pos.x-last[0],pos.y-last[1])>1) stroke.points.push([pos.x,pos.y]);
    }
    follow(pos.x,pos.y);
    render();
  }
  function finish(cancel=false) {
    if (pointer===null) return;
    const applied=stroke||preview;
    pointer=null; stroke=null; preview=null;
    if (cancel || !applied) { render(); return; }
    commit(applied);
    if (applied.kind==='stamp') {
      pet.play('TapBody',paper.names[applied.icon]+'，贴好啦！');
    } else if (applied.kind==='pen' && Date.now()-lastSpeaker>12000) {
      lastSpeaker=Date.now();
      pet.say('我也在本子上悄悄记了一笔。');
    }
  }
  canvas.addEventListener('pointerdown',e=>{
    if (e.button!==0 || pointer!==null) return;
    e.preventDefault();
    cursor=null;
    canvas.setPointerCapture(e.pointerId);
    begin(point(e),e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if (e.pointerId!==pointer && !(pointer===null && tool==='stamp' && e.pointerType==='mouse')) return;
    cursor=null;
    move(point(e));
  });
  canvas.addEventListener('pointerup',e=>{
    if (e.pointerId!==pointer) return;
    move(point(e));
    finish();
  });
  canvas.addEventListener('pointerleave',()=>{ if (pointer===null) { preview=null;render(); } });
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)finish();});
  canvas.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)finish(true);});
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key)) return;
    e.preventDefault();
    if(pointer!==null && pointer!=='keys')return;
    cursor ||= {x:w/2,y:h/2};
    const length=e.shiftKey?60:14;
    if(e.key==='Enter' || e.key===' ') {
      if (e.repeat) return;
      if (pointer==='keys') finish();
      else { begin(cursor,'keys');if (chosen) finish(); }
    } else {
      cursor.x=clamp(cursor.x+(e.key==='ArrowLeft'?-length:e.key==='ArrowRight'?length:0),w);
      cursor.y=clamp(cursor.y+(e.key==='ArrowUp'?-length:e.key==='ArrowDown'?length:0),h);
      move(cursor);
    }
  });
  canvas.addEventListener('blur',()=>{if(pointer==='keys')finish();cursor=null;preview=null;render();});
  colors.forEach(([name,hex],index)=>{
    const btn=document.createElement('button');
    btn.type='button';
    btn.title=name+'画笔';
    btn.setAttribute('aria-label',btn.title);
    btn.style.setProperty('--ink-color',hex);
    btn.addEventListener('click',()=>{color=index;setTool('pen');});
    palette.append(btn);
  });
  paper.picker(strip,key=>{
    if(chosen===key) setTool('pen');
    else {
      setTool('stamp',key);
      message('轻点画纸，或拖动再松手');
    }
  });
  setTool('pen');
  undo.addEventListener('click',()=>step(history,future));
  redo.addEventListener('click',()=>step(future,history));
  clear.addEventListener('click',()=>{if(pointer===null){commit({kind:'clear'});message('已清空，可撤销');}});
  rubber.addEventListener('click',()=>setTool(tool==='erase'?'pen':'erase'));
  panel.addEventListener('keydown',e=>{
    if ((e.ctrlKey || e.metaKey) && ['z','y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      (e.shiftKey||e.key.toLowerCase()==='y'?redo:undo).click();
    }
  });
  panel.querySelector('[data-play="inspire"]').addEventListener('click',()=>{
    prevPrompt=(prevPrompt+1+Math.floor(Math.random()*(prompts.length-1)))%prompts.length;
    pet.play('TapHead',prompts[prevPrompt]);
  });
  save.addEventListener('click',()=>{
    if (!imageReady && history.some(mark => mark.kind === 'stamp')) {
      message('请等贴纸加载后再保存');
      return;
    }
    persist();
    render(true);
    try {
      const a=document.createElement('a');
      a.download='窗边涂鸦-'+new Date().toLocaleDateString('sv-SE')+'.png';
      a.href=canvas.toDataURL('image/png');
      a.click();
      pet.play('TapBody','留住这一页啦！');
    } catch { message('图片保存失败，草稿仍在'); }
    render();
  });
  document.addEventListener('click',e=>{
    if (!e.target.closest('[data-sketch-open]') || panel.open) return;
    load();
    render();
    panel.showModal();
    panel.scrollTop=0;
    pet.sync();
    if (document.documentElement.dataset.whale==='still') pet.say('今天我是一枚会换装的贴纸。');
  });
  panel.addEventListener('close',()=>{
    finish();
    preview=null;cursor=null;
    persist();
    pet.sync();
  });
  window.addEventListener('pagehide',persist);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
  // The three printed symbols on the character's drawing mat work as shortcuts.
  byId('desk-pet').addEventListener('click',e=>{
    if (!e.detail) return;
    const rect=e.currentTarget.getBoundingClientRect();
    const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
    if (y<.74||y>.88||x<.24||x>.65) return;
    e.stopImmediatePropagation();
    if (x<.39) undo.click();
    else if (x<.505) setTool('pen');
    else setTool('erase');
  },true);
})();
