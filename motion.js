(() => {
  'use strict';
  const stage = document.querySelector('.stage');
  const layout=window.SenseLayout;
  const viewport = stage.parentElement;
  const experience = document.getElementById('experience');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - (1 - clamp(t)) ** 4;
  const smooth = t => (t = clamp(t), t * t * (3 - 2 * t));
  const between = (t, a, b) => clamp((t - a) / (b - a));
  const byId = id => document.getElementById(id);
  const layer = (node, id) => node.querySelector('[data-layer="' + id + '"]');

  // Hold and travel are measured in viewport heights. Native scroll is authoritative.
  const cues = [
    ['hero',0,2.80], ['city',.46,1.56], ['main-button',.39,1.08],
    ['voice-button',.38,1.16], ['spring-clip',.42,1.57], ['usb-c',.42,2.32],
    ['camera',.32,.82], ['depth',.32,.82], ['infrared',.055,3.36],
    ['entrance',.06,.68], ['dialogue-1',.055,.16], ['dialogue-2',.34,.16],
    ['dialogue-4',.09,.12], ['dialogue-5',.41,.15], ['dialogue-8',.135,.69],
    ['sound-map',.10,1.98], ['spatial-audio',.47,.74], ['voice-control',.47,.74],
    ['bone-conduction',.47,.74], ['open-ear',.055,1.10], ['fits',.075,1.24],
    // Spend a short stretch of scroll at each finished pose. Keep the
    // distance between landmarks unchanged, with no automatic advance.
    ['dock',.12,1.155], ['alignment',.12,.785], ['charging',.12,1.02],
    ['kits',.045,.82], ['faq',.72,1.55], ['demo',.65,.96], ['footer',0,0]
  ];
  let length = 0;
  const steps = cues.map(([id, hold, travel]) => {
    const step = {id, node: byId(id.startsWith('dialogue-')?'dialogue-1':id), hold, travel, start: length};
    length += hold + travel;
    return step;
  });
  const sceneMap = new Map(steps.map(step => [step.id, step]));
  const at=id=>sceneMap.get(id).start;
  const anchor=id=>at(id)+.035;
  let height, scale, request = 0, intro = true, introStart = 0;
  let focusTarget='',focusEdge='',loop='';
  let visible = new Set();
  let lastVisible = new Set();
  const changed = new Map();
  function paint(node, prop, value) {
    if (!node) return;
    if (!changed.has(node)) changed.set(node, new Map());
    const styles = changed.get(node);
    if (!styles.has(prop)) styles.set(prop, node.style.getPropertyValue(prop));
    node.style.setProperty(prop, value);
  }
  function restore() {
    for (const [node, props] of changed) {
      for (const [prop, value] of props) {
        if (value) node.style.setProperty(prop, value);
        else node.style.removeProperty(prop);
      }
    }
    changed.clear();
  }
  function size() {
    height = viewport.clientHeight || innerHeight;
    previousPosition=-1;
    const wasDesktop=layout.compact===false;
    layout.resize(viewport.clientWidth,height);
    if(wasDesktop && layout.compact){
      // Release desktop line breaks once. Keep the first mask and its
      // animation playhead so rotation does not replay the entrance.
      const touched=new Set();
      for(const rows of stage.querySelectorAll('.copy-rows:has(.copy-mask + .copy-mask)')){
        const first=rows.firstElementChild;
        first.firstElementChild.textContent=rows.textContent;
        rows.replaceChildren(first);
        touched.add(rows.closest('.scene') || stage);
      }
      for(const scene of touched){
        const track=tracks.get(scene);
        if(track)track.keys=track.keys.filter(k=>k.node.isConnected);
        window.SenseNavigation.prepareLabels(scene);
      }
    }
    window.SenseNavigation.fold(scrollY>0,true);
    const sx=viewport.clientWidth/1920,sy=height/1080;
    scale=Math.min(sx,sy);
    const fill=Math.max(sx,sy);
    inkX=scale/sx;inkY=scale/sy;heroDirty=true;
    stillCloud=null;
    drawCityTiles();
    const dimensions={'--stage-x':sx,'--stage-y':sy,'--ink-x':scale/sx,'--ink-y':scale/sy,
      '--fill-x':fill/sx,'--fill-y':fill/sy,'--fit-to-fill':scale/fill};
    for(const [name,value] of Object.entries(dimensions))stage.style.setProperty(name,value);
    experience.style.height = Math.ceil((length + 1) * height) + 'px';
    schedule();
  }
  function show(node, level, accessible) {
    node.classList.add('is-visible');
    visible.add(node);
    node.style.zIndex = level;
    node.inert = !accessible;
  }
  const decoded = new WeakMap();
  function prepareImages(scene) {
    if (!decoded.has(scene)) {
      const images=[...scene.querySelectorAll('img')].filter(image=>{
        // The surrounding grid is still fully masked during the lens zoom.
        if(scene.id==='city' && image.closest('.city-tiles')){
          image.loading='eager';return false;
        }
        const poster=image.closest('[data-poster]');
        if(!poster || scene.id==='hero')return true;
        const classes=document.documentElement.classList;
        if(classes.contains('has-'+poster.dataset.poster))return false;
        return !classes.contains('has-shell') || !poster.classList.contains('pose-poster');
      });
      for(const image of images)image.loading='eager';
      const pending=images.length?Promise.allSettled(images.map(image=>image.decode())).then(schedule):Promise.resolve();
      decoded.set(scene,pending);
    }
    return decoded.get(scene);
  }
  let fontsReady=false;
  Promise.allSettled(['400 18px Inter','500 64px Inter','700 28px Inter','500 16px "Geist Mono"','600 192px Archivo'].map(face=>document.fonts.load(face))).then(()=>{
    fontsReady=true;schedule();
  });
  const typeObserver=new ResizeObserver(entries=>{
    for(const entry of entries){
      if(entry.contentRect.height>0)entry.target.style.setProperty('--text-height',entry.contentRect.height+'px');
    }
  });
  function prepareCopy(scene) {
    if (scene.dataset.prepared) return;
    scene.dataset.prepared = 'true';
    for (const p of scene.querySelectorAll('.copy')) {
      if(p.firstElementChild?.classList.contains('copy-rows'))continue;
      const content = p.textContent;
      const style = getComputedStyle(p);
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
      const lines = [];
      if (!layout.compact && p.offsetHeight > lineHeight * 1.5 && p.firstChild?.nodeType === 3 && style.whiteSpace !== 'nowrap') {
        const text = p.firstChild, range = document.createRange();
        let top = -Infinity, line = '';
        for (const match of content.matchAll(/\S+\s*/g)) {
          range.setStart(text, match.index);
          range.setEnd(text, match.index + match[0].trimEnd().length);
          const y = range.getBoundingClientRect().top;
          if (y - top > lineHeight * scale * .55 && line) { lines.push(line.trimEnd()); line = ''; }
          line += match[0];
          top = y;
        }
        if (line) lines.push(line.trimEnd());
      }
      if (!lines.length) lines.push(content);
      const rows=document.createElement('span');
      rows.className='copy-rows';
      const align=style.textAlign;
      rows.style.setProperty('--text-origin',align==='center'?'50%':align==='right'||align==='end'?'100%':'0%');
      if(style.fontFamily.includes('Geist Mono'))rows.classList.add('mono');
      rows.replaceChildren(...lines.map((text,index) => {
        const mask = document.createElement('span'), ink = document.createElement('span');
        mask.className = 'copy-mask'; ink.className = 'copy-line'; ink.textContent = text + (index < lines.length-1 ? ' ' : '');
        mask.append(ink);
        return mask;
      }));
      p.replaceChildren(rows);
      if(rows.offsetHeight)rows.style.setProperty('--text-height',rows.offsetHeight+'px');
      typeObserver.observe(rows);
    }
    window.SenseNavigation.prepareLabels(scene);
  }
  // Entry is a scroll threshold, but the animation runs to completion on its own.
  const entrances={
    city:.50,'main-button':.90,'voice-button':.84,'spring-clip':.86,'usb-c':.87,
    camera:.61,depth:.20,infrared:.20,'sound-map':.76,
    'spatial-audio':.96,'voice-control':.96,'bone-conduction':.96,'open-ear':.96,
    fits:.86,dock:.81,alignment:.94,charging:.86,kits:.88
  };
  function reveal(scene,ready){
    if(!(scene.id in entrances))return;
    if(!scene.dataset.timed){
      scene.dataset.timed='true';
      let delay=scene.querySelector('.hardware-copy')?160:0;
      const optics=!!scene.querySelector('.optic-body');
      for(const row of scene.querySelectorAll('.copy-line')){
        const label=row.closest('.copy');
        const fixed=label.style.top==='41px' && scene.id!=='city' && !optics;
        if(row.closest('.dock-progress,.stereo') || (fixed && scene.id!=='kits' && !row.closest('[data-name^="Посадка /"]')))continue;
        let start=delay;
        if(scene.id==='kits'){
          start=fixed?465:520;
          const card=row.closest('[data-select-kit]');
          if(card){
            const index=[...card.querySelectorAll('.copy')].indexOf(label);
            start=([540,590,650,725,700,765][index]??765)+Number(card.dataset.selectKit)*46;
          }
        }
        if(scene.id==='fits')start=label.getAttribute('role')==='heading'?40:315;
        if(scene.id==='city')start=label.closest('.projection')?0:180;
        if(optics){
          // The index and spectrum label travel with the card. They share
          // the title's mask timing, even after an orientation change.
          start=label.matches('.optic-note')?125:label.closest('.optic-body')&&!label.matches('[role=heading]')?65:0;
        }
        row.classList.add('rise-in');
        row.style.setProperty('--delay',start+'ms');
        delay+=88;
      }
    }
    scene.classList.toggle('entered',ready);
    // Keep an interruptible playhead. Reversing during a stagger rewinds
    // only the rows that actually appeared, without re-starting the others.
    let track=tracks.get(scene);
    if(!track){
      const keys=[];
      const add=(node,start,duration,apply)=>keys.push({node,start,duration,apply});
      if(scene.querySelector('.hardware-copy')){
        add(scene,0,320,(el,q)=>{track.veil=q;});
      }
      const power=!!scene.querySelector('.dock-details');
      const duration=power?280:scene.querySelector('.optic-body')?360:scene.id==='kits'?390:590;
      for(const row of scene.querySelectorAll('.rise-in')){
        add(row,parseFloat(row.style.getPropertyValue('--delay')),duration,(el,q)=>{
          el.style.transform='translateY('+130*(1-q)+'%)';
        });
      }
      for(const node of scene.querySelectorAll('.stereo'))add(node,640,420,(el,q)=>el.style.opacity=q);
      scene.querySelectorAll('.leader').forEach((el,i)=>{
        const start=power?35+i*100:parseFloat(el.style.getPropertyValue('--delay'))+i*680;
        add(el,start,power?305:1000,leader);
      });
      if(scene.id==='kits'){
        for(const card of scene.querySelectorAll('[data-select-kit]')){
          const start=Number(card.dataset.selectKit)*80;
          for(const rule of card.querySelectorAll('.kit-rule,[data-name="Линия"]')){
            add(rule,start,290,(n,q)=>n.style.scale=q+' 1');
          }
          add(card.querySelector('[data-name="Разделение характеристик"]'),start+190,240,(n,q)=>n.style.scale='1 '+q);
        }
      }
      track={keys,end:Math.max(1,...keys.map(k=>k.start+k.duration)),time:0};
      tracks.set(scene,track);
    }
    const entering=ready && !lastVisible.has(scene);
    const goal=ready?track.end:0;
    const dt=Math.max(0,Math.min(90,stamp-(track.last??stamp)));
    track.last=stamp;
    // A previous scene coming back from behind a panel is already composed.
    if(reduced.matches || (entering && scene===currentBase && reversing))track.time=goal;
    else if(!lastVisible.has(scene))track.time=0;
    else track.time+=clamp(goal-track.time,-dt*2,dt);
    // On a brisk pass finish the callouts within the still range.
    // Mouse, touch and keyboard remain free to reverse at any point.
    if(ready && scene===currentBase && scene.querySelector('.dock-details')){
      const step=sceneMap.get(scene.id);
      track.time=Math.max(track.time,track.end*smooth(between(displayed,step.start,step.start+step.hold)));
    }
    if(!ready && reverseLimit<1)track.time=Math.min(track.time,track.end*reverseLimit);
    if(track.time!==goal)schedule();
    for(const k of track.keys){
      const q=between(track.time,k.start,k.start+k.duration);
      if(k.q===q)continue;
      k.q=q;k.apply(k.node,k.apply===leader?q:smooth(q));
    }
  }
  const tracks=new WeakMap();
  let currentBase,reversing=false,reverseLimit=1;
  function leader(el,q){
    const dot=el.querySelector('circle'),path=el.querySelector('path'),caption=el.querySelector('span');
    dot.style.scale=smooth(between(q,0,.19));
    path.style.strokeDashoffset=1-smooth(between(q,.18,.7));
    caption.style.opacity=smooth(between(q,.7,1));
  }
  for(const [i,dot] of [...document.querySelectorAll('[data-name^="Импульс"]')].entries()){
    dot.style.animationDelay=(i*315)+'ms';
  }
  const dialogue=byId('dialogue-1');
  const messages=[...dialogue.querySelector('.messages').children];
  const status=dialogue.querySelector('.voice-status span');
  // Every slide ends with a complete line of dialogue. The camera, beam,
  // pointer and message share a playhead, including on the way back.
  const scans=[...dialogue.querySelectorAll('.scanner')];
  const tags=[...dialogue.querySelectorAll('.tag')];
  const dialogueStops=['entrance','dialogue-2','dialogue-4','dialogue-5','dialogue-8','sound-map'].map(anchor);
  const [,askDoor,foundDoor,askNumber,foundNumber]=dialogueStops;
  // Double only the sweep. The frame, pointer, pauses and reply keep their
  // original durations. Map linked poses back to the longer slide as well.
  const sweepStart=.10,sweepEnd=.50,extraSweep=sweepEnd-sweepStart;
  const scanDuration=ms=>ms*(1+extraSweep);
  const scanMark=t=>(t+extraSweep*between(t,sweepStart,sweepEnd))/(1+extraSweep);
  function scanProgress(position,start,end){
    const time=between(position,start,end)*(1+extraSweep);
    return time-extraSweep*between(time,sweepStart,sweepEnd+extraSweep);
  }
  const dialogueLinks=[at('dialogue-1')+.01,askDoor,mix(askDoor,foundDoor,scanMark(.20)),foundDoor,
    askNumber,mix(askNumber,foundNumber,scanMark(.20)),mix(askNumber,foundNumber,scanMark(.965)),foundNumber];
  const dialogueMark=id=>dialogueLinks[Number(id.match(/^dialogue-(\d)$/)?.[1])-1];
  function conversation(position){
    const first=between(position,at('dialogue-1'),askDoor);
    const door=scanProgress(position,askDoor,foundDoor);
    const second=between(position,foundDoor,askNumber);
    const number=scanProgress(position,askNumber,foundNumber);
    const phase=number>=.98?'dialogue-complete':number>=.56?'number-found':number>=.02?'reading-sign':
      second>=.37?'listening':door>=.56?'entrance-found':door>=.02?'locating-entrance':
      first>=.08?'listening':'voice-assist';
    if(dialogue.dataset.phase!==phase){
      dialogue.dataset.phase=phase;
      status.textContent=phase.replaceAll('-',' ').toUpperCase();
    }
    const lines=[between(first,.16,.91),between(door,.86,.96),between(second,.50,.92),between(number,.86,.96)];
    dialogue.dataset.dialogue=lines.filter(q=>q>0).length;
    messages.forEach((bubble,i)=>{
      const q=smooth(lines[i]);
      bubble.style.opacity=q;
      bubble.style.translate='0 '+12*(1-q)+'px';
      bubble.setAttribute('aria-hidden',String(!q));
    });
    scans.forEach((el,i)=>{
      const t=i?number:door;
      // One full sweep from the lower edge to the top and back.
      // The cosine slows the beam at both edges before it fades out.
      const frame=smooth(between(t,.035,.095));
      const sweep=between(t,sweepStart,sweepEnd);
      const beam=1-smooth(between(t,sweepEnd,.55));
      const bar=el.querySelector('i');
      el.style.opacity=i?frame:frame*beam;
      bar.style.top=(50+44*Math.cos(2*Math.PI*sweep))+'%';
      bar.style.opacity=el.querySelector('b').style.opacity=i?beam:1;

      // A pause on each side of the pointer separates it from scan and speech.
      const tag=tags[i],cue=between(t,.60,.80);
      const opacity=cue===0?0:i?1:1-smooth(between(second,.035,.28));
      tag.style.opacity=opacity;
      tag.setAttribute('aria-hidden',String(!opacity));
      leader(tag,cue);
      tag.querySelector('span').style.transform='translateY('+7*(1-smooth(between(cue,.7,1)))+'px)';
    });
  }
  for(const wave of document.querySelectorAll('.wave,.channel')){
    const group=wave.matches('.channel')?document.createElement('span'):wave;
    if(group!==wave){group.className='waveform';wave.append(group);}
    for(const [i,h] of [5,13,24,17,7].entries()){
      const bar=document.createElement('i');
      bar.style.height=h+'px';bar.style.animationDelay=(-.126*i)+'s';group.append(bar);
    }
  }
  // The text column uses a single uniform transform so each 20px Figma gap
  // follows the type instead of independently following viewport height.
  for(const group of document.querySelectorAll('[data-name^="Посадка /"]')){
    const column=document.createElement('div');column.className='portrait-copy';
    for(const n of [...group.children]){
      if(!['748px','790px','874px','938px'].includes(n.style.top))continue;
      n.style.left=parseFloat(n.style.left)-52+'px';n.style.top=parseFloat(n.style.top)-748+'px';
      column.append(n);
    }
    group.append(column);
  }

  const plate=document.createElement('canvas');
  plate.className='product-transition';plate.width=1920;plate.height=1080;plate.setAttribute('aria-hidden','true');
  stage.append(plate);
  const ctx=plate.getContext('2d');
  const studio=window.SenseStudio,shots=window.SenseShots;
  const hasExterior=()=>studio.has('shell')||studio.has('clip');
  function prepareModels(id){
    const step=sceneMap.get(id);
    if(!step)return;
    if(step.start>=at('city') && step.start<=at('infrared'))studio.prepare('clip');
    if(step.start>=at('usb-c') && step.start<=at('entrance'))prepareContours();
    if(step.start>=at('usb-c'))studio.prepare('accessories');
  }
  function translate(node,x,y){
    if(layout.mobile){x*=layout.sx;y*=layout.sy;}
    paint(node,'translate',x.toFixed(2)+'px '+y.toFixed(2)+'px');
  }
  function roundedWindow(cx,cy,w,h,r,rx=r,ry=r){
    if(layout.mobile){
      const {sx,sy}=layout;
      return 'inset('+(cy-h/2)*sy+'px '+(1920-cx-w/2)*sx+'px '+(1080-cy-h/2)*sy+'px '+(cx-w/2)*sx+'px round '+rx*sx+'px / '+ry*sy+'px)';
    }
    return 'inset('+(cy-h/2)+'px '+(1920-cx-w/2)+'px '+(1080-cy-h/2)+'px '+(cx-w/2)+'px round '+rx+'px / '+ry+'px)';
  }
  // Masks are measured in the same square pixels as the 3D meshes.
  function cityExit(t){
    const u=between(t,.045,.43)*2;
    const unit=layout.mobile?Math.min(layout.w*.70/36,layout.h*.59/52)/scale:12.2;
    // Reach the face of the clip at u=1 without easing to a stop there.
    const cover=1.15*Math.max(1920/(36*inkX),1080/(52*inkY));
    const radius=v=>unit*1.18*v*v/(v+.18);
    const z=radius(u)+Math.max(0,cover-radius(2))*smooth(u-1);
    return roundedWindow(960,540,36*z*inkX,52*z*inkY,0,8*z*inkX,8*z*inkY);
  }
  function demoMask(t){
    // Isotropic radius with continuous acceleration, including the first pixels.
    const end=Math.hypot(layout.w,layout.h)*.54;
    const start=Math.min(layout.w*.22,layout.h*.19);
    const r=start*smooth(between(t,0,.35))+(end-start)*smooth(between(t,.165,.46));
    return roundedWindow(960,540,3.8*r/layout.sx,2*r/layout.sy,0,r/layout.sx,r/layout.sy);
  }
  function portrait(scene,t,start,end){
    // Move the object to the photograph before opening the aperture.
    // The photograph never moves. Fit against the farthest corner.
    const pad=layout.mobile && scene.id==='spatial-audio' ? layout.pad : null;
    const cx=pad?pad.x/layout.sx:960,cy=pad?pad.y/layout.sy:540;
    const x=Math.max(cx,1920-cx)/inkX,y=Math.max(cy,1080-cy)/inkY;
    const r=171,half=149.5,k=r*r-half*half;
    // On tall screens the far corner meets the flat edge, not the arc.
    // All aspect ratios reach the last exposed pixel at the same progress.
    const fit=x*r<=half*y ? y/r : (x*x+y*y)/(Math.sqrt(x*x*r*r+k*y*y)+x*half);
    const z=fit*smooth(between(t,start,end));
    // Even on an immediate reversal no unmasked headline can leak through.
    paint(scene.querySelector('[data-name^="Посадка /"]'),'opacity',smooth(between(t,end,1)));
    paint(scene,'clip-path',roundedWindow(cx,cy,641*z*inkX,342*z*inkY,0,r*z*inkX,r*z*inkY));
  }
  window.SenseShapes={cityExit,demo:demoMask};
  const bg=layer(byId('city'),'634:13055'),street=layer(byId('city'),'634:13056');
  // One 2×4 stream supplies the surrounding tiles. The center stays independent
  // so the walk never restarts when the other clips become visible.
  const walkFilm=street.querySelector('video'), tileFilm=bg.querySelector('video');
  const tilePoster=bg.querySelector('img'), tiles=bg.querySelector('canvas').getContext('2d');
  // Horizontal focal points keep the subjects in view on portrait screens.
  const tileFocus=[.64,.405,.20,.33,.45,.68,.50,.59];
  // Map each source clip to a grid cell. Row three shows bridge, station, cane.
  const tileTargets=[0,1,2,3,5,8,7,6];
  const frame=document.createElement('canvas');
  frame.width=1280;frame.height=1440;
  const frameContext=frame.getContext('2d',{alpha:false});
  function drawCityTiles(){
    const playing=!reduced.matches && !tileFilm.paused && tileFilm.readyState>=2;
    if(!playing && !tilePoster.naturalWidth)return;
    const source=playing?frame:tilePoster;
    if(playing)frameContext.drawImage(tileFilm,0,0);
    const w=640*inkY,h=360*inkX;
    for(let i=0;i<tileTargets.length;i++){
      const target=tileTargets[i];
      tiles.drawImage(source,(i%2)*640+(640-w)*tileFocus[i],(i>>1)*360+(360-h)/2,
        w,h,(target%3)*640,Math.floor(target/3)*360,640,360);
    }
  }
  tilePoster.addEventListener('load',drawCityTiles);
  if(tileFilm.requestVideoFrameCallback){
    const paintFrame=()=>{
      drawCityTiles();
      tileFilm.requestVideoFrameCallback(paintFrame);
    };
    tileFilm.requestVideoFrameCallback(paintFrame);
  }else tileFilm.addEventListener('timeupdate',drawCityTiles);
  tileFilm.addEventListener('error',drawCityTiles);
  walkFilm.addEventListener('playing',()=>walkFilm.classList.add('playing'));
  walkFilm.addEventListener('error',()=>walkFilm.classList.remove('playing'));
  // Let the first paint, fonts and scanner take priority over the street film.
  function bufferWalk(){
    if(reduced.matches || walkFilm.hasAttribute('src'))return;
    walkFilm.preload='auto';
    walkFilm.src=walkFilm.dataset.loop;
  }
  let videoMode=0;
  function cityVideos(mode){
    if(reduced.matches || document.hidden)mode=0;
    if(videoMode===mode)return;
    videoMode=mode;
    for(const video of [walkFilm,tileFilm]){
      const on=mode===2 || (mode===1 && video===walkFilm);
      if(!on){video.pause();continue;}
      if(!video.paused)continue;
      video.muted=true;
      if(!video.hasAttribute('src'))video.src=video.dataset.loop;
      video.play().catch(()=>{}); // The corresponding WebP stays visible if autoplay is blocked.
    }
    if(reduced.matches)drawCityTiles();
  }
  const total=layer(byId('city'),'634:13060');
  const people=new Intl.NumberFormat('en-US');
  function streetSequence(a,b,t){
    const l=shots.lens(t), reveal=smooth(between(t,0,.115));
    // The user controls the framing independently of video playback.
    const grid=smooth(between(t,.58,.99));
    paint(b,'opacity',reveal);paint(b,'z-index',6);
    const diameter=Math.max(2,l.w*reveal);
    paint(b,'clip-path',roundedWindow(l.cx,l.cy,diameter,l.h*reveal,0,l.h*.5*reveal*inkX/inkY,l.h*.5*reveal));
    // Keep the solo film on screen before the grid begins to retreat.
    // The full-resolution center tile and the eight neighbors share the same scale.
    const magnification=mix(3,1,grid);
    const opening=easeOut(between(t,.015,.47));
    const width=t<.50?mix(480,1920,opening):640*magnification;
    paint(street,'transform','translate('+(l.cx-960)*(layout.mobile?layout.sx:1)+'px,'+(l.cy-540)*(layout.mobile?layout.sy:1)+'px) scale('+width/640+')');
    paint(bg,'transform','scale('+magnification+')');paint(bg,'opacity',smooth(between(t,.51,.58)));
    paint(layer(b,'634:13057'),'opacity',.52*easeOut(between(t,.44,.53)));
    const count=Math.round(47000000*grid);
    total.classList.toggle('at-key',count===47000000);
    const counter=total.querySelector('.copy-line'),value=people.format(count);
    if(counter.textContent!==value)counter.textContent=value;
    const fallback=layer(a,'628:12568');
    if(!hasExterior()){
      paint(fallback,'left',(l.cx-216)+'px');paint(fallback,'top',(l.bodyY-302)+'px');
      paint(fallback,'transform','scale('+l.zoom+')');paint(fallback,'transform-origin','center');
    }
    for(const n of a.querySelectorAll('.audience,.wordmark,[data-layer="628:12571"],[data-layer="628:12583"],[data-layer="628:12584"]'))paint(n,'opacity',1-smooth(between(t,0,.18)));
  }
  // Keep the scanner in screen space. Only the returns on the product follow
  // its orthographic scale. A hit has a flight time, flash and afterglow.
  const packed=Uint8Array.from(atob(window.SenseLidar || ''),c=>c.charCodeAt(0));
  const samples=[];
  let seed=341941;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<packed.length;i+=6){
    const x=758+(packed[i]+256*packed[i+1])/16, y=268+(packed[i+2]+256*packed[i+3])/16;
    const sx=random()*2016-48, sy=random()*1134-27;
    samples.push({x,y,sx,sy,size:packed[i+4]/16,alpha:packed[i+5]/255,
      birth:random()*.415,flight:.021+random()*.041,lag:random()*.105,phase:random()*6.283,
      drift:6+random()*15,depth:random()});
  }
  // Use the approved scanner SVG as a set of destinations, not a second cloud.
  let inkX=1,inkY=1,contours=[];
  let contoursRequested=false;
  function prepareContours(){
    if(contoursRequested)return;
    contoursRequested=true;
    fetch('assets/entrance-contours.svg').then(r=>r.text()).then(svg=>{
      contours=[...svg.matchAll(/M([\d.]+) ([\d.]+)H/g)].map(([,x,y])=>[+x,+y]);
      if(contours.length){
        // Give every remaining return a nearby location on the same edges.
        const count=contours.length;
        for(let i=count;i<samples.length;i++){
          const [x,y]=contours[i%count],d=samples[i];
          contours.push([x+2.4*Math.cos(d.phase),y+2.4*Math.sin(d.phase)]);
        }
        byId('entrance').classList.add('live-returns');
        schedule();
      }
    }).catch(()=>{}); // The original still is also the offline fallback.
  }

  // The outline is local to the page. Extra surface samples never block the counter.
  let streetPoints;
  function loadWalk(){
    if(!intro || !samples.length || !window.SenseWalk)return;
    const {outline,edges}=window.SenseWalk();
    if(outline.length!==samples.length)return;
    streetPoints={outline,edges,detail:null,arrival:-1};
    // Start the optional detail layer after the first paint.
    setTimeout(()=>{
      if(!intro)return;
      fetch('assets/walk.bin?v=4',{priority:'high'}).then(r=>r.ok?r.arrayBuffer():null).then(buffer=>{
        if(!streetPoints || buffer?.byteLength!==samples.length*1.5*Uint32Array.BYTES_PER_ELEMENT)return;
        streetPoints.detail=new Uint32Array(buffer);
      }).catch(()=>{}); // The local outline can complete the entire animation.
    },270);
  }

  function scanStreet(context,t){
    const {mobile,w,h,sx,sy}=layout;
    const [cx,cy,unit]=mobile?layout.hero:[967,570,11.6];
    const k=unit/11.6,dotScale=mobile?Math.max(1,k):1;
    const street=streetPoints;
    if(street?.detail && street.arrival<0 && t<.44)street.arrival=t;
    // A single focal length preserves circular clocks on every aspect ratio.
    // The canopy, side wings and paving extend beyond the photographic frame.
    const landscape=smooth(between(w/h,.83,1.56));
    const spacing=Math.min(h*mix(.93,1.105,landscape)/941,w/714);
    const pixelX=spacing/sx,pixelY=spacing/sy;
    const horizon=540+mix(26,90,landscape)*pixelY;
    // Keep a branch in the upper frame when the portrait crop loses the tree trunk.
    const canopy=mobile?Math.max(0,636-horizon/pixelY):0;
    context.fillStyle='#fff';
    function project(points,layer){
      const extra=layer!==0;
      const count=points?points.length:samples.length;
      const arrived=layer===1?Math.max(.052,street.arrival):0;
      // Preserve the last half of the intro if detail arrives on a slow connection.
      const windowLength=extra?Math.min(.354,.49-arrived):.275;
      const revealTime=(t-arrived)/windowLength;
      if(revealTime<=0 && points)return;
      for(let i=0;i<count;i++){
        const d=samples[i%samples.length];
        if(layer===2 && d.depth>.37)continue;
        let x=cx+(d.x-967)*inkX*k,y=cy+(d.y-570)*inkY*k;
        let light=d.alpha*.87,size=d.size*dotScale,clock=false;
        if(points && t<.97){
          // Seeded per point, independent of position and frame rate.
          // Let the outline emerge first, then fill in the surface texture.
          let opacity=1;
          if(revealTime<1){
            const jitter=extra?d.lag/.105:d.birth/.415;
            const start=.84*(extra?jitter:jitter*jitter);
            opacity=smooth((revealTime-start)/(d.flight*2.4));
            if(!opacity)continue;
          }
          // Packed coordinates in the extended reference plane, inverse depth and reflectance.
          const bits=points[i],u=(bits&4095)-1200,v=(bits>>>12&2047)-430;
          const z=(bits>>>23&31)/31,brightness=(bits>>>28)/15;
          // Anchor each return to the same screen position until assembly.
          const dx=960+(u-836)*pixelX;
          const leaves=v<235 && u<1008?canopy*(1-smooth(between(v,60,235))):0;
          const dy=horizon+(v+leaves-616)*pixelY;
          if((extra || t<=.50) && (dx<-14 || dx>1920 || dy<-14 || dy>1080))continue;
          const lag=.128*Math.max(0,1-Math.abs(u-836)/836)+.084*z+d.lag*.36;
          const lift=between(t,.50+lag,.76+lag*.82);
          const gather=smooth(lift);
          const strength=extra?1-smooth(lift*1.95):1;
          if(!strength)continue;
          const twist=gather*(1-gather)*d.drift*6;
          const angle=d.phase+t*4.2;
          x=gather?mix(dx,x,gather)+twist*Math.cos(angle):dx;
          y=gather?mix(dy,y,gather)+twist*Math.sin(angle):dy;
          if(x<-20 || x>1920 || y<-20 || y>1080)continue;
          clock=(u-1094)**2+(v-266)**2<39**2 && gather<.02;
          const corner=between(x,mobile?820:418,mobile?970:607);
          const counter=mobile?between(912-y,0,47):between(841-y,0,128);
          const header=mix(between(y,57,123),1,between(Math.min(x,1920-x),mobile?Math.min(790,220/sx):256,mobile?Math.min(960,278/sx):420));
          const footer=mix(between(1030-y,0,74),1,between(1920-x,mobile?580:184,mobile?790:340));
          const mask=Math.min(header,footer,mix(counter,1,corner));
          const glow=clock?Math.min(1,brightness*1.38):brightness;
          light=mix(glow*mask,light,gather)*strength*opacity;
          size=mix((2.02+glow*.95+z*.22)*spacing/scale,size,gather);
        }else if(!points){
          // Even without scan data, reveal the device in place, never a full-screen scatter.
          light*=smooth(between(t,d.birth*.73,.67+d.lag));
        }
        if(light<=.006)continue;
        context.globalAlpha=light;
        if(clock)context.fillStyle='#ff671c';
        context.fillRect(x,y,size*inkX,size*inkY);
        if(clock)context.fillStyle='#fff';
      }
    }
    project(street?.outline,0);
    if(street && t<.86){
      if(street.arrival>=0)project(street.detail,1);
      project(street.edges,2);
    }
    context.globalAlpha=1;
  }

  function scanDoor(context,t){
    context.fillStyle='#fff';
    const fade=smooth(between(t,.395,.5));
    let index=0;
    const {mobile,sx:ax,sy:ay,doorScale,doorX,doorY}=layout;
    const [centerX,centerY,unit]=mobile?layout.hero:[967,570,11.6];
    // Register every point directly to the same camera as the hero.
    const k=unit/11.6;
    for(const d of samples){
      const a=d.phase+t*(12+6*d.depth);
      const x=centerX+(d.x-967)*inkX*k,y=centerY+(d.y-570)*inkY*k;
      const sx=d.sx+d.drift*Math.cos(a);
      const sy=d.sy+d.drift*Math.sin(a);
      const u=1-smooth(between(t,.465+d.lag,.65+d.lag));
      const twist=u*(1-u)*d.drift*5;
      let px=mix(sx,x,u)+twist*Math.cos(a),py=mix(sy,y,u)+twist*Math.sin(a);
      let opacity=fade;
      const point=contours[index++],gather=smooth(between(t,.685+d.lag,.94+d.lag*.51));
      if(point){
        const dx=mobile?(doorX+point[0]*doorScale)/ax:1440+(point[0]-1440)/inkY;
        const dy=mobile?(doorY+point[1]*doorScale)/ay:540+(point[1]-540)/inkX;
        const curl=gather*(1-gather)*d.drift*6;
        px=mix(px,dx,gather)+Math.cos(a*1.6)*curl;
        py=mix(py,dy,gather)+Math.sin(a*1.3)*curl;
      }else opacity*=1-gather;
      if(mobile)opacity*=1-.53*gather;
      context.globalAlpha=Math.min(1,opacity*(d.alpha*(.87+.09*Math.sin(2*a)*(1-u))));
      const size=d.size*(mobile?Math.max(1,k):1);
      context.fillRect(px,py,size*inkX,size*inkY);
    }
    context.globalAlpha=1;
  }
  let scattering=false;
  function scatter(t) {
    if(t<.395 || reduced.matches)return;

    scattering=true;
    scanDoor(ctx,t);
  }
  function transition(a,b,t){
    const p=smooth(t);
    if(reduced.matches){paint(b,'opacity',t>=.5?1:0);return;}
    if(a.id==='hero'){streetSequence(a,b,t);return;}
    const sameProduct=['main-button','voice-button','spring-clip'].includes(a.id);
    if(a.id==='dock'||a.id==='alignment'){
      paint(b,'background-color','transparent');
      for(const scene of [a,b]){
        const incoming=scene===b;
        for(const n of scene.children){
          if(n.hasAttribute('data-poster'))continue;
          const fixed=(n.matches('p')&&n.style.top==='41px')||n.style.display==='contents';
          if(fixed){
            const indicator=n.style.display==='contents';
            for(const item of indicator?n.children:[n]){
              paint(item,'opacity',incoming?0:1);
              if(indicator&&!incoming&&item.tagName==='DIV')translate(item,(layout.mobile?(layout.w-2*layout.gap+12)/3/layout.sx:191)*smooth(between(t,.11,.86)),0);
            }
            continue;
          }
          const q=incoming?1:1-smooth(between(t,0,.16));
          paint(n,'opacity',q);
        }
      }

      return;
    }
    if(sameProduct){
      paint(b,'background-color','transparent');
      const fade=.14;
      for(const child of a.children)paint(child,'opacity',1-smooth(between(t,0,fade)));
      for(const child of b.children){
        const poster=child.hasAttribute('data-poster');
        paint(child,'opacity',poster?smooth(t):smooth(between(t,.77,.84)));
      }
      return;
    }
    if(a.id==='city'){
      paint(a.querySelector('.projection'),'opacity',1-smooth(between(t,.045,.21)));
      if(!hasExterior())paint(b.querySelector('[data-poster]'),'opacity',smooth(between(t,.27,.39)));
      paint(b,'clip-path',cityExit(t));return;
    }
    if(['usb-c','camera','depth','infrared'].includes(a.id)){
      const first=a.id==='usb-c',last=a.id==='infrared';
      const progress=first?between(t,.54,1):last?between(t,0,.25):t;
      const q=smooth(progress);
      // Stack the original and the incoming card edge to edge, including the photograph.
      for(const scene of [a,b]){
        if((scene===b&&last)||(scene===a&&first))continue;
        const incoming=scene===b;
        if(incoming)paint(scene,'background-color','transparent');
        for(const n of scene.children){
          if(n.hasAttribute('data-poster'))continue;
          if(n.style.left==='52px'){
            if(!incoming)paint(n,'opacity',1-smooth(between(progress,0,.45)));
            else paint(n,'opacity',smooth(between(progress,.45,.85)));
          }else if(last){
            // Carry the entire IR card off the right edge, including its captions.
            translate(n,(layout.mobile?1920:800)*q,0);
          }else if(layout.mobile&&!first){
            translate(n,1920*((incoming?1:0)-q),0);
          }else translate(n,0,1080*((incoming?1:0)-q));
        }
      }
      if(first)for(const n of a.children)paint(n,'opacity',1-smooth(between(t,0,.14)));
      if(last){
        const dark=smooth(between(t,.40,.49));
        paint(a,'background-color','rgb('+mix(250,16,dark)+' '+mix(249,17,dark)+' '+mix(245,16,dark)+')');
        paint(b,'opacity',smooth(between(t,.745,.972)));scatter(t);
      }
      return;
    }
    if(b===dialogue){
      paint(b,'opacity',smooth(between(t,.07,.87)));

      return;
    }
    if(b.id==='sound-map'){
      translate(a,-1920*p,0);translate(b,1920*(1-p),0);return;
    }
    if(b.id==='spatial-audio'){
      for(const child of a.children){
        if(!child.hasAttribute('data-poster'))paint(child,'opacity',1-smooth(between(t,0,.32)));
      }
      paint(b,'z-index',5);portrait(b,t,.62,.955);
      return;
    }
    if(['voice-control','bone-conduction','open-ear'].includes(b.id)){
      // The matching corner labels stay at full contrast on both sides.
      const out=1-smooth(between(t,.015,.345));
      for(const node of a.querySelectorAll('.portrait-copy,.photo-details,.stereo')){
        paint(node,'opacity',out);
      }
      portrait(b,t,0,.955);return;
    }
    if(b.id==='fits'){
      const slide=smooth(between(t,0,1));
      translate(b,1920*(1-slide),0);translate(a,-1920*slide,0);
      return;
    }
    if(a.id==='fits'){
      if(t>=.8){
        paint(b,'z-index',5);
        if(studio.has('dock'))paint(b,'background-color','transparent');
      }
      paint(a,'z-index',3);paint(a,'background-color','transparent');
      [...a.children].slice(0,2).forEach((panel,i)=>{
        const q=(i?1:-1)*smooth(between(t,0,.80));
        translate(panel,layout.mobile?0:960*q,layout.mobile?540*q:0);
      });
      return;
    }
    if(b.id==='kits'){
      paint(b,'background-color','transparent');
      for(const child of a.children){
        if(child.matches('.dock-progress')){
          for(const n of child.children)translate(n,0,124*smooth(between(t,0,.61)));
        }else paint(child,'opacity',1-smooth(between(t,0,.18)));
      }
      for(const [i,card] of [...b.querySelectorAll('[data-select-kit]')].entries()){
        const [x,y,q]=shots.kitShift(t,layout.mobile?[1,0,2][i]:i);
        translate(card,x,y);paint(card,'opacity',q);
      }
      return;
    }
    if(b.id==='demo'){
      paint(b,'clip-path',demoMask(t));
      const q=shots.demoSlide(t);
      if(layout.mobile)translate(layer(b,'807:29279'),0,1080*(1-q));
      else {translate(layer(b,'807:29279'),960*(1-q),0);translate(layer(b,'807:29278'),480*(1-q),0);}
      return;
    }
    if(b.id==='faq'){translate(b,0,1080*(1-p));paint(b,'z-index',6);return;}
    if(b.id==='footer'){
      paint(b,'z-index',6);
      const q=smooth(between(t,0,.91));
      translate(b,0,1080*(1-q));return;
    }
  }
  const rotationLabels={
    fits:['752:7676','752:7699'],
    kits:['791:27260']
  };
  let loopTime=0,loopStamp=0,returnAngle=0;
  function rotation(scene,angle){
    for(const id of rotationLabels[scene.id]||[]){
      const value=layer(scene,id)?.querySelector('.copy-line');
      if(!value)continue;
      const label=String(Math.floor(angle)).padStart(3,'0')+'°';
      const text=scene.id==='kits'?'COMPARE KITS   /   '+label:label+' / 360°';
      if(value.textContent!==text)value.textContent=text;
    }
  }

  function resetVisible() {
    restore();
    if(scattering){ctx.clearRect(0,0,1920,1080);scattering=false;}
    lastVisible = visible;
    visible = new Set();
  }
  function commitVisible() {
    studio.start?.();
    for (const node of lastVisible) {
      if (!visible.has(node)) { node.inert=true;node.classList.remove('is-visible','entered'); }
    }
  }
  let displayed=0,filtered=0,stamp=0,snap=true;
  let previousPosition=-1;
  function updateModels(a,b,t,now){
    const showFits=(a.id==='fits'&&t<.81)||(a.id==='open-ear'&&t>0);
    const showKits=a.id==='kits'||(a.id==='charging'&&t>.42);
    const showDemo=a.id==='demo'||(a.id==='faq'&&t>.58);
    const spin=showFits?'fits':showKits?'kits':showDemo?'demo':'';
    if(loop!==spin){
      loop=spin;
      loopTime=returnAngle=0;
      loopStamp=now;
    }
    const assembling=showKits&&a.id==='charging'&&t<.87;
    const delta=now-loopStamp;
    if(!assembling&&delta<120 && (!showDemo||a.id==='demo'||t>.99))loopTime+=delta;
    loopStamp=now;
    let angle=0;
    if(showFits||showKits){
      // Ease into a constant turn rate. Stop the clock below the kit entrance
      // threshold, so a reverse scroll unwinds to the exact charging pose.
      const u=clamp(loopTime/850),ramp=850*u*u*u*(1-u*.5);
      if(!assembling){
        angle=(ramp+Math.max(0,loopTime-850))*(showFits?.026:.021)%360;
        returnAngle=angle>180?angle-360:angle;
      }else angle=returnAngle*smooth(between(t,.42,.87));
      rotation(byId(spin),(angle+360)%360);
    }
    const seconds=showDemo&&a.id==='faq'?loopTime*smooth(between(t,.58,.98)):loopTime;
    const veil=Math.max((tracks.get(a.node)?.veil||0)*(1-smooth(t/.14)),
      t>0?(tracks.get(b.node)?.veil||0)*smooth(between(t,.77,.84)):0);
    shots.paint(a.id,b?.id,t,angle,seconds,veil);
    if(spin&&!assembling && (!showDemo || a.id==='demo'||t>.99))schedule();
  }
  const ir=sceneMap.get('infrared');
  const storyStart=at('entrance'),storyEnd=at('sound-map')+sceneMap.get('sound-map').hold;
  const inStory=y=>y>=storyStart-1.5/height && y<=storyEnd+1.5/height;
  const portraits=['spatial-audio','voice-control','bone-conduction','open-ear'];
  let ride=null,wheelStep=null,lastNative=0,headerHidden=false,returning=false;
  function glide(to,ms,mask=false,from=scrollY/height){
    if(reduced.matches){
      ride=null;scrollTo(0,to*height);snap=true;schedule();return;
    }
    ride={from,to,started:performance.now(),ms,mask};
    schedule();
  }
  function rideFrame(now){
    if(!ride)return;
    if(ride.y!==undefined && Math.abs(ride.y-scrollY)>2){
      // A scrollbar drag, focus jump or external navigation wins.
      ride=null;
      return;
    }
    const {from,to,ms,started,mask}=ride;
    const t=clamp((now-started)/Math.max(ms,1));
    const y=mix(from,to,mask?t:smooth(t));
    // Keep the photograph still. Repeated scrollTo calls can move the sticky
    // viewport a frame behind the beam. Commit only the finished slide.
    if(ride.span?.story && t<1){
      schedule();
      return y;
    }
    scrollTo(0,y*height);ride.y=scrollY;snap=true;
    if(t===1){
      // A reverse reveal ends on the same still as the start of the hold.
      // Restore its anchor to avoid a dead wheel gesture on the way back.
      if(ride.rest!=null && ride.rest!==to)scrollTo(0,ride.rest*height);
      ride=null;
    }
    else schedule();
  }
  // The scene itself eases its mask or translation. Drive just that part
  // of the timeline, then land within the still range of the requested card.
  function cardSpan(id,ms,begin=0,end=1){
    const step=sceneMap.get(id),edge=step.start+step.hold;
    const next=steps[steps.indexOf(step)+1];
    const left=edge+step.travel*begin,right=edge+step.travel*end;
    return {left,right,edge,ms,low:begin?left:step.start,high:end<1?right:next.start+next.hold,
      back:anchor(id),forward:end<1?right:anchor(next.id)};
  }
  // Keep the original scroll length. Each gesture plays one interval,
  // independent of the distance travelled by a wheel or finger.
  const storySpans=[1520,scanDuration(2680),800,scanDuration(2420),800].map((ms,i)=>{
    const left=dialogueStops[i],right=dialogueStops[i+1];
    return {story:true,ms,left,right,edge:left,back:left,forward:right,
      low:i===0?storyStart:left,high:right===dialogueStops.at(-1)?storyEnd:right};
  });
  const spans=[
    cardSpan('usb-c',800,.54),cardSpan('camera',760),cardSpan('depth',760),
    cardSpan('infrared',760,0,.25),...storySpans,cardSpan('sound-map',810,.62),
    ...portraits.slice(0,-1).map(id=>cardSpan(id,820))
  ];
  const reverseSpans=spans.slice().reverse();
  function turn(span,dir,y){
    const {left,right,ms}=span;
    // On entry from a free-scrolling section the camera can lag scrollY.
    // Continue from the visible frame instead of cutting to the edge.
    const from=y<span.low || y>span.high ? displayed : clamp(y,span.edge,right);
    // When leaving the first card backwards, finish on the complete
    // headset or USB-C shot, never on a partly opened aperture.
    const to=dir>0?right:span.edge;
    const rest=dir>0?span.forward:span.back;
    if(reduced.matches || Math.abs(to-from)<.001){
      ride=null;scrollTo(0,rest*height);snap=true;schedule();return;
    }
    const duration=span.story && dir<0?ms*.68:ms;
    glide(to,clamp(duration*Math.abs(to-from)/(right-left),145,Math.max(1250,ms)),true,from);
    ride.span=span;
    ride.rest=rest;
    if(span.story)ride.y=scrollY;
  }
  function stepInput(dir,distance,repeat){
    const y=scrollY/height,eps=1.5/height;
    if(ride){
      if(!repeat && dir!==Math.sign(ride.to-ride.from)){
        if(ride.span)turn(ride.span,dir,ride.span.story?displayed:y);
        else glide(ride.from,550);
      }
      return true;
    }
    const lastPortrait=at('open-ear')+sceneMap.get('open-ear').hold;
    if(dir<0 && y>lastPortrait+eps && y<=at('fits') && y-distance<=lastPortrait){
      glide(anchor('open-ear'),540,false,displayed);
      return true;
    }
    for(const span of dir>0?spans:reverseSpans){
      const {left,right,low,high}=span;
      // Also catch a large input that crosses a boundary from outside.
      const enters=dir>0 ? y<right-eps && (y>=low-eps || y+distance>=low)
                         : y>left+eps && (y<=high+eps || y-distance<=high);
      if(!enters)continue;
      if(span.story){
        if(repeat)return true;
        // Arriving from a free scroll lands on the boundary still first.
        if(!inStory(y)){
          const stop=dir>0?left:right;
          glide(stop,clamp(Math.abs(stop-y)*700,120,600));
          return true;
        }
      }
      turn(span,dir,y);
      return true;
    }
    return false;
  }
  window.addEventListener('wheel',e=>{
    if(intro||navigating||e.ctrlKey||document.querySelector('dialog[open]'))return;
    const y=scrollY/height,sideways=Math.abs(e.deltaX)>Math.abs(e.deltaY);
    const story=inStory(y);
    if(sideways && !story){
      const lo=at('open-ear'),hi=at('fits');
      if(!ride && y>=lo-.001 && y<=hi+.08){
        const dx=e.deltaX*(e.deltaMode===1?32:e.deltaMode===2?height:1);
        e.preventDefault();scrollTo(0,clamp(scrollY+dx,lo*height,(hi+.035)*height));
      }
      return;
    }
    const amount=sideways?e.deltaX:e.deltaY;
    if(!amount)return;
    const dir=Math.sign(amount),now=performance.now();
    const distance=Math.abs(amount)*(e.deltaMode===1?32:e.deltaMode===2?height:1)/height;
    const delta=distance*height;
    // Ignore tiny rebounds without discarding a slow, deliberate gesture.
    if(story && delta<3 && ride && dir!==Math.sign(ride.to-ride.from)){e.preventDefault();return;}
    if(wheelStep && wheelStep.dir===dir && now-wheelStep.last<155){
      const age=now-wheelStep.start;
      const renewed=delta>Math.max(5,wheelStep.delta*1.65) && delta>Math.min(18,wheelStep.peak*.40);
      const sustained=age>=900 && delta>=wheelStep.peak*.55;
      // Consume a decaying trackpad tail without extending the deadline.
      // A new impulse or sustained input can make progress without a pause.
      if(ride || (!renewed && (story || (!sustained && age<1800)))){
        wheelStep.last=now;wheelStep.delta=delta;
        wheelStep.peak=Math.max(wheelStep.peak,delta);
        e.preventDefault();return;
      }
    }
    wheelStep=null;
    if(stepInput(dir,distance,false)){
      wheelStep={dir,start:now,last:now,peak:delta,delta};
      e.preventDefault();
    }
  },{passive:false});
  document.addEventListener('keydown',e=>{
    if(intro||navigating||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.target.closest('dialog,button,input,textarea,select,[contenteditable]'))return;
    if(['Home','End'].includes(e.key)){ride=null;return;}
    const d={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1,PageUp:-1,PageDown:1,' ':e.shiftKey?-1:1}[e.key];
    // Tablet WebKit does not always provide native keyboard scrolling.
    // Apply just the requested distance, never jump to the next pose.
    const y=scrollY/height;
    if(d && layout.compact && !ride && y>=at('fits') && y<at('kits')+sceneMap.get('kits').hold){
      e.preventDefault();
      scrollBy(0,d*(e.key.startsWith('Arrow')?40:.85*height));
      return;
    }
    if(d && stepInput(d,e.key.startsWith('Arrow')?.05:1,e.repeat))e.preventDefault();
  });
  let swipe;
  window.addEventListener('touchstart',e=>{
    swipe=null;
    if(intro||navigating||e.touches.length!==1||e.target.closest('dialog,button:not([data-question]),input,a:not([data-select-kit]),nav'))return;
    const {clientX:x,clientY:y}=e.touches[0];
    swipe={x,y,start:scrollY/height,list:e.target.closest('.faq-list')};
  },{passive:true});
  window.addEventListener('touchmove',e=>{
    if(!swipe||!e.cancelable||e.touches.length!==1)return;
    const dx=swipe.x-e.touches[0].clientX,dy=swipe.y-e.touches[0].clientY;
    if(swipe.handled){e.preventDefault();return;}
    if(Math.max(Math.abs(dx),Math.abs(dy))<5)return;
    const sideways=Math.abs(dx)>Math.abs(dy);
    const distance=sideways?dx:dy;
    if(inStory(swipe.start) && (ride?.span?.story || (distance>0
      ? swipe.start<at('sound-map') : swipe.start>dialogueStops[0]+1.5/height))){
      e.preventDefault();
      if(Math.abs(distance)>=12)swipe.handled=stepInput(Math.sign(distance),Math.abs(distance)/height,false);
      return;
    }
    if(sideways){
      // A horizontal drag on either 3D band belongs to its rotation control.
      if(swipe.start>=at('fits') && swipe.start<at('dock'))return;
      const lo=at('open-ear'),hi=at('fits');
      if(swipe.start>=lo-.002&&swipe.start<=hi+.04){
        e.preventDefault();
        scrollTo(0,clamp(swipe.start+dx/innerWidth*(hi-lo),lo,hi+.035)*height);
        return;
      }
    }
    // Keep free scrubbing on both sides, stopping at the first whole frame.
    if(!sideways && dy>0 && swipe.start>=ir.start+ir.hold+ir.travel*.25 && swipe.start<storyStart){
      e.preventDefault();
      scrollTo(0,Math.min(dialogueStops[0],swipe.start+dy/height)*height);
      return;
    }
    if(!sideways&&swipe.start>=storyStart-.002&&swipe.start<at('spatial-audio')){
      e.preventDefault();
      if(swipe.start>=at('sound-map') && dy>0 && stepInput(1,dy/height,false)){
        swipe.handled=true;
        return;
      }
      const floor=swipe.start>storyEnd?anchor('sound-map'):0;
      scrollTo(0,clamp(swipe.start+dy/height,floor,anchor('spatial-audio'))*height);
      return;
    }
    // The horizontal panels keep their swipe gestures outside the dock.
    const comparison=sceneMap.get('kits'),faq=sceneMap.get('faq');
    const open=sceneMap.get('open-ear'),fits=sceneMap.get('fits');
    const from=swipe.start;
    let destination;
    if(dy>0){
      if(from>=comparison.start-.002 && from<faq.start)destination='faq';
      if(from>=open.start-.002 && from<fits.start)destination='fits';
    }else{
      if(from>comparison.start+comparison.hold && from<faq.start+faq.hold)destination='kits';
      if(from>open.start+open.hold && from<fits.start+fits.hold)destination='open-ear';
    }
    // No inertial skip or snap between Locate, Align and Charge.
    if(!sideways && !destination && from>=fits.start && from<comparison.start+comparison.hold){
      e.preventDefault();
      scrollTo(0,(from+dy/height)*height);
      return;
    }
    if(!sideways && !ride && destination){
      if(swipe.list?.scrollTop>0)return;
      e.preventDefault();
      if(Math.abs(dy)<12)return;
      swipe.handled=true;
      const to=anchor(destination);
      glide(to,clamp(Math.abs(to-displayed)*815,265,850),false,displayed);
      return;
    }
    if(stepInput(Math.sign(distance),Math.abs(distance)/height,false)){
      swipe.handled=true;e.preventDefault();
    }
  },{passive:false});
  // A click is not a scroll cancellation. A scrollbar drag is detected in rideFrame.
  window.addEventListener('pointerdown',()=>{wheelStep=null;});
  const siteHeader=document.querySelector('[data-name="SENSE / Site header"]');
  const headerLabels=siteHeader.querySelectorAll(':scope > .copy');
  const inspectClip=document.querySelector('.inspect-clip');
  function update(now) {
    request=0;
    if(document.hidden)return;
    if(!fontsReady)return;
    if (intro) { playIntro(now); commitVisible(); return; }
    const target=clamp(rideFrame(now)??scrollY/height,0,length+.001);
    if(target<=0)headerHidden=false;
    else if(target!==lastNative)headerHidden=target>lastNative && (target>.31 || returning || headerHidden);
    if(target!==lastNative)returning=target>0&&target<lastNative;
    lastNative=target;
    const manual=target>=ir.start-.001 && target<=at('open-ear')+sceneMap.get('open-ear').hold;
    const delta=now-stamp;stamp=now;
    if(manual||snap||reduced.matches||Math.abs(target-displayed)<.00025 && Math.abs(filtered-target)<.00025){
      displayed=filtered=target;
    }else{
      // Cascade two short low-pass filters. A pause must never bypass easing.
      const dt=delta>100?16.67:Math.min(42,delta);
      const heroT=displayed/steps[0].travel;
      const cityEase=smooth(between(heroT,.42,.58))*(1-smooth(between(heroT,1,1.08)));
      const weight=1-Math.exp(-dt/(57+50*cityEase));
      filtered+=(target-filtered)*weight;
      displayed+=(filtered-displayed)*weight;
    }
    snap=false;
    if(displayed!==target)schedule();
    const position=displayed;
    const header=siteHeader;
    if(header)prepareCopy(header);
    if(header){
      header.style.translate=headerHidden?'0 var(--hide-y,-160%)':'0 0';
      header.inert=headerHidden;
      window.SenseNavigation.fold(scrollY>0,reduced.matches || headerHidden);
    }
    let i=steps.findIndex((s,k)=>k===steps.length-1 || position<steps[k+1].start-.00001);
    const a=steps[i], b=steps[i+1];
    const t=b?between(position,a.start+a.hold,a.start+a.hold+a.travel):0;
    // During an idle orbit only render the geometry and the angle counters.
    const animatingCopy=[...visible].some(n=>{
      const track=tracks.get(n);
      return track && track.time!==(n.classList.contains('entered')?track.end:0);
    });
    if(loop && !reduced.matches && !focusTarget && position===previousPosition && !animatingCopy){
      updateModels(a,b,t,now);return;
    }
    if(a.id==='hero' && t>0)studio.prepare('clip');
    else if(position!==previousPosition)prepareModels(a.id);
    const previous=steps[i-1];
    if(previous)prepareImages(previous.node);
    if(b && (b.id==='sound-map'||portraits.includes(b.id)) && steps[i+2])prepareImages(steps[i+2].node);
    if(b && (a.id!=='hero'||t>0))prepareImages(b.node);
    // Never suspend an input animation while a photo is decoding.
    prepareImages(a.node);
    resetVisible();
    const active=(reduced.matches?t>=.5:t>.55)?b:a;
    const same=a.node===b?.node;
    currentBase=a.node;
    if(position!==previousPosition)reversing=position<previousPosition;
    reverseLimit=1;
    show(a.node,1,same||active===a);prepareCopy(a.node);reveal(a.node,true);
    if(a.id==='city'&&!total.classList.contains('at-key')){
      total.classList.add('at-key');total.querySelector('.copy-line').textContent='47,000,000';
    }
    if(b && t>0 && !same){
      show(b.node,2,active===b);prepareCopy(b.node);
      const gate=entrances[b.id];
      reverseLimit=between(t,Math.max(0,gate-.44),gate);
      reveal(b.node,t>=gate||reduced.matches);
      transition(a.node,b.node,t);
    }
    if(a.id==='entrance'&&!reduced.matches){
      scatter(1);
      paint(plate,'opacity',1-smooth(between(t,.07,.87)));
    }
    if(visible.has(dialogue))conversation(position);
    // Start the eight neighbors just before the center pulls back.
    const gridVisible=(a.id==='city' && t<.43) || (a.id==='hero' && t>.45);
    cityVideos(gridVisible?2:a.id==='hero' && t>0?1:0);
    for(const n of headerLabels)paint(n,'opacity',a.id==='hero'?1-smooth(between(t,0,.17)):0);
    inspectClip.hidden=!(a.id==='hero' && t===0 && hasExterior());
    if(reduced.matches){
      loop='';
      if(active.id in rotationLabels)rotation(active.node,0);
      shots.paint(active.id,null,0);
    }else updateModels(a,b,t,now);
    previousPosition=position;
    stage.dataset.segment=a.id;stage.dataset.progress=t.toFixed(4);
    stage.dataset.current=active.id;
    commitVisible();
    if(focusTarget===active.id || (focusTarget.startsWith('dialogue-')&&active.node===dialogue)){
      active.node.tabIndex=-1;
      const controls=focusable(active.id==='hero'?document.querySelector('.floating-header'):active.node);
      const target=focusEdge==='first'?controls[0]:focusEdge==='last'?controls[controls.length-1]:active.node;
      (target || active.node).focus({preventScroll:true});
      focusTarget='';focusEdge='';
    }

  }
  function schedule(){if(!request)request=requestAnimationFrame(update);}
  const loader=byId('preloader'), hero=byId('hero'), silhouette=layer(loader,'651:370');
  const cloud=document.createElement('canvas');cloud.width=1920;cloud.height=1080;cloud.setAttribute('aria-hidden','true');
  loader.querySelector('.lidar-art').prepend(cloud);
  const cloudCtx=cloud.getContext('2d');
  const introCounter=layer(loader,'634:12835');
  let heroDirty=true, introReady=false;
  const introAssets=[...hero.querySelectorAll('img')];
  if(!samples.length){
    const fallback=silhouette.querySelector('img');
    fallback.src=fallback.dataset.src;
    introAssets.push(fallback);
  }
  Promise.allSettled(introAssets.map(img=>img.decode())).then(()=>{introReady=true;schedule();});
  const captions=[layer(loader,'655:13108'),...loader.querySelectorAll(':scope > .copy')];
  let settledIntro=false,streetPrimed=false,stillCloud=null;
  function playIntro(now){
    if(!introStart)introStart=now;
    const ms=Math.min(Math.max(0,now-introStart-200),introReady?11000:7920);
    // Keep the masks and captions still behind the opaque countdown.
    const refresh=heroDirty || !settledIntro || ms>=8000;
    if(refresh){
      resetVisible();show(hero,1,false);show(loader,5,false);prepareCopy(hero);prepareCopy(loader);
      if(heroDirty){
        shots.paint('hero',null,0);
        studio.canvas.style.zIndex='2';heroDirty=false;
      }
      if(!settledIntro && ms>=380)street.querySelector('img').loading='eager';
      settledIntro=ms>=380;
    }
    // Give the exterior a head start on constrained links, but leave at
    // least four seconds to buffer the film before the first scroll.
    if(!streetPrimed && ms>=380 && (hasExterior() || ms>=5500)){
      streetPrimed=true;
      bufferWalk();
    }
    const q=(start,end)=>smooth(between(ms,start,end));
    const value=String(Math.min(100,Math.floor(ms/80))).padStart(3,'0');
    const ink=introCounter.querySelector('.copy-line');
    if(ink.textContent!==value)ink.textContent=value;
    if(ms<8840){
      // Reuse the two stationary poses. Late detail and resize invalidate the city.
      const t=Math.min(ms/8000,1);
      const arrival=streetPoints?.arrival;
      const cityStill=arrival>=0 && t>=Math.max(.052,arrival)+.354 && t<=.50;
      const pose=t>=.97?'clip':cityStill?'city':null;
      if(!pose || stillCloud!==pose){
        cloudCtx.clearRect(0,0,1920,1080);
        scanStreet(cloudCtx,t);
        stillCloud=pose;
      }
    }
    if(!refresh){schedule();return;}
    const lock=samples.length?0:q(7660,7910),reveal=q(8000,8840);
    cloud.style.opacity=String(1-lock);
    silhouette.style.opacity=String(lock);
    paint(loader,'opacity',1-reveal);
    const captionAlpha=q(0,380)*(1-q(8000,8480));
    for(const caption of captions)paint(caption,'opacity',captionAlpha);
    const nav=layer(hero,'634:12709');
    const full=layout.mobile?(layout.phone?122:130):layout.compact?155:1024;
    const width=full*q(8640,9670),height=(layout.mobile?44:60)*q(8640,9090);
    paint(nav,'clip-path','inset('+((layout.mobile?44:60)-height)/2+'px '+(full-width)/2+'px round 30px)');
    for(const [id,start] of [['628:12583',8500],['628:12584',8720]]){
      [...layer(hero,id).querySelectorAll('.copy-line')].forEach((line,i)=>{
        paint(line,'--line-rise',115*(1-q(start+i*95,start+i*95+610))+'%');
      });
    }
    for(const caption of nav.parentElement.querySelectorAll(':scope > .copy'))paint(caption,'opacity',q(8780,9250));
    for(const [i,link] of [...nav.querySelectorAll('[data-name="Links / Center"] a')].entries())paint(link,'opacity',q(9370+i*72,9790+i*72));
    for(const [selector,side] of [['Brand / SENSE',-1],['Action / Request a demo',1]]){
      const n=nav.querySelector('[data-name="'+selector+'"]');
      translate(n,side*(side<0?124:181)*(1-q(9200,9780)),0);
    }
    const wordmark=layer(hero,'628:12624'),revealed=q(8210,9230);
    paint(wordmark.querySelector('.copy-mask'),'clip-path','inset('+100*(1-revealed)+'% 0 0)');
    paint(wordmark,'--line-rise',5.5*(1-revealed)+'%');
    const features=layer(hero,'628:12571');paint(features,'opacity',q(9330,9890));
    for(const item of features.querySelectorAll('[data-name^="Характеристика"]')){
      [...item.querySelectorAll('.copy')].forEach((n,i)=>paint(n,'--line-rise',115*(1-q(9400+i*110,9950+i*110))+'%'));
    }
    if(ms>=10250){finishIntro();return;}
    stage.dataset.current='preloader';
    schedule();
  }
  function finishIntro(){
    if(!location.hash || location.hash==='#hero')bufferWalk();
    intro=false;streetPoints=null;cloud.width=cloud.height=0;
    window.SenseNavigation.dock();document.documentElement.style.overflow='';schedule();
  }
  function go(id,focus=false,edge=''){
    const mark=dialogueMark(id);
    const aliases={'dialogue-3':'dialogue-2','dialogue-6':'dialogue-5','dialogue-7':'dialogue-8','pulse-1':'sound-map','pulse-2':'sound-map'};
    id=aliases[id]||id;
    const step=sceneMap.get(id);
    if(!step)return false;
    if(intro)finishIntro();
    ride=null;wheelStep=null;
    snap=true;
    if(id==='demo')window.dispatchEvent(new Event('sense-demo'));
    const top=(mark??(step.start+Math.min(.035,step.hold/2)))*height;
    headerHidden=id!=='hero';lastNative=Math.round(top)/height;
    window.scrollTo({top,behavior:'instant'});lastNative=scrollY/height;schedule();
    focusTarget=focus?id:'';focusEdge=edge;
    return true;
  }
  history.scrollRestoration='manual';
  let navigating=false,queued=null;
  async function navigate(id,push){
    if(!sceneMap.has(id))return;
    if(navigating){queued={id,push};return;}
    navigating=true;ride=null;window.SenseNavigation.close();
    const commit=()=>{
      if(push){
        const source=stage.dataset.current;
        if(sceneMap.has(source)&&source!==id){
          history.replaceState({sense:source},'','#'+source);
          history.pushState({sense:id},'','#'+id);
        }else if(location.hash!=='#'+id)history.replaceState({sense:id},'','#'+id);
      }
      go(id,true);
    };
    const scene=sceneMap.get(id).node;
    prepareModels(id);
    const pending=prepareImages(scene);
    if(reduced.matches || intro || !document.startViewTransition)commit();
    else{
      // A late image must not keep the navigation input lock alive.
      await Promise.race([pending,new Promise(resolve=>setTimeout(resolve,240))]);
      const transition=document.startViewTransition(()=>{
        commit();
        // Rendering pauses for the snapshot, so commit the new pose now.
        cancelAnimationFrame(request);
        update(performance.now());
        return studio.presented?.();
      });
      await transition.finished.catch(()=>{});
    }
    navigating=false;
    if(queued){const next=queued;queued=null;navigate(next.id,next.push);}
  }
  for(const name of ['wheel','touchmove'])window.addEventListener(name,e=>{
    if(navigating&&e.cancelable&&!e.ctrlKey)e.preventDefault();
  },{passive:false,capture:true});
  document.addEventListener('click',e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
    const a=e.target.closest('a[href^="#"]');
    if(!a)return;
    const id=a.hash.slice(1);
    if(sceneMap.has(id)){e.preventDefault();navigate(id,true);}
  });
  let historyURL='';
  window.addEventListener('popstate',e=>{
    if(!e.state?.sense)return;
    historyURL=location.href;navigate(e.state.sense,false);
  });
  history.replaceState({sense:location.hash.slice(1)||'hero'},'',location.href);
  window.addEventListener('hashchange',()=>{
    if(historyURL!==location.href)go(location.hash.slice(1)||'hero',true);
    historyURL='';
  });
  window.addEventListener('pageshow',()=>{if(location.hash)go(location.hash.slice(1));else if(scrollY>2)finishIntro();schedule();});
  window.addEventListener('scroll',schedule,{passive:true});
  // A scrollbar drag bypasses wheel and touch. Finish the partial slide
  // after release, except when opening an explicit scan-frame link.
  window.addEventListener('scrollend',()=>{
    const y=scrollY/height,eps=1.5/height;
    if(ride||intro||navigating||y<=dialogueStops[0]||y>=dialogueStops.at(-1))return;
    if(dialogueStops.some(stop=>Math.abs(stop-y)<=eps))return;
    const mark=dialogueMark(location.hash.slice(1));
    if(mark && Math.abs(mark-y)<=eps)return;
    const back=y===lastNative?returning:y<lastNative;
    stepInput(back?-1:1,0,false);
  });
  window.addEventListener('resize',()=>{
    const pos=lastNative||scrollY/height;
    snap=true;size();scrollTo(0,pos*height);lastNative=scrollY/height;if(ride)ride.y=scrollY;
  });
  window.addEventListener('sense-model',()=>{heroDirty=true;previousPosition=-1;schedule();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)cityVideos(0);
    else{previousPosition=-1;schedule();}
  });
  reduced.addEventListener('change',()=>{
    if(ride?.span?.story)scrollTo(0,ride.to*height);
    ride=null;previousPosition=-1;
    if(reduced.matches&&intro)finishIntro();
    schedule();
  });
  const focusable=node=>[...node.querySelectorAll('a[href],button:not([disabled]),input:not([disabled])')].filter(n=>!n.closest('[inert],[hidden]')&&n.getClientRects().length);
  document.addEventListener('keydown', e => {
    if(e.key!=='Tab' || document.querySelector('dialog[open]') || intro || navigating) return;
    const current=sceneMap.get(stage.dataset.current);
    if(!current)return;
    const sequence=['hero','kits','faq','demo','footer'];
    const header=e.target.closest('.floating-header');
    if(header){
      if(e.shiftKey || document.activeElement!==focusable(header).at(-1))return;
      const dest=sequence.find(id=>sceneMap.get(id).start>=current.start && id!=='hero');
      if(!dest)return;
      e.preventDefault();window.SenseNavigation.close();go(dest,true,'first');
      return;
    }
    const items=focusable(current.node);
    if(current.id==='hero'&&!e.shiftKey&&document.activeElement===current.node){
      const first=focusable(document.querySelector('.floating-header'))[0];
      if(first){e.preventDefault();first.focus({preventScroll:true});}return;
    }
    const atEdge=!items.length || (e.shiftKey?items[0]:items.at(-1))===document.activeElement;
    if(!atEdge)return;
    if(current.id==='hero'&&!e.shiftKey&&document.activeElement===items.at(-1)){
      const first=focusable(document.querySelector('.floating-header'))[0];
      if(first){e.preventDefault();first.focus({preventScroll:true});return;}
    }
    const dest=e.shiftKey?[...sequence].reverse().find(id=>sceneMap.get(id).start<current.start):sequence.find(id=>sceneMap.get(id).start>current.start);
    if(!dest)return;
    e.preventDefault();go(dest,true,e.shiftKey?'last':'first');
  });
  document.addEventListener('keydown',e=>{if(intro && ['Escape','Tab','PageDown',' ','ArrowDown'].includes(e.key))finishIntro();});
  size();stage.classList.add('ready');
  // Reserve the initial connection for the intro and the exterior of the clip.
  for(const id of ['hero','city','main-button','sound-map','kits','faq','demo']){
    const node=byId(id);
    const prime=()=>{prepareModels(id);prepareImages(node);};
    if(id==='hero')prime();
    document.querySelectorAll('a[href="#'+id+'"]').forEach(link=>{
      link.addEventListener('pointerenter',prime,{once:true});
      link.addEventListener('focus',prime,{once:true});
    });
  }
  if(reduced.matches || location.hash || scrollY>2){finishIntro();if(location.hash)go(location.hash.slice(1));}
  else {document.documentElement.style.overflow='hidden';loadWalk();}
  schedule();
})();
