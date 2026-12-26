/* Camera blocking in the 1920 × 1080 reference space.
   Each pose is [azimuth, elevation, pixels/mm, screen x, screen y, target x/y/z, jaw, optical frame]. */
(() => {
  'use strict';
  const studio=window.SenseStudio,L=window.SenseLayout;
  const mix=(a,b,t)=>a+(b-a)*t;
  const clamp=t=>Math.max(0,Math.min(1,t));
  const progress=(t,start,end)=>clamp((t-start)/(end-start));
  const ease=t=>t*t*(3-2*t);
  const clip=[['clip']];
  const hero=[0,0,11.6,967,570,0,0,0,0,0];
  const front=[0,0,12.2,960,540,0,0,0,0,0];
  const poses={
    'main-button':[90,0,1170/14.8,1230,540,18,0,7,0,0],
    'voice-button':[90,0,76,1228,542,18,0,-6,0,0],
    'spring-clip':[100,0,1180/68,1230,540,0,6,0,18,0],
    'usb-c':[360,-38,1340/46,1257,660,0,0,-22,0,0]
  };
  const tracks={
    city:[front,[26,8,14,960,557,0,2,0,0,0],[53,8,21,987,560,2,1,2,0,0],[74,4,35,1110,545,10,1,4,0,0],poses['main-button']],
    'main-button':[poses['main-button'],[90,0,77,1229,541,18,0,.5,0,0],poses['voice-button']],
    'voice-button':[poses['voice-button'],[90,0,46,1227,545,12,1,-3,0,0],[90,0,23,1228,549,3,4,0,0,0],[91,0,18,1230,540,0,6,0,0,0],[94,0,17.35,1230,540,0,6,0,6,0],poses['spring-clip']],
    'spring-clip':[poses['spring-clip'],[133,9,16.3,1190,535,0,4,0,8,0],[178,2,16,1190,535,0,4,0,0,0],[226,-18,16,1210,560,0,3,-4,0,0],[268,-36,20,1210,580,0,3,-11,0,0],[321,-39,26,1245,620,0,1,-18,0,0],poses['usb-c']]
  };
  // Respond immediately to input, keeping a soft landing at the next close-up.
  function detailTurn(t){
    const u=progress(t,0,.94);
    return u+.72*u*u*(1-u);
  }
  function spline(stops,t){
    const u=clamp(t)*(stops.length-1),i=Math.min(stops.length-2,Math.floor(u)),f=u-i;
    return stops[i].map((v,k)=>{
      const next=stops[i+1][k],pre=stops[Math.max(i-1,0)][k],post=stops[Math.min(i+2,stops.length-1)][k];
      return v+(next-pre)*.5*f+(2*pre-5*v+4*next-post)*.5*f*f+(3*v-3*next+post-pre)*.5*f*f*f;
    });
  }
  // Uniformly spaced storyboard samples, with monotone tangents at each key.
  // A repeated endpoint is a hold and cannot overshoot the authored value.
  function sample(t,keys){
    const u=clamp(t)*(keys.length-1),i=Math.min(keys.length-2,Math.floor(u)),f=u-i;
    const a=keys[i],b=keys[i+1],d=b-a;
    const tangent=s=>s*d>0?2*s*d/(s+d):0;
    const m=tangent(a-(keys[i-1]??a)),n=tangent((keys[i+2]??b)-b);
    return mix(a,b,ease(f))+f*(1-f)*((1-f)*m-f*n);
  }
  let dragScene='',dragAngle=0,dragPitch=0;
  function body(p,extra={}){
    const [az,el,unit,cx,cy,x,y,z,jaw,frame]=p;
    studio.draw({parts:clip,cx,cy,unit,az:az+(extra.yaw||0),el:el+(extra.pitch||0),
                 focus:[x,y,z],jaw:Math.max(0,jaw),frame,...extra});
  }
  function lensBox(){
    if(!L.lens){
      const art=document.querySelector('.optics.is-visible .lens-art');
      const {x,y,width,height}=art.getBoundingClientRect();
      L.lens={x:x+width/2,y:y+height/2,k:Math.min(width/350,height/510)};
    }
    return L.lens;
  }
  // Anchor the chassis once. Only the optical assembly changes with the frame.
  function lensPose(frame){
    const {x,y,k}=lensBox();
    return [378,-48,7.182*k/L.scale,(x+4*k)/L.sx,(y+k)/L.sy,0,-10,4,0,frame];
  }
  function portPose(){
    if(!L.mobile)return poses['usb-c'];
    // Both adjacent moves share the same close-up of the charging edge.
    const unit=Math.min(Math.max(L.w*1.13/36,L.h*.017),L.h*.76/36.8);
    return [360,-38,unit*(L.phone?1.27:1.21)/L.scale,960,L.phone?542:630,0,0,-22,0,0];
  }
  const lensOpen=[.82,.96];
  function optics(a,t,manual){
    if(a==='usb-c'){
      const from=portPose();
      if(!t){body(from,{yaw:dragAngle,pitch:dragPitch});return;}
      const to=lensPose(60);
      const u=progress(t,0,.70);
      const pull=sample(u,[0,.18,.38,.55,.72,.865,.96,1]);
      const land=sample(u,[0,0,.035,.15,.38,.65,.90,1]);
      const turn=sample(u,[0,0,.11,.28,.5,.72,.89,1]);
      const pose=from.map((v,i)=>mix(v,to[i],pull));
      pose[0]=mix(from[0],to[0],turn);pose[1]=mix(from[1],to[1],turn);
      pose[3]=mix(from[3],to[3],land);
      pose[4]=mix(from[4],to[4],sample(u,[0,.04,.12,.21,.37,.62,.86,1]));
      // The glass starts moving at model frame 36. Its baked track already
      // accelerates and settles, so play frames 36–60 at a steady rate.
      const uncover=ease(progress(t,.67,lensOpen[0]));
      pose[9]=5*turn+31*uncover+24*progress(t,...lensOpen);
      body(pose,{roll:2*turn,yaw:dragAngle*manual,pitch:dragPitch*manual});
      return;
    }
    const frame=a==='infrared'?108:(a==='camera'?60:84)+24*ease(t);
    body(lensPose(frame),{roll:2,yaw:dragAngle*manual,pitch:dragPitch*manual});
  }
  // 02 / 05–11. The first six poses use the same perspective lens and
  // framing as the Blender renders. Finish at the shared orthographic pose.
  const opening={
    az:[-38,-35,-29,-21,-12,-5,0], el:[-6,-5.5,-4.6,-3.3,-1.9,-.8,0],
    zoom:[1953,1872,1698,1478,1258,1110,front[2]*78],
    x:[960.5,945,948,950,949,949,960], y:[917.5,874,794,696,604,555,540],
    inverse:[105,110,118,136,175,235].map(lens=>36/(lens*78)).concat(0)
  };
  function openingPose(t){
    const u=progress(t,.12,.365), q=ease(u);
    const unit=L.mobile?mix(L.hero[2],Math.min(L.w*.70/36,L.h*.59/52)/L.scale,q):sample(u,opening.zoom)/78;
    const x=L.mobile?mix(L.hero[0],960,q):sample(u,opening.x);
    const y=L.mobile?mix(L.hero[1],540,q):540+(sample(u,opening.y)-540)*L.scale/L.sy;
    return [sample(u,opening.az),sample(u,opening.el),unit,x,y,0,1.8*(1-q),0,0,0];
  }
  const cover=document.querySelector('.hero-cover');
  const poster=cover.querySelector('img');
  const preview=cover.querySelector('canvas');
  let strip;
  // Direct entry and no WebGL. Each cell is the same 3D camera pass as body().
  function primeTurn(){
    if(strip || studio.has('shell') || studio.has('clip'))return;
    strip=new Image();
    strip.onload=()=>window.dispatchEvent(new Event('sense-model'));
    strip.src='assets/clip-turn.webp?v=sense-metal2';
  }
  function previewTurn(t){
    const pose=openingPose(t);
    place(poster,pose,78*pose[2]);
    if(t>.02 && !strip)primeTurn();
    if(!strip?.naturalWidth || t<=.12){preview.style.opacity='';return;}
    const context=preview.getContext('2d');
    const index=35*progress(t,.12,.365),i=Math.floor(index);
    const {width:w,height:h}=preview;
    const frame=k=>context.drawImage(strip,k%6*w,Math.floor(k/6)*h,w,h,0,0,w,h);
    context.globalAlpha=1;
    frame(i);
    if(index>i){
      context.globalAlpha=index-i;
      frame(i+1);
    }
    // A 352 × 512 center crop of each 672 × 672 render.
    place(preview,pose,78*pose[2]*w/672);
    preview.style.opacity=String(ease(progress(t,.12,.145)));
  }
  const backup=document.querySelector('.front-backup');
  function place(object,pose,size){
    const k=L.mobile?L.scale:1;
    const {style}=object;
    style.width=size*k+'px';style.height='auto';
    style.left=pose[3]/19.2+'%';style.top=pose[4]/10.8+'%';
  }
  function frameHero(){
    const pose=openingPose(0);
    for(const img of document.querySelectorAll('.signal-product'))place(img,pose,78*pose[2]);
    const end=openingPose(1);
    place(backup,end,end[2]*1088/11.6);
    return pose;
  }
  function dock(t,phase,scissor){
    let h=145;
    let a=-1,el=89,unit=1030/88,focus=[0,4,3];
    if(phase==='approach'){
      const q=ease(progress(t,0,.49));
      a=mix(-1,-20,q);el=mix(89,24,q);unit=mix(1030/88,1030/117,q);
      // The cradle reaches its final inclination before the clip enters.
      h=mix(191,57,ease(progress(t,.49,1)));
      focus=[0,4,mix(3,36,q)];
    }else if(phase==='seat'){
      a=-20;el=24;unit=1030/117;h=mix(57,29.405,ease(t));focus=[0,4,36];
    }
    const parts=[['dock']];
    if(phase==='seat'||(phase==='approach'&&t>.49))parts.push(['clip',[0,4,h]]);
    const [cx,cy,k]=L.mobile?L.dock:[960,540,1];
    const y=phase==='seat'?cy:mix(540,cy,ease(progress(t,0,.49)));
    studio.draw({parts,cx,cy:y,unit:unit*k,az:a,el,focus,scissor});
  }
  function bandYaw(time){return time+(dragScene==='fits'?dragAngle:0);}
  function bands(time,spread=0){
    const angle=bandYaw(time);
    for(const [i,name] of ['fore','rear'].entries()){
      const fore=!i;
      const [center,cy,k]=L.band;
      const cx=L.mobile?center:480+960*i;
      studio.draw({parts:[[name]],cx:cx+(fore?-spread:spread),
        cy:cy+(L.mobile?540*i:0),unit:790*k/(fore?201:208),
        az:angle,el:20+(dragScene==='fits'?dragPitch:0),focus:fore?[0,-37,11]:[0,33,0]});
    }
  }
  function kitShift(t,i){
    const q=i===1?ease(progress(t,.18,.62)):ease(progress(t,.42,.87));
    return L.mobile?[0,(i===1?0:1080)*(1-q),q]:[(i-1)*690*(1-q),0,q];
  }
  // Blender applies the foreband pitch before its half-turn about Z.
  // Three XYZ does that half-turn first, so the local pitch changes sign.
  let hovered=-1,zoomStamp=0;
  const zooms=[0,0,0];
  function wakeZoom(){
    zoomStamp=performance.now();
    window.dispatchEvent(new Event('sense-model'));
  }
  document.querySelectorAll('[data-select-kit]').forEach((card,i)=>{
    card.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovered=i;wakeZoom();}});
    card.addEventListener('pointerleave',()=>{if(hovered===i){hovered=-1;wakeZoom();}});
  });
  function kits(t,angle,centerTransit=false){
    const now=performance.now(),step=Math.min(1,(now-zoomStamp)/290);
    zoomStamp=now;
    let moving=false;
    for(const [i,config] of [
      [[['dockA'],['fore',[0,-26.968,13.948],[-.31555,0,Math.PI]],['clip',[0,4,29.405]]],348,560/270,34,[0,5,15]],
      [[['dock'],['clip',[0,4,29.405]]],960,435/98,24,[0,4,24]],
      [[['dockB'],['rear',[0,-14,24.145]],['clip',[0,4,29.405]]],1572,560/270,34,[0,12,15]]
    ].entries()){
      const [parts,dx,du,el,focus]=config;
      const [cx,cy,k]=L.mobile?L.kits[i]:[dx,520,1],unit=du*k;
      const [x,y,q]=kitShift(t,i);
      const active=hovered===i&&!centerTransit;
      zooms[i]=matchMedia('(prefers-reduced-motion: reduce)').matches?0:clamp(zooms[i]+(active?step:-step));
      if(zooms[i]!==Number(active))moving=true;
      const magnify=1+.088*ease(zooms[i]);
      if(i===1&&centerTransit){
        const [ox,oy,m]=L.mobile?L.dock:[960,540,1];
        studio.draw({parts,cx:mix(ox,cx,q),cy:mix(oy,cy,q),unit:mix(1030*m/117,unit,q),az:angle-20,el,focus:[0,4,mix(36,24,q)]});
      }else if(q>0){
        studio.draw({parts,cx:cx+x,cy:cy+y,unit:unit*magnify,az:angle-20,el,focus});
      }
    }
    return moving;
  }
  // Shared by the HTML panel, its distance rings and the WebGL layer.
  function soundPan(t){
    const remaining=1-ease(t);
    const lift=remaining*(20+88*remaining)*(L.mobile?L.scale/L.sy:1);
    return {x:1920*remaining,lift,radius:134*remaining};
  }
  // 13.4. Look out through the black window, hold the complete front
  // view, then use one value for yaw, camera shift and the form's edge.
  const pullback={
    size:[11,9.45,8.15,6.85,5.63,4.55,3.69,2.95,2.22,1.62,1.36],
    lensY:[540,540,540,540,536,529,515,498],
    scale:[1,.963,.826,.687,.547,.426,.329,.248,.19],
    alpha:[1,.98,.90,.76,.58,.35,.15,.035,0],
    backdrop:[1,.58,.12,0],
    // Optical centre offsets at each 30° pose, measured at 1.5×.
    dx:[11.5,-18,-13.5,31.5,-14.5,-18.5,-7,17.5,12.5,-25.5,11,18.5,1],
    dy:[1.5,2,2,1.5,.5,-1.5,-3.5,-5.5,-5.5,-4.5,-1,3,7]
  };
  const centres=pullback.lensY.map((y,i)=>y+134.5*pullback.size[i]).concat(692,538.58,538.64);
  function demoPose(t){
    const j=10*progress(t,0,.43),p=ease(progress(t,.485,1));
    const s=pullback;
    const lensY=sample(j/7,s.lensY);
    const fit=Math.max(L.sx,L.sy)/L.scale;
    const large=L.mobile?Math.min(L.w*.595/36,L.h*.524/52)/L.scale:11.9*1.36;
    const k=mix(fit,large/(11.9*1.36),ease(progress(j,1,10)));
    const z=sample(j/10,s.size)-.36*p;
    const unit=11.9*k*z;
    const off=z*(1-ease(progress(p,.90,1)))/1.5;
    const dx=sample(p,s.dx)*off*ease(progress(j,7,8));
    const dy=p? -sample(p,s.dy)*off : sample(j/10,centres)-540;
    return {p,unit,cx:960-480*p-dx*k*L.scale/L.sx,cy:540+dy*k*L.scale/L.sy,
      alpha:sample(j/8,s.alpha),backdrop:sample(j/3,s.backdrop),
      slide:L.mobile?ease(progress(p,0,.92)):p,
      scale:sample(j/8,s.scale),y:(lensY-540)*k*L.scale/L.sy};
  }
  const accessories=['fore','rear'].map(name=>({name,y:-1,from:-1,to:-1,delay:0}));
  let selection=0,kitStart=0,lift=0,fromLift=0;
  function selectKit(index){
    if(index===selection)return;
    selection=index;kitStart=performance.now();fromLift=lift;
    const leaving=accessories.find((band,i)=>i+1!==index && band.y>-.999);
    accessories.forEach((band,i)=>{
      band.from=band.y;
      band.to=i+1===index?0:-1;
      // Reverse from the last rendered position, including rapid tab changes.
      band.delay=band.to===0 && leaving ? 165*(1+leaving.y) : 0;
    });
    window.dispatchEvent(new Event('sense-model'));
  }
  // Hold just the grabbed object under the pointer. The other keeps turning.
  const handles={clip:{yaw:0,pitch:0},band:{yaw:0,pitch:0}};
  let phase=0;
  function demo(t,angle){
    phase=angle;
    if(pointer?.handle)pointer.handle.yaw=pointer.yaw+pointer.dx-pointer.sign*phase;
    const {p:travel,unit,cx,cy,slide}=demoPose(t);
    const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time=performance.now()-kitStart;
    const u=still?1:ease(progress(time,0,650));
    for(const band of accessories){
      const duration=band.to===0?550:420;
      const t=still?1:ease(progress(time,band.delay,band.delay+duration));
      band.y=t===1?band.to:mix(band.from,band.to,t);
    }
    lift=u===1?Number(selection>0):mix(fromLift,Number(selection>0),u);
    const joined=lift*travel;
    const moving=!still && (lift!==Number(selection>0)||accessories.some(b=>b.y!==b.to));
    // On the way back blend the current pose into the front view of 13.4.
    const offset=phase+handles.clip.yaw;
    const orbit=travel*(360+(travel===1?offset:offset-360*Math.round(offset/360)));
    const tilt=travel*(12+handles.clip.pitch);
    if(L.mobile){
      const k=Math.min(L.demoH/244,L.w/390)/L.scale;
      // The form edge and the clip advance on a single vertical track.
      const rise=slide;
      const top=mix(cy,L.demoH*.5/L.sy,rise);
      // Clear space for the widest view of the rotating rear band as it enters.
      const split=ease(progress(lift,0,.72));
      const ox=960+(cx-960+480*travel)*(1-travel)-555*split*travel;
      const scissor=[0,0,1920,mix(1080,L.demoH/L.sy,rise)];
      for(const [i,band] of accessories.entries()){
        if(!travel||band.y<=-.999)continue;
        studio.draw({parts:[[band.name]],cx:1280,cy:top+band.y*L.demoH*1.06/L.sy,unit:1.04*k*travel,
          az:(i?180:0)-phase+handles.band.yaw,el:30+handles.band.pitch,focus:i?[0,33,0]:[0,-37,11],scissor});
      }
      const size=mix(unit,(3.49-.98*split)*k,rise);
      body([orbit,tilt,size,ox,top,0,2,0,0,0],{roll:-9*travel,scissor});
      return moving;
    }
    for(const [i,band] of accessories.entries()){
      if(!travel||band.y<=-.999)continue;
      const y=790+(1-travel)*700;
      studio.draw({parts:[[band.name]],cx:cx+band.y*1020,cy:y,unit:4.15,az:(i?180:0)-phase+handles.band.yaw,
        el:27+handles.band.pitch,roll:0,focus:i?[0,33,0]:[0,-37,11],scissor:[0,0,960,1080]});
    }
    body([orbit,tilt,unit-3.85*joined,cx,cy-202*joined,0,2,0,0,0],{roll:-9*travel});
    return moving;
  }
  function paint(a,b,t,angle=0,veil=1){
    let moving=false;
    const dragTarget=a==='open-ear'&&t?'fits':a;
    if(dragScene!==dragTarget){dragScene=dragTarget;dragAngle=dragPitch=0;}
    const sc=studio.canvas.style;
    const enteringBands=a==='open-ear' && t>0;
    const movingBands=L.scrollFits && (a==='fits' || enteringBands);
    stage.classList.toggle('is-bands',movingBands);
    // Keep the 3D pair on the incoming cards even if the worker is a frame behind.
    sc.translate=movingBands||enteringBands?fits.style.translate:'';
    // The mask passes between photographs only. Do not clear a full
    // WebGL framebuffer every frame while the studio is off screen.
    if(a==='spatial-audio'||a==='voice-control'||a==='bone-conduction'||
       a==='entrance'||(a==='infrared'&&t>=.58)||(a.startsWith('dialogue-')&&!(a==='dialogue-8'&&t))||
       (a==='hero'&&t>=.635)||(!t&&(a==='city'||a==='open-ear'||a==='faq'))||a==='footer'){
      studio.cancelFrame?.();
      if(sc.visibility!=='hidden'){
        sc.visibility='hidden';
        studio.canvas.dataset.drawCalls=studio.canvas.dataset.triangles='0';
      }
      return;
    }
    if(a==='hero'){
      const live=studio.has('clip') || studio.has('shell');
      if(!live)previewTurn(t);
      else if(strip){
        preview.style.opacity='';
        const start=openingPose(0);
        place(poster,start,78*start[2]);
        strip=null;
      }
    }
    if(!studio.begin(movingBands))return;
    if((a==='demo'||a==='faq')&&!studio.has('dock')){studio.end();return;}
    if(a==='hero'){
      sc.zIndex='0';
      const u=progress(t,.12,.365),manual=1-ease(u),pose=openingPose(t);
      const inverse=sample(u,opening.inverse);
      body(pose,{yaw:dragAngle*manual,pitch:dragPitch*manual,distance:inverse>1/24000?1/inverse:0});
    }else if(a==='usb-c'||a==='camera'||a==='depth'||a==='infrared'){
      optics(a,t,1-ease(progress(t,0,.5)));
    }else if(tracks[a]){
      const q=a==='city'?ease(progress(t,.45,.89)):detailTurn(t);
      const manual=1-ease(progress(t,0,.50));
      const pose=spline(tracks[a],q);
      if(L.mobile){
        const {phone,h,w,scale,sy}=L;
        const close=[960,phone?392:412,h*(phone?.725:.765)/scale/14.8];
        const open=[925,phone?391:401,h*(phone?.76:.81)/scale/62];
        const port=portPose(),usb=[port[3],port[4],port[2]];
        const middle=[960,540,Math.min(w*.70/36,h*.59/52)/scale];
        let start=close,end=close,u=q;
        if(a==='city')start=middle;
        if(a==='voice-button'){end=open;u=1-(1-progress(t,0,.79))**3;}
        // Rotate the open clip before moving into the port. Leave the lower
        // strip clear for both captions while the wider rear surface passes.
        if(a==='spring-clip'){start=open;end=usb;u=ease(progress(t,.36,.94));}
        pose[3]=mix(start[0],end[0],u);pose[4]=mix(start[1],end[1],u);pose[2]=mix(start[2],end[2],u);
        if(a==='spring-clip')pose[4]-=115*Math.sin(Math.PI*progress(t,.22,.94))**2;
        if(a==='city'||a==='main-button'||a==='voice-button'||a==='spring-clip'){
          // Keep the rear jaw out of the side-button macro crops.
          const side=a==='city'?ease(progress(t,.7,.89)):a==='main-button'?1:
            a==='voice-button'?1-ease(progress(t,0,.18)):0;
          const frame=side*(1-ease(Math.min(1,Math.abs(dragAngle*manual)/15)));
          if(frame)sc.clipPath='inset(0 '+(Math.max(0,50-5.06*pose[2]*scale/w*100)*frame)+'% 0 0)';
          const shade=a==='main-button'?1:a==='voice-button'?1-ease(progress(t,.44,.73)):a==='city'?veil:0;
          if(shade>0){
            const edge=114-40*shade;
            sc.maskImage='linear-gradient(black '+(edge-14)+'%,transparent '+edge+'%)';
          }
        }
      }
      if(a==='city'){
        // A single locked front pose until the entire forecast has gone.
        const first=openingPose(1)[2];
        const last=L.mobile?L.h*(L.phone?.725:.765)/L.scale/14.8:poses['main-button'][2];
        pose[2]=first*Math.pow(last/first,q);
      }
      body(pose,{yaw:dragAngle*manual,pitch:dragPitch*manual});
    }else if(a==='dialogue-8'&&t){
      const {x,lift}=soundPan(t);
      const [cx,cy,k]=L.mobile?L.sound:[960,655.5,1];
      studio.draw({parts:[['fore']],cx:cx+x,cy:cy+lift,unit:6.414*k,az:180,el:39.5,focus:[0,-37,11],
        scissor:[x,0,1920-x,1080]});
    }else if(a==='sound-map'){
      const [cx,cy,k]=L.mobile?L.sound:[960,655.5,1];
      // Preserve the full profile before reducing it to the contact pad.
      const turn=ease(progress(t,.075,.39)),align=ease(progress(t,.39,.60));
      const pad=L.mobile?L.pads['spatial-audio']:null;
      const x=pad?pad.x/L.sx:960,y=pad?pad.y/L.sy:540;
      // In profile the far end of the band extends 84 mm to the right.
      const profile=pad?Math.min(7.74*k,(L.w-pad.x-L.gap)/(84*L.scale)):7.74;
      const size=mix(6.414*k,profile,turn);
      studio.draw({parts:[['fore']],cx:mix(cx,x,turn),cy:mix(cy,y,ease(progress(t,0,.39))),unit:mix(size,pad?pad.width/20.89/L.scale:3.8,align),
        az:180+90*turn,el:39.5*(1-turn),focus:[0,mix(-37,2,turn),mix(11,3.5,turn)]});
      sc.zIndex='2';sc.opacity=String(sample(progress(t,.62,.955),[1,1,.72,.23,0,0,0]));
    }else if(movingBands||enteringBands){
      bands(angle);
    }else if(a==='fits'){
      const width=1920*ease(progress(t,0,.80));
      if(t)dock(0,'top',[960-width/2,0,width,1080]);
      bands(angle,width/2);
    }else if(a==='dock'){dock(progress(t,0,.93),'approach');}
    else if(a==='alignment'){dock(progress(t,0,.85),'seat');}
    else if(a==='charging'){
      moving=kits(t,angle,t<.87);
      sc.zIndex=t>.18?'3':'0';
    }else if(a==='kits'){moving=kits(1,angle);if(t)sc.clipPath='inset(0 0 '+(ease(t)*100)+'% 0)';}
    else if(a==='faq'&&t)moving=demo(t,angle);
    else if(a==='demo')moving=demo(1,angle);
    studio.end();
    return moving;
  }
  let pointer=null;
  const inspect=document.querySelector('.inspect-clip');
  const stage=document.querySelector('.stage');
  const fits=document.getElementById('fits');
  stage.addEventListener('pointerdown',event=>{
    const id=stage.dataset.current;
    const heroDrag=id==='hero' && event.target===inspect;
    if(!heroDrag && (!['voice-button','spring-clip','usb-c','fits','demo'].includes(id)||event.target.closest('a,button,input,nav')||(!L.mobile&&event.clientY<90)))return;
    if(id==='demo'){
      if((L.mobile?event.clientY>=L.demoH:event.clientX>innerWidth*.5) || event.button!==0 || !event.isPrimary)return;
      const band=selection>0 && (L.mobile?event.clientX>innerWidth*.45:event.clientY>innerHeight*.525);
      const handle=band?handles.band:handles.clip,sign=band?-1:1;
      pointer={id,x:event.clientX,y:event.clientY,handle,sign,dx:0,
        yaw:handle.yaw+sign*phase,e:handle.pitch,pointerId:event.pointerId};
      stage.setPointerCapture(event.pointerId);event.preventDefault();
      return;
    }
    if(!L.mobile&&!heroDrag&&!['fits','demo'].includes(id)&&event.clientX<innerWidth*.32)return;
    pointer={x:event.clientX,y:event.clientY,a:dragAngle,e:dragPitch,id};
  });
  window.addEventListener('pointermove',event=>{
    if(!pointer||stage.dataset.current!==pointer.id)return;
    const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;
    if(event.pointerType==='touch' && !pointer.rotating){
      if(Math.max(Math.abs(dx),Math.abs(dy))<5)return;
      if(Math.abs(dy)>=Math.abs(dx)){pointer=null;return;}
      pointer.rotating=true;
    }
    if(pointer.handle){
      if(event.pointerId!==pointer.pointerId)return;
      pointer.dx=(event.clientX-pointer.x)*.42;
      pointer.handle.yaw=pointer.yaw+pointer.dx-pointer.sign*phase;
      pointer.handle.pitch=Math.max(-28,Math.min(28,pointer.e+(event.clientY-pointer.y)*.15));
      window.dispatchEvent(new Event('sense-model'));
      return;
    }
    if(event.pointerType!=='touch')dragPitch=Math.max(-28,Math.min(28,pointer.e+dy*.15));
    dragScene=pointer.id;
    dragAngle=pointer.a+dx*.42;
    window.dispatchEvent(new Event('sense-model'));
  });
  inspect.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
    e.preventDefault();dragScene='hero';
    if(e.key==='ArrowLeft')dragAngle-=12;
    if(e.key==='ArrowRight')dragAngle+=12;
    if(e.key==='ArrowUp')dragPitch=Math.min(28,dragPitch+8);
    if(e.key==='ArrowDown')dragPitch=Math.max(-28,dragPitch-8);
    if(e.key==='Enter'||e.key===' '){dragAngle=0;dragPitch=0;}
    window.dispatchEvent(new Event('sense-model'));
  });
  function release(e){
    if(pointer?.pointerId!=null && e.pointerId!=null && e.pointerId!==pointer.pointerId)return;
    pointer=null;
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  window.addEventListener('blur',release);
  stage.addEventListener('lostpointercapture',release);
  window.SenseShots={selectKit,paint,frameHero,kitShift,sample,demoPose,primeTurn,soundPan,lensOpen,bandYaw};
})();
