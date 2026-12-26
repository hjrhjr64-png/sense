(async () => {
  'use strict';
  // WebKit can execute deferred scripts before the stage styles arrive.
  // Read the viewport and calculate scroll anchors only after both sheets.
  const pendingStyles=[...document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>!link.sheet);
  if(pendingStyles.length && document.readyState!=='complete'){
    await Promise.race([
      Promise.all(pendingStyles.map(link=>new Promise(resolve=>{
        link.addEventListener('load',resolve,{once:true});
        link.addEventListener('error',resolve,{once:true});
      }))),
      new Promise(resolve=>window.addEventListener('load',resolve,{once:true}))
    ]);
  }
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
    ['hero',0,2.80], ['city',.20,1.56], ['main-button',.05,1.42],
    ['voice-button',.05,1.49], ['spring-clip',.05,1.94], ['usb-c',.07,2.32],
    ['camera',.32,.82], ['depth',.32,.82], ['infrared',.055,3.36],
    ['entrance',.06,.68], ['dialogue-1',.055,.16], ['dialogue-2',.84,.16],
    ['dialogue-4',.09,.12], ['dialogue-5',.41,.15], ['dialogue-8',.035,.79],
    ['sound-map',.10,1.98], ['spatial-audio',.47,.74], ['voice-control',.47,.74],
    ['bone-conduction',.47,.74], ['open-ear',.055,.86], ['fits',.30,.96],
    // Spend a short stretch of scroll at each finished pose. Keep the
    // distance between landmarks unchanged, with no automatic advance.
    ['dock',.12,1.155], ['alignment',.12,.785], ['charging',.12,1.02],
    ['kits',.30,.82], ['faq',.30,1.55], ['demo',.35,.66], ['footer',0,0]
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
  let focusTarget='',focusEdge='';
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
  const frameCopy='.optics,#spatial-audio,#voice-control,#bone-conduction,#open-ear';
  const fitsCue=cues.find(([id])=>id==='fits');
  const dockCue=cues.find(([id])=>id==='dock');
  // One viewport slides both cards over a fixed cradle. Reserve the
  // beginning of the next step for the copy, keeping later anchors intact.
  function fitTimeline(){
    layout.scrollFits=layout.compact||matchMedia('(pointer:coarse)').matches;
    const step=sceneMap.get('fits');
    const hold=layout.scrollFits ? .04 : fitsCue[1],travel=layout.scrollFits?1:fitsCue[2];
    if(step.hold===hold && step.travel===travel)return;
    const dock=sceneMap.get('dock'),pause=layout.scrollFits ? .24 : 0;
    dock.hold=dockCue[1]+pause;
    dock.travel=dockCue[2]-pause;
    const delta=hold+travel-step.hold-step.travel;
    step.hold=hold;step.travel=travel;
    for(const next of steps)if(next.start>step.start)next.start+=delta;
    length+=delta;
  }
  function size() {
    height = viewport.clientHeight || innerHeight;
    previousPosition=-1;
    const wasDesktop=layout.compact===false;
    layout.resize(viewport.clientWidth,height);
    fitTimeline();
    // Re-measure visible lines after breakpoint or orientation changes.
    for(const scene of stage.querySelectorAll(frameCopy)){
      if(!scene.dataset.prepared)continue;
      for(const rows of scene.querySelectorAll('.copy-rows')){
        typeObserver.unobserve(rows);
        rows.parentElement.textContent=rows.textContent;
      }
      delete scene.dataset.prepared;
      delete scene.dataset.timed;
      scene.resumeAt=tracks.get(scene)?.time;
      tracks.delete(scene);
    }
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
    window.SenseNavigation.resize();
    const sx=viewport.clientWidth/1920,sy=height/1080;
    scale=Math.min(sx,sy);
    const fill=Math.max(sx,sy);
    inkX=scale/sx;inkY=scale/sy;heroDirty=true;
    if(layout.mobile){
      // Fit the first aperture at its keys. Multiplying two animated curves
      // let the sides cross the screen edge and then spring back inside.
      const ratio=layout.pads['spatial-audio'].width/(82*sx);
      let edge=0;
      aperture.first=aperture.width.map((w,i)=>{
        const fit=smooth(between(i,1,5));
        edge=clamp(w*mix(ratio,1,fit),edge,1920);
        return edge;
      });
    }
    heroPose=shots.frameHero();
    // Each grid cell needs only the cropped part of its source tile.
    tiles.canvas.width=3*Math.ceil(640*inkY);
    tiles.canvas.height=3*Math.ceil(360*inkX);
    drawCityTiles();
    const dimensions={'--stage-x':sx,'--stage-y':sy,'--ink-x':scale/sx,'--ink-y':scale/sy,
      '--fill-x':fill/sx,'--fill-y':fill/sy,'--fit-to-fill':scale/fill};
    for(const [name,value] of Object.entries(dimensions))stage.style.setProperty(name,value);
    layout.placeBands();
    experience.style.height = Math.ceil((length + 1) * height) + 'px';
    schedule();
  }
  function show(node, level, accessible) {
    node.classList.add('is-visible');
    visible.add(node);
    node.style.zIndex = level;
    node.inert = !accessible;
  }
  const portraits=['spatial-audio','voice-control','bone-conduction','open-ear'];
  const portraitPreview=new Image();
  const decoded = new WeakMap();
  function prepareImages(scene) {
    if (!decoded.has(scene)) {
      const portrait=portraits.includes(scene.id);
      // Start the shared preview from either side of the portrait sequence.
      if(layout.mobile && !portraitPreview.src && (portrait || ['dialogue-1','sound-map','fits','dock'].includes(scene.id))){
        portraitPreview.src='assets/headset-preview.webp';
      }
      const images=[...scene.querySelectorAll('img')].filter(image=>{
        // The surrounding grid stays behind the full-screen film.
        if(scene.id==='city' && image.closest('.city-tiles')){
          image.loading='eager';return false;
        }
        const poster=image.closest('[data-poster]');
        if(!poster || scene.id==='hero' || (layout.scrollFits && scene.id==='dock'))return true;
        const classes=document.documentElement.classList;
        if(classes.contains('has-'+poster.dataset.poster))return false;
        return !classes.contains('has-shell') || !poster.classList.contains('pose-poster');
      });
      for(const image of images){
        image.loading='eager';
        if(portrait && image===scene.firstElementChild.querySelector('img')){
          // A progressive WebP can paint only a few rows before it is complete.
          const show=()=>image.classList.add('portrait-ready');
          if(image.complete && image.naturalWidth)show();
          else image.addEventListener('load',show,{once:true});
        }
        if(image.matches('.optic-view')){
          // A resize may replace the picture source and cancel its first decode promise.
          const ready=()=>image.parentElement.classList.add('decoded');
          if(image.complete&&image.naturalWidth)ready();
          else image.addEventListener('load',ready,{once:true});
        }
      }
      const pending=images.length?Promise.allSettled(images.map(image=>image.decode())).then(schedule):Promise.resolve();
      decoded.set(scene,pending);
    }
    return decoded.get(scene);
  }
  let fontsReady=false;
  Promise.allSettled(['400 18px Inter','500 64px Inter','700 28px Inter','500 16px "Geist Mono"','600 192px Archivo'].map(face=>document.fonts.load(face))).then(()=>{
    fontsReady=true;layout.placeBands();schedule();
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
      if ((!layout.compact || scene.matches(frameCopy)) && p.offsetHeight > lineHeight * 1.5 && p.firstChild?.nodeType === 3 && style.whiteSpace !== 'nowrap') {
        const text = p.firstChild, range = document.createRange();
        let top = -Infinity, line = '';
        for (const match of content.matchAll(/\S+\s*/g)) {
          range.setStart(text, match.index);
          range.setEnd(text, match.index + match[0].trimEnd().length);
          const y = range.getBoundingClientRect().top;
          if (y - top > lineHeight * (layout.mobile || scene.matches('.optics') ? 1 : scale) * .55 && line) { lines.push(line.trimEnd()); line = ''; }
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
    'main-button':.69,'voice-button':.50,'spring-clip':.51,'usb-c':.56,
    camera:.86,depth:.18,infrared:.18,
    'spatial-audio':.785,'voice-control':.54,'bone-conduction':.54,'open-ear':.54,
    fits:.86,dock:.81,alignment:.76,charging:.78,kits:.88
  };
  function reveal(scene,ready,approach=1){
    if(!(scene.id in entrances))return;
    const hardware=scene.querySelector('.hardware-copy');
    const isPortrait=portraits.includes(scene.id);
    if(!scene.dataset.timed){
      scene.dataset.timed='true';
      let delay=0;
      const optics=scene.classList.contains('optics');
      for(const row of scene.querySelectorAll('.copy-line')){
        const label=row.closest('.copy');
        const fixed=label.style.top==='41px' && scene.id!=='city' && !optics;
        if(row.closest('.dock-progress') || (fixed && scene.id!=='kits' && !row.closest('[data-name^="Посадка /"]')))continue;
        let start=delay;
        if(scene.id==='kits'){
          start=fixed?465:520;
          const card=row.closest('[data-select-kit]');
          if(card){
            const index=[...card.querySelectorAll('.copy')].indexOf(label);
            start=([540,590,650,725,700,765][index]??765)+[...scene.querySelectorAll('[data-select-kit]')].indexOf(card)*34;
          }
        }
        if(scene.id==='fits')start=label.getAttribute('role')==='heading'?40:315;
        if(optics){
          start=label.closest('.lens-head')?0:label.matches('h2')?100:delay-54;
        }
        if(row.closest('.inset-badge'))start=100;
        row.classList.add('rise-in');
        row.style.setProperty('--delay',start+'ms');
        delay+=isPortrait?24:hardware?32:88;
      }
    }
    scene.classList.toggle('entered',ready);
    // Keep an interruptible playhead. Reversing during a stagger rewinds
    // only the rows that actually appeared, without re-starting the others.
    let track=tracks.get(scene);
    if(!track){
      const keys=[];
      const add=(node,start,duration,apply)=>keys.push({node,start,duration,apply});
      if(scene.id==='main-button'){
        add(scene,0,320,(el,q)=>{track.veil=q;});
      }
      const power=!!scene.querySelector('.dock-details');
      const duration=hardware?365:power?280:scene.matches('.optics')?400:isPortrait?250:scene.id==='kits'?390:590;
      for(const row of scene.querySelectorAll('.rise-in')){
        add(row,parseFloat(row.style.getPropertyValue('--delay')),duration,(el,q)=>{
          el.style.transform='translateY('+130*(1-q)+'%)';
        });
      }
      const detail=scene.querySelector('.photo-inset');
      if(detail){
        add(detail.querySelector('.inset-photo'),0,210,(el,q)=>{
          el.style.clipPath='circle('+50*q+'% at center)';
        });
        add(detail.querySelector('.inset-badge'),85,165,(el,q)=>{
          el.style.clipPath='inset(0 '+50*(1-q)+'% round 40px)';
        });
      }
      scene.querySelectorAll('.leader').forEach((el,i)=>{
        const start=power?35+i*100:parseFloat(el.style.getPropertyValue('--delay'))+i*680;
        add(el,start,power?305:1000,leader);
      });
      if(scene.id==='kits'){
        for(const card of scene.querySelectorAll('[data-select-kit]')){
          const start=[...scene.querySelectorAll('[data-select-kit]')].indexOf(card)*64;
          for(const rule of card.querySelectorAll('.kit-rule,[data-name="Линия"]')){
            add(rule,start,290,(n,q)=>n.style.scale=q+' 1');
          }
          add(card.querySelector('[data-name="Разделение характеристик"]'),start+190,240,(n,q)=>n.style.scale='1 '+q);
        }
      }
      track={keys,end:Math.max(1,...keys.map(k=>k.start+k.duration)),time:scene.resumeAt||0};
      delete scene.resumeAt;
      tracks.set(scene,track);
    }
    const entering=ready && !lastVisible.has(scene);
    let goal=ready?track.end:0;
    const dt=Math.max(0,Math.min(90,stamp-(track.last??stamp)));
    track.last=stamp;
    // A previous scene coming back from behind a panel is already composed.
    if(reduced.matches || (entering && scene===currentBase && reversing) ||
        (layout.scrollFits && scene.id==='dock' && !ready))track.time=goal;
    else if(!lastVisible.has(scene))track.time=0;
    else track.time+=clamp(goal-track.time,-dt,dt);
    // Start the captions during the turn. Even a fast swipe must land
    // on a readable card when the model reaches its final pose.
    const dockStep=scene.id==='alignment'||scene.id==='charging';
    if((hardware || isPortrait || dockStep) && ready){
      const start=entrances[scene.id];
      const landing=dockStep?1:isPortrait?.93:scene.id==='main-button'?.89:scene.id==='usb-c'?.80:.75;
      const progress=between(approach,start,landing);
      track.time=Math.max(track.time,track.end*(dockStep?progress:smooth(progress)));
    }
    // On a brisk pass finish the callouts within the still range.
    // Mouse, touch and keyboard remain free to reverse at any point.
    if(ready && scene===currentBase && scene.querySelector('.dock-details')){
      const step=sceneMap.get(scene.id);
      const locate=layout.scrollFits && scene.id==='dock';
      const span=locate?step.hold*.75:step.hold;
      const progress=smooth(between(displayed,step.start,step.start+span));
      // Rewind the captions over the stationary dock before the cards return.
      if(locate && reversing && !reduced.matches)goal=track.time=track.end*progress;
      else track.time=Math.max(track.time,track.end*progress);
      if(locate && track.time<track.end){
        const alpha=smooth(track.time/track.end);
        for(const label of scene.querySelectorAll(':scope > p,.dock-progress > *'))paint(label,'opacity',alpha);
      }
    }
    if(ready && scene===currentBase && scene.id in rotationLabels){
      const step=sceneMap.get(scene.id);
      track.time=Math.max(track.time,track.end*smooth(between(displayed,step.start,step.start+.25)));
    }
    if(reverseLimit<1){
      const cap=track.end*smooth(reverseLimit);
      track.time=Math.min(track.time,cap);
      goal=Math.min(goal,cap);
    }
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
  // Give each distance the same time. Centre each mark in its own slot,
  // so the interval halves from FAR to CLOSER and again to NEAR.
  const rhythm=byId('sound-map').querySelector('[data-name^="PULSE RHYTHM /"]');
  const axes=rhythm.querySelectorAll('[data-name="Ось интервала"]');
  axes.forEach((axis,row)=>{
    const marks=[];
    for(let mark=axis.nextElementSibling;mark?.dataset.name?.startsWith('Импульс');mark=mark.nextElementSibling){
      marks.push(mark);
    }
    marks.forEach((mark,i)=>{
      const phase=(row+(i+.5)/marks.length)/axes.length;
      mark.style.setProperty('--pulse-at',phase);
    });
  });
  const dialogue=byId('dialogue-1');
  const messages=[...dialogue.querySelector('.messages').children];
  const status=dialogue.querySelector('.voice-status span');
  const statusLine=status.parentElement,voice=statusLine.parentElement;
  let previousLine,widthChange,entryChange;
  function setStatus(phase){
    const was=dialogue.dataset.phase;
    if(was===phase)return;
    const animate=was && !reduced.matches && previousPosition>=0 && lastVisible.has(dialogue);
    // Only measure the capsule on a label change. Its live region always
    // contains one accessible label, even while the old one slides out.
    const from=animate?voice.offsetWidth:0;
    previousLine?.remove();
    widthChange?.cancel();
    entryChange?.cancel();
    if(animate){
      previousLine=statusLine.cloneNode(true);
      previousLine.setAttribute('aria-hidden','true');
      previousLine.style.left=statusLine.offsetLeft+'px';
      voice.append(previousLine);
    }
    dialogue.dataset.phase=phase;
    status.textContent=phase.replaceAll('-',' ').toUpperCase();
    statusLine.classList.toggle('listening',phase==='listening');
    if(!animate)return;
    const old=previousLine;
    const duration=phase==='voice-assist'||was==='voice-assist'?440:290;
    const shift=reversing?-1:1;
    const timing={duration,easing:'cubic-bezier(.42,0,.24,1)'};
    widthChange=voice.animate([{width:from+'px'},{width:voice.offsetWidth+'px'}],timing);
    const exit=old.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY('+(-85*shift)+'%)'}],
      {duration:duration*.72,easing:'ease-in-out',fill:'forwards'});
    exit.onfinish=()=>old.remove();
    entryChange=statusLine.animate([{opacity:0,transform:'translateY('+(85*shift)+'%)'},{opacity:1,transform:'translateY(0)'}],
      {...timing,duration:duration*.78,delay:duration*.22,fill:'backwards'});
  }
  const rows=messages.map(bubble=>[...bubble.children]);
  const entrance=sceneMap.get('entrance');
  const doorPhoto=t=>smooth(between(t,.035,.54));
  function liftLine(node,q){
    node.style.setProperty('--rise',(100*(1-q))+'%');
    node.style.opacity=q;
  }
  // Every slide ends with a complete line of dialogue. The camera, beam,
  // pointer and message share a playhead, including on the way back.
  const scans=[...dialogue.querySelectorAll('.scanner')];
  const tags=[...dialogue.querySelectorAll('.tag')];
  const dialogueIds=['entrance','dialogue-2','dialogue-4','dialogue-5','dialogue-8'];
  const dialogueStops=dialogueIds.map(anchor);
  const [,askDoor,foundDoor,askNumber,foundNumber]=dialogueStops;
  // The beam and the answer share the same position, including on reverse.
  // The door is much taller than the number plate. Give the door beam
  // a second per direction. The reply still follows the end of the scan.
  const sweepStart=.10,sweepEnd=.50,foundAt=.56,doorSweepMs=2000;
  const bodyAt=.48, replySpan=.32, replyStart=foundAt-bodyAt*replySpan;
  const reply=t=>between(t,replyStart,replyStart+replySpan);
  const dialogueLinks=[at('dialogue-1')+.01,askDoor,mix(askDoor,foundDoor,.20),foundDoor,
    askNumber,mix(askNumber,foundNumber,.20),mix(askNumber,foundNumber,.965),foundNumber];
  const dialogueMark=id=>dialogueLinks[Number(id.match(/^dialogue-(\d)$/)?.[1])-1];
  function conversation(position){
    const first=between(position,at('dialogue-1'),askDoor);
    const door=between(position,askDoor,foundDoor);
    const second=between(position,foundDoor,askNumber);
    const number=between(position,askNumber,foundNumber);
    const phase=number>=.98?'dialogue-complete':number>=foundAt?'number-found':number>=.02?'reading-sign':
      second>=.37?'listening':door>=foundAt?'entrance-found':door>=.02?'locating-entrance':
      first>=.08?'listening':'voice-assist';
    setStatus(phase);
    // Let the photograph settle before turning on the voice indicator.
    // Use the same position in both directions, including after a jump.
    const intro=reduced.matches?1:between(position,entrance.start+entrance.hold,at('dialogue-1'));
    voice.style.opacity=smooth(between(intro,.57,.70));
    liftLine(status,smooth(between(intro,.66,.82)));
    const blink=smooth(between(intro,.79,.87))*(1-smooth(between(intro,.87,.98)));
    voice.style.setProperty('--indicator',smooth(between(intro,.67,.75))*(1-.8*blink));
    const lines=[between(first,.085,.96),reply(door),between(second,.38,.96),reply(number)];
    dialogue.dataset.dialogue=lines.filter(q=>q>0).length;
    messages.forEach((bubble,i)=>{
      const q=reduced.matches?Number(lines[i]>.5):lines[i];
      bubble.style.opacity=smooth(between(q,0,.32));
      const [author,body,more]=rows[i];
      liftLine(author,smooth(between(q,.23,.57)));
      liftLine(body,smooth(between(q,bodyAt,more ? .82 : 1)));
      if(more)liftLine(more,smooth(between(q,.69,1)));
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
      // Keep the doorway bracketed until the sign becomes the next target.
      el.style.opacity=i?frame:frame*(1-smooth(between(number,0,.035)));
      bar.style.transform='translateY('+44*Math.cos(2*Math.PI*sweep)+'%)';
      bar.style.opacity=el.querySelector('b').style.opacity=beam;

      const tag=tags[i],cue=between(t,sweepEnd,.72);
      const opacity=cue===0?0:i?1:1-smooth(between(second,.035,.28));
      tag.style.opacity=opacity;
      tag.setAttribute('aria-hidden',String(!opacity));
      leader(tag,cue);
      tag.querySelector('span').style.transform='translateY('+7*(1-smooth(between(cue,.7,1)))+'px)';
    });
  }
  for(const group of document.querySelectorAll('.wave')){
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
    group.insertBefore(column,group.querySelector('.photo-inset'));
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
  // 08A / 08B. Size the window around the point of contact.
  const aperture={
    width:[0,86,272,745,1610,1840,1920],
    height:[0,50,154,430,955,1060,1080],
    radius:[0,25,77,215,477.5,395,0]
  };
  function portrait(scene,t,start,end,previous){
    const pad=layout.mobile ? layout.pads[(previous||scene).id] : null;
    const u=between(t,start,end);
    // Start on the physical contact, then fit the actual viewport.
    const fit=smooth(between(u,1/6,5/6));
    const size=pad?pad.width/(82*layout.scale):1;
    const cx=pad?mix(pad.x/layout.sx,960,fit):960;
    const cy=pad?mix(pad.y/layout.sy,540,fit):540;
    // Close the sides before the last corners to avoid thin remnants of dark hair.
    const wrap=layout.mobile && previous ? smooth(between(t,.54,.75)) : 0;
    const width=pad && !previous ? shots.sample(u,aperture.first) :
      mix(shots.sample(u,aperture.width)*mix(inkX*size,1,fit),1920+4/layout.sx,wrap);
    if(wrap)paint(previous.firstElementChild,'opacity',1-wrap);
    const height=shots.sample(u,aperture.height)*mix(inkY*size,1,fit);
    const radius=shots.sample(u,aperture.radius)*mix(size,1,fit);
    // Close the text with the mask instead of dropping a composed title in one frame.
    paint(scene.querySelector('[data-name^="Посадка /"]'),'opacity',smooth(between(u,.52,.82)));
    if(t<end)paint(scene,'clip-path',roundedWindow(cx,cy,width,height,0,radius*inkX,radius*inkY));
  }
  const bg=layer(byId('city'),'634:13055'),street=layer(byId('city'),'634:13056');
  // On large desktops one 2×4 stream supplies the surrounding tiles. The center stays independent
  // so the walk never restarts when the other clips become visible.
  const walkFilm=street.querySelector('video'), tileFilm=bg.querySelector('video');
  const tilePoster=bg.querySelector('img'), tiles=bg.querySelector('canvas').getContext('2d');
  // Horizontal focal points keep the subjects in view on portrait screens.
  const tileFocus=[.64,.405,.20,.33,.45,.68,.50,.59];
  // Map each source clip to a grid cell. Row three shows cane, station, bridge.
  const tileTargets=[0,1,2,3,5,6,7,8];
  // Upload the movie once. Copy each crop on the GPU without reading a video
  // frame back through a second full-size 2D canvas on the main thread.
  let movieCanvas;
  function citySurface(){
    const surface=document.createElement('canvas');
    const gl=surface.getContext('webgl2',{alpha:false,antialias:false,depth:false,failIfMajorPerformanceCaveat:true});
    if(!gl)return null;
    const texture=gl.createTexture(),read=gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    surface.setAttribute('aria-hidden','true');
    const fallback=()=>{
      surface.remove();movieCanvas=null;drawMovie=null;
      return false;
    };
    surface.addEventListener('webglcontextlost',fallback);
    surface.hidden=true;movieCanvas=surface;
    let initialized=false;
    tiles.canvas.after(surface);
    return (sw,sh,w,h,dw,dh)=>{
      if(surface.width!==dw*3 || surface.height!==dh*3){
        surface.width=dw*3;surface.height=dh*3;
      }
      try{
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tileFilm);
      }catch{return fallback();}
      if(!initialized){
        if(gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return fallback();
        initialized=true;
      }
      for(let i=0;i<tileTargets.length;i++){
        const cell=tileTargets[i],left=(cell%3)*dw,top=(3-Math.floor(cell/3))*dh;
        const x=(i%2)*sw+Math.round((sw-w)*tileFocus[i]),y=(i>>1)*sh+Math.round((sh-h)/2);
        // Texture rows start at the top of the video, the GL canvas at the bottom.
        gl.blitFramebuffer(x,y,x+Math.round(w),y+Math.round(h),left,top,left+dw,top-dh,gl.COLOR_BUFFER_BIT,gl.LINEAR);
      }
      surface.hidden=false;
      return true;
    };
  }
  let drawMovie;
  function drawCityTiles(){
    const playing=cityPlaying && !reduced.matches && !tileFilm.paused && tileFilm.readyState>=2;
    // The still and the desktop movie share the same 2 × 4 grid.
    const poster=tilePoster.naturalWidth?tilePoster:quickGrid;
    const sw=(playing?tileFilm.videoWidth:poster.naturalWidth)/2;
    const sh=(playing?tileFilm.videoHeight:poster.naturalHeight)/4;
    const w=sw*inkY,h=sh*inkX,dw=tiles.canvas.width/3,dh=tiles.canvas.height/3;
    if(playing){
      if(drawMovie===undefined)drawMovie=citySurface();
      if(drawMovie?.(sw,sh,w,h,dw,dh))return;
    }else{
      if(movieCanvas)movieCanvas.hidden=true;
      if(!poster.naturalWidth)return;
    }
    const source=playing?tileFilm:poster;
    for(let i=0;i<tileTargets.length;i++){
      const target=tileTargets[i];
      tiles.drawImage(source,(i%2)*sw+(sw-w)*tileFocus[i],(i>>1)*sh+(sh-h)/2,
        w,h,(target%3)*dw,Math.floor(target/3)*dh,dw,dh);
    }
  }
  tilePoster.addEventListener('load',drawCityTiles);
  if(tileFilm.requestVideoFrameCallback){
    const paintFrame=()=>{
      drawCityTiles();
      tileFilm.requestVideoFrameCallback(paintFrame);
    };
    tileFilm.requestVideoFrameCallback(paintFrame);
  }else{
    let raf=0,last=-1;
    const paintFrame=()=>{
      if(tileFilm.paused || document.hidden)return;
      if(tileFilm.currentTime!==last){drawCityTiles();last=tileFilm.currentTime;}
      raf=requestAnimationFrame(paintFrame);
    };
    tileFilm.addEventListener('playing',()=>{cancelAnimationFrame(raf);paintFrame();});
  }
  tileFilm.addEventListener('error',drawCityTiles);
  walkFilm.addEventListener('playing',()=>walkFilm.classList.add('playing'));
  walkFilm.addEventListener('error',()=>walkFilm.classList.remove('playing'));
  // One native decoder on touch devices. No per-frame WebGL uploads, and
  // a stalled or blocked stream leaves the whole poster visible underneath.
  const gridFilm=byId('city').querySelector('.city-grid');
  let films=[],cityPlaying=false;
  gridFilm.addEventListener('playing',()=>{
    if(!gridFilm.paused && gridFilm.readyState>=2)gridFilm.classList.add('playing');
  });
  for(const name of ['emptied','error','pause'])gridFilm.addEventListener(name,()=>{
    if(gridFilm.paused || gridFilm.error)gridFilm.classList.remove('playing');
  });
  function fitGridFilm(){
    const ratio=layout.w/height;
    const variant=ratio<.61?'phone':ratio<1.04?'tablet':ratio<1.54?'land':'wide';
    const src=gridFilm.dataset[variant];
    if(gridFilm.getAttribute('src')===src)return;
    gridFilm.classList.remove('playing');
    gridFilm.src=src;
    if(cityPlaying)resumeCity();
  }
  function bufferCity(){
    if(reduced.matches || films.length)return;
    films=layout.scrollFits?[gridFilm]:[walkFilm,tileFilm];
    for(const video of films){
      video.muted=true;
      video.preload='auto';
      if(video===gridFilm)fitGridFilm();
      else video.src=video.dataset.loop;
    }
  }
  function warmCity(){
    if(!layout.scrollFits || films.length)return;
    prepareImages(byId('city'));
    if(!navigator.connection?.saveData)bufferCity();
  }
  function resumeCity(){
    if(!cityPlaying || document.hidden || reduced.matches)return;
    for(const video of films){
      if(video.paused && !video.error)video.play().catch(()=>{}); // Keep its poster if autoplay is blocked.
    }
  }
  function cityVideos(visible){
    const active=visible && !reduced.matches && !document.hidden;
    if(cityPlaying===active)return;
    cityPlaying=active;
    if(active)resumeCity();
    else{
      for(const video of films)video.pause();
      if(reduced.matches)drawCityTiles();
    }
  }
  // Recover from a system pause or blocked autoplay on the next gesture.
  for(const name of ['pointerdown','keydown','wheel'])window.addEventListener(name,resumeCity,{passive:true});
  const total=layer(byId('city'),'634:13060');
  const people=new Intl.NumberFormat('en-US');
  function setCount(number){
    const row=total.querySelector('.copy-line');
    const value=people.format(number);
    if(row.textContent!==value)row.textContent=value;
  }
  function streetSequence(a,b,t){
    // 02 / 12–17. Translate the whole film over the stationary product.
    const y=shots.sample(between(t,.38,.63),[1080,972,765,540,284,82,0]);
    paint(b,'z-index',6);
    paint(b,'transform','translate3d(0,'+y/10.8+'%,0)');
    // The full-size film stays in the center while the neighbors enter.
    const grid=shots.sample(between(t,.75,1),[0,.10,.36,.63,.84,.97,1]);
    const magnification=3-2*grid;
    for(const node of [street,bg,gridFilm])paint(node,'transform','scale('+magnification+')');
    paint(layer(b,'634:13057'),'opacity',smooth(between(t,.63,.69)));
    const title=smooth(between(t,.63,.70)), corners=smooth(between(t,.68,.75));
    for(const line of b.querySelectorAll('.copy-line')){
      const q=line.closest('.projection')?title:corners;
      paint(line,'transform','translateY('+130*(1-q)+'%)');
    }
    setCount(Math.round(47000000*grid));
    for(const node of a.querySelectorAll('.hero-title,.hero-description,.hero-wave')){
      paint(node,'opacity',1-smooth(between(t,0,.12)));
    }
  }
  // Returns for the separate infrared → door sequence.
  const packed=Uint8Array.from(atob(window.SenseLidar || ''),c=>c.charCodeAt(0));
  const samples=[];
  let seed=341941;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<packed.length;i+=6){
    const sx=random()*2016-48, sy=random()*1134-27;
    samples.push({sx,sy,size:packed[i+4]/16,alpha:packed[i+5]/255,
      lag:random()*.105,phase:random()*6.283,
      drift:6+random()*15,depth:random()});
  }
  // Use the approved scanner SVG as a set of destinations, not a second cloud.
  let inkX=1,inkY=1,contours=[];
  let contoursRequested=false;
  function useContours(points){
    if(!points.length || contours.length)return;
    contours=points;
    // Give every remaining return a nearby location on the same edges.
    const count=contours.length;
    for(let i=count;i<samples.length;i++){
      const [x,y]=contours[i%count],d=samples[i];
      contours.push([x+2.4*Math.cos(d.phase),y+2.4*Math.sin(d.phase)]);
    }
    byId('entrance').classList.add('live-returns');
    schedule();
  }
  function prepareContours(){
    if(contoursRequested)return;
    contoursRequested=true;
    if(!reduced.matches)irPreview.src='assets/bike-ir-preview.webp';
    if(contours.length)return;
    fetch('assets/entrance-contours.svg').then(r=>r.text()).then(svg=>{
      useContours([...svg.matchAll(/M([\d.]+) ([\d.]+)H/g)].map(([,x,y])=>[+x,+y]));
    }).catch(()=>{}); // The original still is also the offline fallback.
  }

  // One small request covers the first swipe, even when full images and
  // meshes are still queued. Keep original images, alt text and crop rules.
  const quickGrid=new Image(),quickIR=new Image();
  function primeMobile(){
    fetch('assets/mobile-previews.json',{priority:'high'}).then(r=>r.json()).then(({images,door})=>{
      const src=name=>'data:image/webp;base64,'+images[name];
      const underlay=(node,name,img=node)=>{
        if(img.complete && img.naturalWidth)return;
        node.style.backgroundImage='url("'+src(name)+'")';
        img.addEventListener('load',()=>node.style.removeProperty('background-image'),{once:true});
      };
      if(!tilePoster.naturalWidth){
        quickGrid.onload=drawCityTiles;
        quickGrid.src=src('city-surround');
      }
      underlay(street,'city-walk',street.querySelector('img'));
      const lobby=dialogue.querySelector('[data-name="SENSE / entrance"]');
      underlay(lobby,'entrance',lobby.querySelector('img'));
      for(const img of stage.querySelectorAll('[data-poster] img,img[data-poster]')){
        const name=img.src.split('/').pop().split('.')[0];
        if(images[name])underlay(img,name);
      }
      for(const [id,key] of [['camera','cam'],['depth','depth'],['infrared','ir']]){
        const img=byId(id).querySelector('.optic-view');
        underlay(img.parentNode,'bike-'+key+'-preview',img);
      }
      if(layout.mobile){
        for(const id of portraits){
          const img=byId(id).firstElementChild.querySelector('img');
          underlay(img.parentNode,'headset-preview',img);
        }
      }
      quickIR.src=src('bike-ir-preview');
      // The same scan endpoints as entrance-contours.svg, in tenths of a pixel.
      if(!contours.length){
        const bytes=Uint8Array.from(atob(door),c=>c.charCodeAt(0));
        const points=new DataView(bytes.buffer);
        useContours(Array.from({length:bytes.length/4},(_,i)=>
          [points.getUint16(i*4,true)/10,points.getUint16(i*4+2,true)/10]));
      }
      schedule();
    }).catch(()=>{}); // Full assets and the SVG still work independently.
  }

  // Read the same cover crop that is visible on the page. A cell of the
  // breakup mask and its departing point always use the same release time.
  const irImage=byId('infrared').querySelector('.optic-view');
  const irPreview=new Image();
  let field=null;
  function prepareField(){
    if(reduced.matches || !layout.optics || field?.crop===layout.optics)return;
    const source=irImage.complete&&irImage.naturalWidth?irImage:irPreview.naturalWidth?irPreview:quickIR;
    if(!source.naturalWidth)return;
    const {w,h,optics:crop}=layout;
    const canvas=document.createElement('canvas');
    const cols=canvas.width=clamp(Math.round(w/2.7),240,720);
    const rows=canvas.height=clamp(Math.round(h/2.7),165,405);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    const ax=cols/w,ay=rows/h;
    c.drawImage(source,crop.x*ax,crop.y*ay,crop.width*ax,crop.height*ay);
    let frame;
    try{frame=c.getImageData(0,0,cols,rows);}
    catch{return;} // Local file origins may disallow reading image pixels.
    const pixels=frame.data, count=cols*rows;
    const release=new Float32Array(count),weight=new Float32Array(count);
    let total=0,photoWeight=0,noise=7143;
    const paperWeight=crop.photoH<h?9:22;
    for(let i=0;i<count;i++){
      const x=(i%cols+.5)/cols,y=(Math.floor(i/cols)+.5)/rows;
      const panel=x*w>=crop.cardX && x*w<w-crop.gap && y*h>=crop.cardY && y*h<h-crop.gap;
      // Bright edges supply the photograph's particles. The white panel
      // breaks into its own sparse, neutral grains, including the 3D layer.
      const red=pixels[4*i];
      const light=y*h<crop.photoH?Math.max(0,red-36)*(.35+red/200):0;
      if(!panel)photoWeight+=light;
      total+=panel?paperWeight:light;
      weight[i]=total;
      noise=(Math.imul(noise,1664525)+1013904223)>>>0;
      const ripple=.012*Math.sin(13*y+6*x)+.008*Math.cos(23*x-9*y);
      release[i]=.023+.085*(1-x)+.02*(1-y)+ripple+.062*(noise/4294967296);
      pixels[4*i]=16;pixels[4*i+1]=17;pixels[4*i+2]=16;
    }
    if(!photoWeight)return;
    let cell=0;
    for(let i=0;i<samples.length;i++){
      const d=samples[i],mark=total*(i+.1+.8*d.depth)/samples.length;
      while(cell<count-1&&weight[cell]<mark)cell++;
      const x=(cell%cols+.5)/cols,y=(Math.floor(cell/cols)+.5)/rows;
      d.x=x*1920;d.y=y*1080;d.start=release[cell];
      d.paper=x*w>=crop.cardX && x*w<w-crop.gap && y*h>=crop.cardY && y*h<h-crop.gap;
    }
    field={crop,canvas,c,frame,release};
    schedule();
  }
  irPreview.addEventListener('load',prepareField);
  irImage.addEventListener('load',prepareField);
  function breakFrame(t){
    if(t>=.21){
      ctx.fillStyle='#101110';
      ctx.fillRect(0,0,1920,1080);
      return;
    }
    const {canvas,c,frame,release}=field;
    // Binary coverage, not an opacity ramp. Untouched pixels stay at full contrast.
    for(let i=0;i<release.length;i++)frame.data[i*4+3]=t>=release[i]?255:0;
    c.putImageData(frame,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(canvas,0,0,1920,1080);
  }
  const ember=['#ff590f','#ff7028','#ff8542','#ff995c','#ffae79','#ffc094','#ffd1ae','#ffe0c8','#fff0e4','#fff'];
  function scanDoor(context,t){
    const {mobile,sx:ax,sy:ay,doorScale,doorX,doorY,doorZoom}=layout;
    const k=mobile?Math.max(1,layout.doorSpread/11.6):1;
    const leaving=t<.58;
    let lastColour;
    for(let i=0;i<samples.length;i++){
      const d=samples[i];
      if(leaving && t<d.start)continue;
      const a=d.phase+t*(12+6*d.depth);
      let px=d.sx+d.drift*Math.cos(a),py=d.sy+d.drift*Math.sin(a);
      let size=d.size*k,alpha=d.alpha*(.87+.09*Math.sin(2*a)),colour='#fff';
      if(leaving){
        // Let the dotted silhouette read before releasing it into the cloud.
        const free=d.paper?d.start+.055:.205+d.lag*.6;
        const flight=smooth(between(t,free,.465+d.lag));
        const curl=flight*(1-flight)*d.drift*11;
        px=mix(d.x,px,flight)+Math.sin(a)*curl;
        py=mix(d.y,py,flight)+Math.cos(a)*curl;
        const cool=smooth(between(t,free,.425+d.lag));
        if(!d.paper)colour=ember[Math.round(9*cool)];
        const grain=d.paper||mobile?3.2:4.15;
        size=mix((grain+1.6*d.depth)*k,size,cool);
        alpha=mix(.96,alpha,cool);
        px-=size*inkX*(1-flight)/2;py-=size*inkY*(1-flight)/2;
      }else if(t>.685){
        const point=contours[i],gather=smooth(between(t,.685+d.lag,.94+d.lag*.51));
        const dx=mobile?(doorX+point[0]*doorScale)/ax:1886.52+(point[0]-1886.52)*doorZoom/inkY;
        const dy=mobile?(doorY+point[1]*doorScale)/ay:540+(point[1]-540)*doorZoom/inkX;
        const curl=gather*(1-gather)*d.drift*6;
        px=mix(px,dx,gather)+Math.cos(a*1.6)*curl;
        py=mix(py,dy,gather)+Math.sin(a*1.3)*curl;
        if(mobile)alpha*=1-.53*gather;
      }
      if(px>1920 || py>1080 || px+size*inkX<0 || py+size*inkY<0)continue;
      if(colour!==lastColour){context.fillStyle=colour;lastColour=colour;}
      context.globalAlpha=alpha;
      context.fillRect(px,py,size*inkX,size*inkY);
    }
    context.globalAlpha=1;
  }
  let scattering=false;
  function scatter(t) {
    if(t<=0 || reduced.matches)return;
    scattering=true;
    if(t<1)breakFrame(t);
    scanDoor(ctx,t);
  }
  const footerShade=stage.querySelector('.footer-shade');
  function transition(a,b,t){
    const p=smooth(t);
    if(b.id==='footer'){
      const lift=reduced.matches?Number(t>=.5):p;
      paint(b,'translate','0 '+(100*(1-lift))+'%');
      paint(footerShade,'opacity',.48*lift);
      return;
    }
    if(reduced.matches){
      if((a.id==='fits'||a.querySelector('.dock-copy')) && t>=.5)paint(a,'opacity',0);
      paint(b,'opacity',t>=.5?1:0);return;
    }
    if(a.id==='hero'){streetSequence(a,b,t);return;}
    const sameProduct=['main-button','voice-button','spring-clip'].includes(a.id);
    if(a.id==='dock'||a.id==='alignment'){
      paint(b,'background-color','transparent');
      // Pair the outgoing rows with the next instruction's actual reveal.
      // Only the leaders need to leave as soon as the model moves.
      const nextRows=tracks.get(b).keys.filter(key=>key.apply!==leader);
      for(const scene of [a,b]){
        const incoming=scene===b;
        for(const n of scene.children){
          if(n.hasAttribute('data-poster')){
            // Transparent fallback stills must never show two poses together.
            paint(n,'visibility',scene.inert?'hidden':'visible');
            continue;
          }
          const fixed=(n.matches('p')&&n.style.top==='41px')||n.style.display==='contents';
          if(fixed){
            const indicator=n.style.display==='contents';
            for(const item of indicator?n.children:[n]){
              paint(item,'opacity',incoming?0:1);
              if(indicator&&!incoming&&item.tagName==='DIV')translate(item,(layout.mobile?(layout.w-2*layout.gap)/3/layout.sx:150)*smooth(between(t,.11,.86)),0);
            }
            continue;
          }
          if(n.classList.contains('dock-details')){
            const seated=a.id==='dock'?.93:.85;
            paint(n,'opacity',incoming?smooth(between(t,seated,seated+.06)):1-smooth(between(t,0,.16)));
          }else if(!incoming){
            n.querySelectorAll('.rise-in').forEach((row,i)=>{
              const next=nextRows[i]||nextRows.at(-1);
              paint(row,'translate','0 '+(-130*smooth(next.q))+'%');
            });
          }
        }
      }

      return;
    }
    if(sameProduct){
      // Keep the label with its feature through the first part of the turn.
      const gate=entrances[b.id];
      const fade=smooth(between(t,gate-.16,gate));
      if(hasExterior())paint(b,'background-color','transparent');
      else{
        // Without WebGL, reveal the next opaque still over the last one.
        // Leave the caption edge until the end of the wipe.
        const edge=112*smooth(between(t,0,gate+.11));
        const direction=layout.mobile?'bottom':'left';
        paint(b,'mask-image','linear-gradient(to '+direction+',black '+(edge-12)+'%,transparent '+edge+'%)');
      }
      for(const child of a.children)if(!child.hasAttribute('data-poster'))paint(child,'opacity',1-fade);
      for(const child of b.children)if(!child.hasAttribute('data-poster'))paint(child,'opacity',smooth(between(t,gate,gate+.13)));
      return;
    }
    if(a.id==='city'){
      // 03 / 02–10. All captions, films and the finished count travel together.
      const rise=smooth(between(t,0,.45));
      paint(a,'z-index',6);
      paint(a,'transform','translate3d(0,'+(-100*rise)+'%,0)');
      if(!hasExterior()){
        const zoom=smooth(between(t,.45,.86));
        const backup=b.querySelector('.front-backup');
        backup.hidden=false;
        paint(backup,'opacity',1-zoom);
        paint(b.querySelector('[data-poster]'),'opacity',zoom);
      }
      return;
    }
    if(a.id==='usb-c'){
      // 05/01–08. The paper edge follows the pullback, rounding only in flight.
      const field=b.querySelector('.optic-field'),u=between(t,0,.70);
      const left=shots.sample(u,[0,0,0,34,72,58,26,0])*layout.scale;
      const right=shots.sample(u,[0,0,0,0,0,0,14,0])*layout.scale;
      paint(field,'--land',shots.sample(u,[0,0,0,184,515,933,1267,1436])/1436);
      paint(field,'--rim',shots.sample(u,[0,0,0,0,0,0,11,40])/40);
      paint(field,'--corners',left+'px '+right+'px '+right+'px '+left+'px');
      // On stacked layouts the upper divider belongs to the heading.
      const rules=smooth(between(t,.65,.85));
      paint(b.querySelector('.lens-head'),'opacity',rules);
      paint(b.querySelector('.lens-art'),'opacity',rules);
      paint(a,'z-index',3);
      paint(a,'background-color','transparent');
      for(const line of a.querySelectorAll('.copy-mask'))paint(line,'clip-path','inset(0 -.1em '+smooth(between(t,0,.15))*100+'% -.1em)');
      for(const child of a.children)if(!child.closest('.copy')&&!child.querySelector('.copy-mask'))paint(child,'opacity',1-smooth(between(t,0,.25)));
      return;
    }
    if(a.id==='camera'||a.id==='depth'){
      // Wipe only the spectrum. Keep the dividing rules and the camera still.
      paint(b,'background-color','transparent');
      paint(b.querySelector('picture'),'clip-path','inset(0 '+(100-100*p)+'% 0 0)');
      if(t<.18){
        paint(b.querySelector('.optic-field'),'visibility','hidden');
        paint(b.querySelector('.lens-card'),'visibility','hidden');
        for(const row of a.querySelectorAll('.copy-mask'))paint(row,'clip-path','inset(0 -.1em '+100*smooth(t/.18)+'% -.1em)');
      }
      return;
    }
    if(a.id==='infrared'){
      if(!field || field.crop!==layout.optics)prepareField();
      if(contours.length && field?.crop===layout.optics){
        paint(plate,'z-index',5);
        paint(b,'visibility','hidden');
        scatter(t);
      }else{
        // Static fallback for unavailable SVG or cross-origin bitmap reads.
        const still=contours.length?plate:b;
        paint(still,'z-index',5);
        paint(still,'clip-path','inset(0 0 0 '+(100-100*p)+'%)');
        if(contours.length){
          paint(b,'visibility','hidden');
          paint(plate,'background-color','#101110');
          scatter(1);
        }
      }
      return;
    }
    if(b===dialogue){
      paint(b,'opacity',doorPhoto(t));

      return;
    }
    if(b.id==='sound-map'){
      const {x,lift,radius}=shots.soundPan(t);
      // Keep the doorway still behind the rounded leading edge.
      translate(b,x,0);
      const r=radius*(layout.mobile?layout.scale:1)+'px';
      paint(b,'border-radius',r+' 0 0 '+r);
      // The background stays full height while the contents settle together.
      for(const child of b.children){
        if(layout.mobile&&child.matches('[data-poster],[data-layer="738:7621"]')){
          paint(child,'translate','-50% calc(-50% + '+lift*layout.sy+'px)');
        }else translate(child,0,lift);
      }
      return;
    }
    if(b.id==='spatial-audio'){
      for(const child of a.children){
        if(!child.hasAttribute('data-poster'))paint(child,'opacity',1-smooth(between(t,0,.125)));
      }
      paint(b,'z-index',5);portrait(b,t,.62,.955);
      return;
    }
    if(['voice-control','bone-conduction','open-ear'].includes(b.id)){
      const fade=smooth(between(t,.32,.54));
      paint(a.querySelector('[data-name^="Посадка /"]'),'opacity',1-fade);
      paint(a,'--portrait-shade',.16*fade);
      portrait(b,t,.13,.955,a);return;
    }
    if(b.id==='fits'){
      if(layout.mobile)paint(a.querySelector('.portrait-copy'),'opacity',1-smooth(between(t,0,.18)));
      const slide=smooth(between(t,0,1));
      translate(b,1920*(1-slide),0);translate(a,-1920*slide,0);
      return;
    }
    if(a.id==='fits'){
      if(layout.scrollFits){
        // The studio follows this exact translation above the fixed cradle.
        paint(a,'z-index',3);
        translate(a,0,-1080*t);
        for(const child of b.children){
          if(!child.hasAttribute('data-poster'))paint(child,'visibility','hidden');
        }
        return;
      }
      if(t>=.8){
        paint(b,'z-index',5);
        if(studio.has('dock'))paint(b,'background-color','transparent');
      }
      paint(a,'z-index',3);paint(a,'background-color','transparent');
      [...a.children].slice(0,2).forEach((panel,i)=>{
        const q=(i?1:-1)*smooth(between(t,0,.80));
        translate(panel,960*q,0);
      });
      return;
    }
    if(b.id==='kits'){
      paint(b,'background-color','transparent');
      for(const child of a.children){
        if(child.matches('.dock-progress')){
          for(const n of child.children)translate(n,0,124*smooth(between(t,0,.61)));
        }else if(child.classList.contains('dock-copy')){
          // Keep the last instruction until the first kit card reaches it.
          paint(child,'opacity',1-smooth(layout.mobile?between(t,.18,.34):between(t,.34,.52)));
        }else paint(child,'opacity',1-smooth(between(t,0,.18)));
      }
      for(const [i,card] of [...b.querySelectorAll('[data-select-kit]')].entries()){
        const [x,y,q]=shots.kitShift(t,layout.mobile?[1,0,2][i]:i);
        translate(card,x,y);paint(card,'opacity',q);
      }
      return;
    }
    if(b.id==='demo'){
      const pose=shots.demoPose(t),remaining=1-pose.slide;
      // The FAQ is a reflection in the front glass, above the 3D layer.
      paint(a,'z-index',5);
      paint(a,'opacity',pose.alpha);
      paint(a,'background-color','rgba(17,19,17,'+pose.backdrop+')');
      paint(a,'scale',pose.scale);
      translate(a,0,pose.y);
      if(!pose.alpha)paint(a,'visibility','hidden');
      const form=layer(b,'807:29279');
      if(layout.mobile)paint(form,'translate','0 '+(100*remaining)+'%');
      else translate(form,960*remaining,0);
      if(!layout.mobile)translate(layer(b,'807:29278'),480*remaining,0);
      return;
    }
    if(b.id==='faq'){translate(b,0,1080*(1-p));paint(b,'z-index',6);return;}
  }
  const rotationLabels={
    fits:['752:7676','752:7699'],
    kits:['791:27260']
  };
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
    if(!intro || drawSignal)studio.start?.();
    for (const node of lastVisible) {
      if (!visible.has(node)) { node.inert=true;node.classList.remove('is-visible','entered'); }
    }
  }
  let displayed=0,filtered=0,stamp=0,snap=true;
  let previousPosition=-1;
  const turnRate={fits:.026,kits:.021,demo:.021};
  let turnScene='',turnTime=0,lastTurn=null;
  function updateModels(a,b,t){
    // Scroll places the objects. Once assembled they turn on the frame clock.
    const fits=(a.id==='fits'&&(layout.scrollFits||t<.8))||(a.id==='open-ear'&&t>0);
    const kits=a.id==='kits'||(a.id==='charging'&&t>.42);
    const demo=a.id==='demo'||(a.id==='faq'&&t>.485);
    const scene=fits?'fits':kits?'kits':demo?'demo':'';
    if(scene!==turnScene){
      turnScene=scene;
      lastTurn=null;
      turnTime=0;
    }
    const assembling=a.id==='charging'&&t<.87;
    const rotating=scene&&!assembling&&a.id!=='faq'&&!(a.id==='demo'&&t>=1)&&studio.has('rear');
    if(rotating&&lastTurn!==null)turnTime+=Math.max(0,stamp-lastTurn);
    lastTurn=rotating?stamp:null;
    // Integrate a short ease-in, then keep a constant speed through every wrap.
    const u=clamp(turnTime/600);
    const elapsed=600*u*u*u*(1-u*.5)+Math.max(0,turnTime-600);
    let angle=scene?elapsed*turnRate[scene]%360:0;
    if(assembling)angle=(angle>180?angle-360:angle)*smooth(between(t,.42,.87));
    const gate=entrances['main-button'];
    const veil=a.id==='city'?(tracks.get(b.node)?.veil||0)*smooth(between(t,gate,gate+.13)):0;
    const moving=shots.paint(a.id,b?.id,t,angle,veil);
    if(fits)rotation(byId('fits'),(shots.bandYaw(angle)%360+360)%360);
    if(kits)rotation(byId('kits'),(angle+360)%360);
    if(rotating||moving)schedule();
  }
  const ir=sceneMap.get('infrared');
  const storyStart=at('entrance');
  // The entire breakup and reassembly follow input, including a reversal
  // before the cloud has formed. Stop on the stills at either end.
  const inParticles=(y,dir)=>dir>0
    ? y>=ir.start-1.5/height && y<storyStart-1.5/height
    : y>ir.start+ir.hold+1.5/height && y<=dialogueStops[0]+1.5/height;
  const scrubParticles=y=>scrollTo(0,clamp(y,anchor('infrared'),dialogueStops[0])*height);
  const inStory=y=>y>=storyStart-1.5/height && y<=foundNumber+1.5/height;
  const inPan=(y,dir)=>dir>0
    ? y>=foundNumber-1.5/height && y<at('sound-map')-1.5/height
    : y>foundNumber+1.5/height && y<=at('sound-map')+sceneMap.get('sound-map').hold;
  const panTo=y=>scrollTo(0,clamp(y,foundNumber,anchor('sound-map'))*height);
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
    const progress=ride.progress?ride.progress(t):mask?t:smooth(t);
    const y=mix(from,to,progress);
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
      const finish=ride.finish;
      ride=null;
      finish?.();
    }
    else schedule();
  }
  // The scene itself eases its mask or translation. Drive just that part
  // of the timeline, then land within the still range of the requested card.
  function cardSpan(id,ms,begin=0){
    const step=sceneMap.get(id),edge=step.start+step.hold;
    const next=steps[steps.indexOf(step)+1];
    const left=edge+step.travel*begin,right=edge+step.travel;
    return {id,left,right,edge,ms,low:begin?left:step.start,high:next.start+next.hold,
      back:anchor(id),forward:anchor(next.id)};
  }
  // Timed dialogue steps for wheel, keyboard and partial slide settling.
  const storySpans=[1320,1980,680,1780].map((ms,i)=>{
    const left=dialogueStops[i],right=dialogueStops[i+1];
    return {id:dialogueIds[i],story:true,ms,left,right,edge:left,back:left,forward:right,
      low:i===0?storyStart:left,high:right};
  });
  const cameraEntry=cardSpan('usb-c',1620,.13);
  const portraitSpans=[cardSpan('sound-map',810,.62),...portraits.slice(0,-1).map(id=>cardSpan(id,820))];
  const spans=[
    cameraEntry,cardSpan('camera',930),cardSpan('depth',930),
    ...storySpans,...portraitSpans
  ];
  const reverseSpans=spans.slice().reverse();
  // The added time belongs to a specific interval of the scroll path.
  // On reversal, budget only the fraction still ahead of the playhead.
  function stretchInterval(ride,start,end,addedMs){
    const {from,to,ms}=ride;
    const extra=addedMs*Math.abs(between(to,start,end)-between(from,start,end));
    if(!extra)return;
    const a=ms*between(start,from,to),b=ms*between(end,from,to);
    ride.ms+=extra;
    ride.progress=t=>{
      const elapsed=t*ride.ms;
      return (elapsed-extra*between(elapsed,Math.min(a,b),Math.max(a,b)+extra))/ms;
    };
  }
  function turn(span,dir,origin=displayed){
    const {left,right,ms}=span;
    // On entry from a free-scrolling section the camera can lag scrollY.
    // Continue from the visible frame instead of cutting to the edge.
    const from=origin<span.low || origin>span.high ? origin : clamp(origin,span.edge,right);
    // When leaving the first card backwards, finish on the complete
    // headset or USB-C shot, never on a partly opened aperture.
    const to=dir>0?right:span.edge;
    const rest=dir>0?span.forward:span.back;
    if(reduced.matches || Math.abs(to-from)<.001){
      ride=null;scrollTo(0,rest*height);snap=true;schedule();return;
    }
    // Use the same time per unit on the way back and on interrupted turns.
    // The lead-in to the first mask and the lens is normally scrubbed by hand.
    const duration=ms*Math.abs(to-from)/(right-left);
    glide(to,clamp(duration,80,ms*(right-span.edge)/(right-left)+240),true,from);
    if(span===cameraEntry){
      const [start,end]=shots.lensOpen.map(t=>mix(span.edge,span.right,t));
      stretchInterval(ride,start,end,720);
    }else if(span===storySpans[0]){
      // Give VOICE ASSIST a readable beat before LISTENING and the question.
      const first=at('dialogue-1');
      stretchInterval(ride,mix(entrance.start+entrance.hold,first,.82),mix(first,askDoor,.08),820);
    }else if(span===storySpans[1]){
      stretchInterval(ride,mix(left,right,sweepStart),mix(left,right,sweepEnd),
        doorSweepMs-ms*(sweepEnd-sweepStart));
    }
    ride.span=span;
    ride.rest=rest;
    if(span.story)ride.y=scrollY;
  }
  function stepInput(dir,distance,repeat){
    const y=scrollY/height,eps=1.5/height;
    if(ride){
      if(!repeat && dir!==Math.sign(ride.to-ride.from)){
        if(ride.span)turn(ride.span,dir);
        else glide(ride.from,550);
      }
      return true;
    }
    if(inParticles(y,dir)){
      const next=y+dir*distance;
      if(next<anchor('infrared') || next>dialogueStops[0]){
        scrubParticles(next);
        return true;
      }
      return false;
    }
    // The final answer and the headset are connected by a freely scrubbed pan.
    // A long gesture may reach its far end, but must not start another step.
    if(inPan(y,dir)){
      const next=y+dir*distance;
      if(next<foundNumber || next>anchor('sound-map')){
        panTo(next);
        return true;
      }
      return false;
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
        // Arriving from a free scroll lands on the boundary still first.
        if(!inStory(y)){
          const stop=dir>0?left:right;
          glide(stop,clamp(Math.abs(stop-displayed)*700,120,600),false,displayed);
          return true;
        }
      }
      // A scrollbar can land in the dialogue from several chapters away.
      // Settle that slide from its native position, not the distant old shot.
      const jumped=span.story && Math.abs(y-displayed)>1;
      turn(span,dir,jumped?y:displayed);
      return true;
    }
    return false;
  }
  window.addEventListener('wheel',e=>{
    if(intro||navigating||e.ctrlKey||document.querySelector('dialog[open]'))return;
    const y=scrollY/height,sideways=Math.abs(e.deltaX)>Math.abs(e.deltaY);
    const story=inStory(y);
    if(sideways && !ride && inPan(y,Math.sign(e.deltaX))){
      const dx=e.deltaX*(e.deltaMode===1?32:e.deltaMode===2?height:1);
      e.preventDefault();panTo(y+dx/height);return;
    }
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
      const sustained=age>=(reduced.matches?300:900) && delta>=wheelStep.peak*.5;
      // Consume a decaying trackpad tail without extending the deadline.
      // A new impulse or sustained input can make progress without a pause.
      if(ride || (!renewed && !sustained && age<Math.max(1200,wheelStep.duration+160))){
        wheelStep.last=now;wheelStep.delta=delta;
        wheelStep.peak=Math.max(wheelStep.peak,delta);
        e.preventDefault();return;
      }
    }
    wheelStep=null;
    if(stepInput(dir,distance,false)){
      wheelStep={dir,start:now,last:now,peak:delta,delta,duration:ride?.ms||0};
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
    if(d && !ride && inParticles(y,d)){
      e.preventDefault();
      scrubParticles(y+d*(e.key.startsWith('Arrow')?40/height:.85));
      return;
    }
    if(d && !ride && inPan(y,d)){
      e.preventDefault();
      panTo(y+d*(e.key.startsWith('Arrow')?40/height:.85));
      return;
    }
    if(d && layout.compact && !ride && y>=at('fits') && y<at('kits')+sceneMap.get('kits').hold){
      e.preventDefault();
      scrollBy(0,d*(e.key.startsWith('Arrow')?40:.85*height));
      return;
    }
    if(d && stepInput(d,e.key.startsWith('Arrow')?.05:1,e.repeat))e.preventDefault();
  });
  // Measure the drag in viewport units. Release velocity sets the braking
  // distance independently of the size and number of scenes in the way.
  let swipe;
  window.addEventListener('touchstart',e=>{
    swipe=null;
    if(ride?.coast){
      if(ride.span?.story)scrollTo(0,displayed*height);
      ride=null;
    }
    if(intro||navigating||e.touches.length!==1||
       e.target.closest('dialog,button:not([data-question],.inspect-clip),input,textarea,select,a:not([data-select-kit]),nav'))return;
    const {clientX:x,clientY:y}=e.touches[0];
    swipe={x,y,start:ride?displayed:scrollY/height,list:e.target.closest('.faq-list'),last:0,time:e.timeStamp,speed:0};
  },{passive:true});
  window.addEventListener('touchmove',e=>{
    if(!swipe || !e.cancelable || e.touches.length!==1)return;
    const dx=swipe.x-e.touches[0].clientX,dy=swipe.y-e.touches[0].clientY;
    if(swipe.sideways==null){
      if(Math.max(Math.abs(dx),Math.abs(dy))<5)return;
      const {list,start}=swipe;
      const sideways=Math.abs(dx)>Math.abs(dy),dir=Math.sign(dx);
      if(list && !sideways && (dy>0?list.scrollTop+list.clientHeight<list.scrollHeight-1:list.scrollTop>1)){
        swipe=null;return;
      }
      // A horizontal gesture on a model still belongs to manual rotation.
      if(sideways && !inStory(start) && !inParticles(start,dir) && !inPan(start,dir) &&
         !(start>=at('open-ear')-.002 && start<at('fits'))){swipe=null;return;}
      swipe.sideways=sideways;
      swipe.unit=sideways?innerWidth:height;
      if(ride){swipe.start=displayed;ride=null;}
    }
    e.preventDefault();
    const distance=(swipe.sideways?dx:dy)*1.5/swipe.unit;
    const dt=Math.max(8,e.timeStamp-swipe.time);
    const speed=(distance-swipe.last)*1000/dt;
    // A turn or a pause discards momentum from the old direction.
    const blend=dt>90 || speed*swipe.speed<=0 ? 1 : 1-Math.exp(-dt/42);
    swipe.speed=mix(swipe.speed,speed,blend);
    swipe.last=distance;swipe.time=e.timeStamp;
    scrollTo(0,clamp(swipe.start+distance,0,length)*height);
    snap=true;schedule();
  },{passive:false});
  window.addEventListener('touchend',e=>{
    const drag=swipe;
    swipe=null;
    if(drag?.sideways==null || e.touches.length || navigating || reduced.matches)return;
    const freshness=1-between(e.timeStamp-drag.time,35,110);
    const v=clamp(drag.speed*freshness,-7,7);
    const from=scrollY/height;
    // Match the speed at lift-off and ease to zero. At an edge, shorten
    // the braking time instead of crawling through the remaining pixels.
    const ms=Math.min(1680,540+190*Math.abs(v));
    const power=2.3;
    let to=clamp(from+v*ms/(1000*power),0,length);
    // A flick can cross any number of portraits. If it would leave a
    // caption cut by the opening, coast to the nearer complete photograph.
    const photo=portraitSpans.find(s=>to>s.left && to<s.right);
    if(photo){
      const forward=photo.id==='sound-map'?drag.last>0:to>(photo.left+photo.right)/2;
      to=forward?photo.right:photo.edge;
      const duration=v?(to-from)*1000*power/v:0;
      if(duration<120 || duration>1680){
        glide(to,clamp(Math.abs(to-from)*620,160,590),false,from);
        ride.coast=true;
        return;
      }
    }else if(Math.abs(v)<.09){
      // A paused finger may have already fired scrollend during the drag.
      // Finish the interrupted exchange on release, even without momentum.
      const eps=1.5/height;
      const line=storySpans.find(s=>from>s.left+eps && from<s.right-eps);
      if(line){
        turn(line,Math.sign(drag.speed||drag.last),from);
        if(ride)ride.coast=true;
      }
      return;
    }
    // A faster throw can cross several replies, or leave the dialogue altogether.
    const line=storySpans.find(s=>to>s.left && to<s.right);
    if(line){
      if(from>=line.left && from<=line.right){
        turn(line,Math.sign(v),from);
        if(ride)ride.coast=true;
        return;
      }
      to=to-line.left<line.right-to?line.left:line.right;
    }
    if(Math.abs(to-from)*height<1)return;
    glide(to,(to-from)*1000*power/v,false,from);
    ride.coast=true;
    ride.progress=t=>1-(1-t)**power;
  },{passive:true});
  window.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
  // A click is not a scroll cancellation. A scrollbar drag is detected in rideFrame.
  window.addEventListener('pointerdown',()=>{wheelStep=null;});
  const siteHeader=document.querySelector('[data-name="SENSE / Site header"]');
  // Measure travel from the last turning point. Fractional trackpad deltas
  // and a little spring-back at the end of a swipe must not flip the bar.
  let headerOrigin=0;
  function trackHeader(target){
    if(target<=0){
      headerHidden=false;
      headerOrigin=0;
    }else if(headerHidden){
      headerOrigin=Math.max(headerOrigin,target);
      if((headerOrigin-target)*height>=22-.001){headerHidden=false;headerOrigin=target;}
    }else{
      headerOrigin=Math.min(headerOrigin,target);
      if((target-headerOrigin)*height>=40-.001){headerHidden=true;headerOrigin=target;}
    }
  }
  const inspectClip=document.querySelector('.inspect-clip');
  function update(now) {
    request=0;
    if(document.hidden)return;
    if(!fontsReady)return;
    if (intro) { playIntro(now); commitVisible(); return; }
    const target=clamp(rideFrame(now)??scrollY/height,0,length+.001);
    trackHeader(target);
    if(target!==lastNative)returning=target>0&&target<lastNative;
    lastNative=target;
    // Touch moves and timed rides already have their own playhead.
    // All free scroll, including the particle field and the pan, uses one
    // continuous response. Integrate both filter stages at the frame rate.
    const delta=now-stamp;stamp=now;
    const gap=target-displayed;
    if(snap || ride?.span?.story || reduced.matches || Math.abs(gap)*height<.15){
      displayed=filtered=target;
    }else{
      const dt=delta>100?16.67:clamp(delta,0,42);
      const heroT=displayed/steps[0].travel;
      const cityEase=smooth(between(heroT,.25,.38))*(1-smooth(between(heroT,1.32,1.47)));
      const step=dt/(50+18*cityEase),decay=Math.exp(-step);
      // Discard residual velocity on a reversal. Never overshoot a new stop.
      filtered=clamp(filtered,Math.min(displayed,target),Math.max(displayed,target));
      const next=target+((displayed-target)+(filtered-target)*step)*decay;
      filtered=target+(filtered-target)*decay;
      const limit=Math.max(.094,(Math.abs(gap)-1)*.16);
      displayed+=clamp(next-displayed,-limit,limit);
    }
    snap=false;
    if(displayed!==target)schedule();
    // With a fast Home gesture the rendered scene can lag behind scrollY.
    window.SenseNavigation.present(headerHidden,target*height<=1 && displayed<.12);
    // Some engines round a scroll destination down to the next CSS pixel.
    const position=length-displayed<1.1/height?length:displayed;
    // The last scroll stop is the fully raised sheet over the still-mounted demo.
    const i=steps.findIndex((s,k)=>k===steps.length-2 || position<steps[k+1].start-.00001);
    const a=steps[i], b=steps[i+1];
    const t=b?between(position,a.start+a.hold,a.start+a.hold+a.travel):0;
    if(lastTurn!==null && position===previousPosition && !focusTarget && !reduced.matches &&
       [...visible].every(n=>{
         const track=tracks.get(n);
         return !track || track.time===(n.classList.contains('entered')?track.end:0);
       })){
      updateModels(a,b,t);
      return;
    }
    prepareCopy(siteHeader);
    if(a.id==='hero' && t>(layout.scrollFits ? .69 : 0))studio.prepare('clip');
    else if(position!==previousPosition)prepareModels(a.id);
    const previous=steps[i-1];
    if(previous)prepareImages(previous.node);
    // Start the large photo in the preceding hardware sequence, off the intro path.
    if(b?.id==='usb-c')prepareImages(sceneMap.get('camera').node);
    if(layout.scrollFits && (a.id==='open-ear'||a.id==='fits'))prepareImages(byId('dock'));
    if(b && (b.id==='sound-map'||portraits.includes(b.id)) && steps[i+2])prepareImages(steps[i+2].node);
    if(b && (a.id!=='hero'||t>0))prepareImages(b.node);
    // Never suspend an input animation while a photo is decoding.
    prepareImages(a.node);
    resetVisible();
    const coveringDock=layout.scrollFits && a.id==='fits' && !reduced.matches;
    const switchAt=a.id==='dock'||a.id==='alignment'?entrances[b.id]:.55;
    const active=(reduced.matches?t>=.5:!coveringDock && t>switchAt)?b:a;
    const same=a.node===b?.node;
    currentBase=a.node;
    if(position!==previousPosition)reversing=position<previousPosition;
    reverseLimit=1;
    show(a.node,1,same||active===a);prepareCopy(a.node);reveal(a.node,true);
    if(a.id==='main-button')a.node.querySelector('.front-backup').hidden=true;
    if(b && t>0 && !same){
      show(b.node,b.id==='footer'?6:2,active===b);prepareCopy(b.node);
      const gate=coveringDock?1:(entrances[b.id]??1);
      // In the spectrum wipes the outgoing lens panel covers the new one
      // at the gate. Finish winding the new copy back before that hand-off.
      if(!reduced.matches){
        const wipe=b.id==='depth' || b.id==='infrared';
        reverseLimit=wipe && reversing ? between(t,gate,1) : between(t,Math.max(0,gate-.44),gate);
      }
      reveal(b.node,t>=gate||reduced.matches,t);
      transition(a.node,b.node,t);
    }
    if(a.id==='city' || (reduced.matches && b?.id==='city' && t>0))setCount(47000000);
    if(a.id==='entrance'&&!reduced.matches){
      if(contours.length)scatter(1);
      paint(plate,'opacity',1-doorPhoto(t));
    }
    if(visible.has(dialogue))conversation(position);
    if(a.id==='hero' && t===0)warmCity();
    if((a.id==='hero' && t>0) || a.id==='city' || a.id==='main-button')bufferCity();
    cityVideos((a.id==='city' && t<.51) || (a.id==='hero' && t>.29));
    inspectClip.hidden=!(a.id==='hero' && t===0 && hasExterior());
    if(reduced.matches){
      if(active.id in rotationLabels)rotation(active.node,0);
      shots.paint(active.id==='footer'?'demo':active.id,null,0);
    }else updateModels(a,b,t);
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
  const loader=byId('preloader'), hero=byId('hero'), cloud=loader.querySelector('canvas');
  const introCounter=layer(loader,'634:12835'), metal=loader.querySelector('.signal-product');
  const captions=[layer(loader,'655:13108'),...loader.querySelectorAll(':scope > .copy, .loading-progress > .copy')];
  let heroDirty=true,heroPose,drawSignal,labels;
  // Allow the scan to settle before the points gather. Camera and hero
  // timings are independent of this opening beat.
  const phraseMs=3320, loaderEnd=12000, loaderMs=phraseMs+2190, heroMs=1950, labelEntrance=120;
  let signalTimeout;
  function playIntro(now){
    if(!introStart)introStart=now;
    // Reveal the labels, then pause the clock until the points can be drawn.
    const waiting=!drawSignal;
    const elapsed=Math.min(Math.max(0,now-introStart),waiting ? labelEntrance : Infinity);
    const afterLoad=elapsed-loaderMs;
    const ms=elapsed<phraseMs ? elapsed*4800/phraseMs :
      afterLoad<0 ? 4800+(elapsed-phraseMs)*7200/(loaderMs-phraseMs) : loaderEnd+afterLoad*3000/heroMs;
    const q=(start,end)=>smooth(between(ms,start,end));
    if(heroDirty || ms>=loaderEnd){
      resetVisible();show(hero,1,false);show(loader,5,false);prepareCopy(hero);prepareCopy(loader);
      if(heroDirty){
        shots.paint('hero',null,0);
        heroDirty=false;
      }
    }
    const ink=introCounter.querySelector('.copy-line');
    const value=String(Math.min(100,Math.floor(100*elapsed/loaderMs))).padStart(3,'0');
    if(ink.textContent!==value)ink.textContent=value;
    // Let the exterior start first. Use the rest of the intro to buffer both films.
    if(drawSignal && elapsed>950 && (hasExterior() || elapsed>2650))warmCity();
    if(ms<=loaderEnd)drawSignal?.(ms,layout,heroPose);
    // Keep the metal exactly registered from the final dots to the paper.
    cloud.style.opacity=String(1-q(9960,12000));
    metal.style.opacity=String(q(9960,12000));
    const offset=115*(1-q(0,290)-q(12000,12300));
    if(ms>=loaderEnd || !loader.dataset.open){
      for(const label of captions){
        const line=label.querySelector('.copy-line');
        line.style.transform='translateY('+offset+'%)';
      }
      const marker=layer(loader,'634:12832');
      marker.style.transform='translateY('+offset*1.8+'%)';
      if(ms>=290)loader.dataset.open='true';
    }
    if(ms>=loaderEnd){
      paint(loader,'opacity',1-q(12000,12600));
      const width=100*(1-q(12580,13260));
      const [left,right]=hero.querySelectorAll('.hero-wave img');
      paint(left,'clip-path','inset(0 0 0 '+width+'%)');
      paint(right,'clip-path','inset(0 '+width+'% 0 0)');
      const nav=siteHeader.querySelector('nav');
      if(!labels){
        labels=[...hero.querySelectorAll('.hero-title .copy-line,.hero-description .copy-line'),
          nav.querySelector('[data-name="Brand / SENSE"] .copy-line'),
          ...nav.querySelectorAll('[data-name="Links / Center"] .copy-line'),
          nav.querySelector('[data-name="Action / Request a demo"] .copy-line')];
      }
      const starts=[13260,13500,13625,14200,14265,14325,14385,14445,14500];
      labels.forEach((line,i)=>paint(line,'transform','translateY('+115*(1-q(starts[i],starts[i]+(i<3?560:490)))+'%)'));
      const cta=nav.querySelector('[data-name="Action / Request a demo"]');
      paint(cta,'opacity',q(14300,14600));
      if(layout.compact)paint(nav,'opacity',q(14200,14720));
    }
    if(ms>=15000){finishIntro();return;}
    stage.dataset.current='preloader';
    if(!waiting || elapsed<labelEntrance)schedule();
  }
  function finishIntro(){
    clearTimeout(signalTimeout);
    if(!location.hash || location.hash==='#hero'){
      if(!reduced.matches)shots.primeTurn();
    }
    intro=false;drawSignal=null;cloud.width=cloud.height=0;
    window.SenseNavigation.dock();document.documentElement.style.overflow='';schedule();
  }
  function go(id,focus=false,edge=''){
    const mark=dialogueMark(id);
    const aliases={'dialogue-3':'dialogue-2','dialogue-6':'dialogue-5','dialogue-7':'dialogue-8','pulse-1':'sound-map','pulse-2':'sound-map'};
    id=aliases[id]||id;
    const step=sceneMap.get(id);
    if(!step)return false;
    if(intro)finishIntro();
    swipe=null;ride=null;wheelStep=null;
    snap=true;
    if(id==='demo')window.dispatchEvent(new Event('sense-demo'));
    const top=(mark??(step.start+Math.min(.035,step.hold/2)))*height;
    previousPosition=-1;
    headerHidden=id!=='hero';headerOrigin=Math.round(top)/height;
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
    const source=stage.dataset.current;
    const commit=()=>{
      if(push){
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
    if(!reduced.matches && source==='faq' && id==='demo' && push){
      // Contact us travels through the same poses as a manual scroll.
      // Only commit the URL and move focus after an uninterrupted ride.
      const faq=sceneMap.get('faq');
      const from=Math.max(faq.start+faq.hold,displayed);
      const to=anchor(id);
      window.dispatchEvent(new Event('sense-demo'));
      glide(to,Math.max(500,1680*(to-from)/faq.travel),true,from);
      ride.finish=commit;
    }else if(reduced.matches || intro || !document.startViewTransition)commit();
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
  window.addEventListener('pageshow',event=>{
    // A slow first load can finish after the visitor has left #hero.
    if(!event.persisted && location.hash==='#hero' && scrollY>2)return;
    if(location.hash)go(location.hash.slice(1));
    else if(intro && scrollY>2)finishIntro();
    schedule();
  });
  window.addEventListener('scroll',schedule,{passive:true});
  // A scrollbar drag bypasses wheel and touch. Finish the partial slide
  // after release, except when opening an explicit scan-frame link.
  window.addEventListener('scrollend',()=>{
    const y=scrollY/height,eps=1.5/height;
    if(swipe||ride||intro||navigating||y<=dialogueStops[0]||y>=dialogueStops.at(-1))return;
    if(dialogueStops.some(stop=>Math.abs(stop-y)<=eps))return;
    const mark=dialogueMark(location.hash.slice(1));
    if(mark && Math.abs(mark-y)<=eps)return;
    const back=y===lastNative?returning:y<lastNative;
    stepInput(back?-1:1,0,false);
  });
  let resizeTimer;
  function fitViewport(keepMotion){
    const w=viewport.clientWidth,h=viewport.clientHeight;
    if(w===layout.w && h===height && devicePixelRatio===lastRatio)return;
    lastRatio=devicePixelRatio;
    let pos=keepMotion?scrollY/height:lastNative||scrollY/height;
    const step=sceneMap.get('fits'),oldDock=at('dock'),oldHold=step.hold;
    const progress=between(pos,step.start+oldHold,oldDock);
    if(!keepMotion)snap=true;
    size();
    if(films[0]===gridFilm && !reduced.matches)fitGridFilm();
    if(oldDock!==at('dock')){
      if(pos>=oldDock)pos+=at('dock')-oldDock;
      else if(progress>0)pos=step.start+step.hold+progress*step.travel;
      else if(pos>step.start)pos=step.start+Math.min(pos-step.start,step.hold);
    }
    scrollTo(0,pos*height);lastNative=scrollY/height;if(ride)ride.y=scrollY;
    if(!keepMotion)headerOrigin=lastNative;
  }
  let lastRatio=devicePixelRatio;
  window.addEventListener('resize',()=>{
    clearTimeout(resizeTimer);
    // Browser bars resize the visual viewport many times during one swipe.
    // Keep the scroll unit and the render target stable until the bars settle.
    const w=viewport.clientWidth,h=viewport.clientHeight;
    const bars=layout.scrollFits && w===layout.w && (w/h<=1.12)===layout.mobile &&
      Math.abs(h-height)<height*.24 && devicePixelRatio===lastRatio;
    if(bars)resizeTimer=setTimeout(()=>fitViewport(true),140);
    else fitViewport(false);
  });
  window.addEventListener('sense-model',()=>{heroDirty=true;previousPosition=-1;schedule();});
  document.addEventListener('visibilitychange',()=>{
    lastTurn=null;
    if(document.hidden)cityVideos(false);
    else{previousPosition=-1;schedule();}
  });
  reduced.addEventListener('change',event=>{
    if(event.matches)cityVideos(false);
    swipe=null;turnScene='';lastTurn=null;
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
  if(layout.scrollFits){
    if(location.hash || reduced.matches)primeMobile();
    else setTimeout(primeMobile,950);
  }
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
  else {
    document.documentElement.style.overflow='hidden';
    signalTimeout=setTimeout(()=>{if(intro && !drawSignal)finishIntro();},4000);
    window.SenseSignal(cloud).then(draw=>{
      clearTimeout(signalTimeout);
      if(!intro)return;
      drawSignal=draw;
      if(introStart)introStart=Math.max(introStart,performance.now()-labelEntrance);
      schedule();
    }).catch(()=>{
      // Offline or failed transfer: never lock the page behind an empty intro.
      if(intro)finishIntro();
    });
  }
  schedule();
})();
