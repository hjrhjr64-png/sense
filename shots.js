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
    'usb-c':[360,-38,1340/46,1257,660,0,0,-22,0,0],
    camera:[348,-54,1148/79,538,559,0,-10,4,0,60],
    depth:[348,-54,1148/79,538,559,0,-10,4,0,84],
    infrared:[348,-54,1148/79,538,559,0,-10,4,0,108]
  };
  const tracks={
    city:[front,[26,8,14,960,557,0,2,0,0,0],[53,8,21,987,560,2,1,2,0,0],[74,4,35,1110,545,10,1,4,0,0],poses['main-button']],
    'main-button':[poses['main-button'],[90,0,77,1229,541,18,0,.5,0,0],poses['voice-button']],
    'voice-button':[poses['voice-button'],[90,0,46,1227,545,12,1,-3,0,0],[90,0,23,1228,549,3,4,0,0,0],[91,0,18,1230,540,0,6,0,0,0],[94,0,17.35,1230,540,0,6,0,6,0],poses['spring-clip']],
    'spring-clip':[poses['spring-clip'],[133,9,16.3,1190,535,0,4,0,8,0],[178,2,16,1190,535,0,4,0,0,0],[226,-18,16,1210,560,0,3,-4,0,0],[268,-36,20,1210,580,0,3,-11,0,0],[321,-39,26,1245,620,0,1,-18,0,0],poses['usb-c']],
    'usb-c':[poses['usb-c'],[360,-12,14.4,951,540,0,0,0,0,12],poses.camera],
    camera:[poses.camera,poses.depth],depth:[poses.depth,poses.infrared],
    infrared:[poses.infrared,[352,-34,14,750,530,0,-4,1,0,130],[360,0,11.6,967,570,0,0,0,0,168]]
  };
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
    const x=L.mobile?960:sample(u,opening.x);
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
    strip.src='assets/clip-turn.webp';
  }
  function previewTurn(t){
    const pose=openingPose(t);
    place(poster,pose,78*pose[2]);
    if(t>.02 && !strip)primeTurn();
    if(!strip?.naturalWidth || t<=.02){preview.style.opacity='';return;}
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
    preview.style.opacity=String(ease(progress(t,.02,.12)));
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
    studio.draw({parts,cx,cy,unit:unit*k,az:a,el,focus,scissor});
  }
  function bands(time,spread=0,x=0){
    const angle=time + (dragScene==='fits'?dragAngle:0);
    for(const [i,name] of ['fore','rear'].entries()){
      const fore=!i;
      const [cx,cy,k]=L.mobile?L.band:[480+960*i,541,1];
      studio.draw({parts:[[name]],cx:cx+x+(L.mobile?0:(fore?-1:1)*spread),
        cy:cy+(L.mobile?540*i+(fore?-1:1)*spread*.5625:0),unit:790*k/(fore?201:208),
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
  document.querySelectorAll('[data-select-kit]').forEach((card,i)=>{
    card.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')hovered=i;});
    card.addEventListener('pointerleave',()=>{if(hovered===i)hovered=-1;});
  });
  function kits(t,angle,centerTransit=false){
    const now=performance.now(),step=Math.min(1,(now-zoomStamp)/290);
    zoomStamp=now;
    for(const [i,config] of [
      [[['dockA'],['fore',[0,-26.968,13.948],[-.31555,0,Math.PI]],['clip',[0,4,29.405]]],356,560/270,34,[0,5,15]],
      [[['dock'],['clip',[0,4,29.405]]],960,435/98,24,[0,4,24]],
      [[['dockB'],['rear',[0,-14,24.145]],['clip',[0,4,29.405]]],1564,560/270,34,[0,12,15]]
    ].entries()){
      const [parts,dx,du,el,focus]=config;
      const [cx,cy,k]=L.mobile?L.kits[i]:[dx,544.5,1],unit=du*k;
      const [x,y,q]=kitShift(t,i);
      const active=hovered===i&&!centerTransit;
      zooms[i]=matchMedia('(prefers-reduced-motion: reduce)').matches?0:clamp(zooms[i]+(active?step:-step));
      const magnify=1+.088*ease(zooms[i]);
      if(i===1&&centerTransit){
        const [ox,oy,m]=L.mobile?L.dock:[960,540,1];
        studio.draw({parts,cx:mix(ox,cx,q),cy:mix(oy,cy,q),unit:mix(1030*m/117,unit,q),az:angle-20,el,focus:[0,4,mix(36,24,q)]});
      }else if(q>0){
        studio.draw({parts,cx:cx+x,cy:cy+y,unit:unit*magnify,az:angle-20,el,focus});
      }
    }
  }
  function sound(t,az=0,cx=960,cy=655.5,unit=6.414){
    if(L.mobile){cy=L.sound[1];unit*=L.sound[2];}
    studio.draw({parts:[['fore']],cx,cy,unit,az:180+az,el:39.5,focus:[0,-37,11]});
  }
  // Section 10, frames 05–24. The capsule and the camera share a clock.
  function demoSlide(t){
    return sample(progress(t,.615,1),[0,.15,.4,.68,.87,.97,1,1]);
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
  // Both objects use the same clock. A drag holds just the picked object
  // and absorbs the running phase into its offset until release.
  const handles={clip:{yaw:0,pitch:0},band:{yaw:0,pitch:0}};
  let phase=0;
  function demo(t,elapsed){
    const travel=demoSlide(t),x=mix(960,480,travel);
    const settle=ease(progress(t,.13,.42)),turn=ease(progress(t,.25,.95));
    const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time=performance.now()-kitStart;
    const u=still?1:ease(progress(time,0,650));
    for(const band of accessories){
      const duration=band.to===0?550:420;
      const t=still?1:ease(progress(time,band.delay,band.delay+duration));
      band.y=mix(band.from,band.to,t);
    }
    lift=mix(fromLift,Number(selection>0),u);
    const joined=lift*travel;
    const unit=mix(8,14.4,settle)-2.5*travel-3.85*joined;
    phase=elapsed*.021;
    if(pointer?.handle)pointer.handle.yaw=pointer.yaw+pointer.dx-pointer.sign*phase;
    const orbit=360*turn+travel*(phase+handles.clip.yaw);
    if(L.mobile){
      // A shared studio above the panel. Separate horizontal drag zones
      // keep the two counter-rotating products usable with a thumb.
      const k=Math.min(L.demoH/244,L.w/390)/L.scale;
      const cy=mix(540,L.demoH*.5/L.sy,travel);
      const ox=960-joined*382;
      const scissor=[0,0,1920,mix(1080,L.demoH/L.sy,travel)];
      for(const [i,band] of accessories.entries()){
        if(!travel||band.y<=-.999)continue;
        studio.draw({parts:[[band.name]],cx:1260,cy:cy+band.y*L.demoH*1.06/L.sy,unit:1.16*k*travel,
          az:(i?180:0)-phase+handles.band.yaw,el:30+handles.band.pitch,focus:i?[0,33,0]:[0,-37,11],scissor});
      }
      const large=Math.min(L.w*.88/36,L.h*.64/52)/L.scale;
      const size=mix(large,(3.49-.98*lift)*k,travel);
      body([orbit,12*settle+travel*handles.clip.pitch,size,ox,cy,0,2,0,0,0],{roll:-9*settle,scissor});
      return;
    }
    for(const [i,band] of accessories.entries()){
      if(!travel||band.y<=-.999)continue;
      const y=790+(1-travel)*700;
      studio.draw({parts:[[band.name]],cx:x+band.y*1020,cy:y,unit:4.15,az:(i?180:0)-phase+handles.band.yaw,
        el:27+handles.band.pitch,roll:0,focus:i?[0,33,0]:[0,-37,11],scissor:[0,0,960,1080]});
    }
    const tilt=12*settle+travel*handles.clip.pitch;
    body([orbit,tilt,unit,x,540-202*joined,0,2,0,0,0],{roll:-9*settle});
  }
  function paint(a,b,t,angle=0,elapsed=0,veil=1){
    if(dragScene!==a){dragScene=a;dragAngle=dragPitch=0;}
    const sc=studio.canvas.style;
    // The mask passes between photographs only. Do not clear a full
    // WebGL framebuffer every frame while the studio is off screen.
    if(a==='spatial-audio'||a==='voice-control'||a==='bone-conduction'||
       a==='entrance'||(a.startsWith('dialogue-')&&!(a==='dialogue-8'&&t))||
       (a==='hero'&&t>=.635)||(!t&&(a==='city'||a==='open-ear'||a==='faq'))||a==='footer'){
      if(sc.visibility!=='hidden'){
        sc.visibility='hidden';
        studio.canvas.dataset.drawCalls=studio.canvas.dataset.triangles='0';
      }
      return;
    }
    if(a==='hero'){
      const live=studio.has('clip') || studio.has('shell');
      const blend=live?Math.max(ease(progress(t,.02,.12)),clamp(Math.hypot(dragAngle,dragPitch)/5)):0;
      cover.style.opacity=String(1-blend);
      if(!live)previewTurn(t);
      else if(strip){
        preview.style.opacity='';
        const start=openingPose(0);
        place(poster,start,78*start[2]);
        strip=null;
      }
    }
    if(!studio.begin())return;
    if((a==='demo'||a==='faq')&&!studio.has('dock')){studio.end();return;}
    if(a==='hero'){
      sc.zIndex='0';
      const u=progress(t,.12,.365),manual=1-ease(u),pose=openingPose(t);
      const inverse=sample(u,opening.inverse);
      body(pose,{yaw:dragAngle*manual,pitch:dragPitch*manual,distance:inverse>1/24000?1/inverse:0});
    }else if(tracks[a]){
      let q=ease(t);
      if(a==='city'){
        q=ease(progress(t,.45,.89));
      }
      if(a==='infrared'){
        sc.opacity=String(1-ease(progress(t,.40,.50)));
      }
      const manual=1-ease(progress(t,0,.50));
      if(a==='main-button')q=ease(progress(t,.14,.81));
      if(a==='voice-button')q=ease(progress(t,.14,.83));
      if(a==='spring-clip')q=ease(progress(t,.14,.845));
      const pose=spline(tracks[a],q);
      if(a==='usb-c'){
        const pull=ease(progress(t,0,.30)),land=ease(progress(t,.52,.89));
        const [start,middle,end]=tracks[a];
        for(let i=1;i<9;i++)pose[i]=mix(mix(start[i],middle[i],pull),end[i],land);
        // Full azimuth orbit plus the -12° registration of the optical close-up.
        pose[0]=360+360*ease(progress(t,.10,.86))-12*land;
        // Front cover hidden at the back. Frame 36 starts the real lens track.
        pose[9]=36*ease(progress(t,.395,.57))+24*ease(progress(t,.76,.99));
      }
      if(a==='infrared'){
        const pull=ease(progress(t,0,.225)),turn=ease(progress(t,.045,.42));
        for(let i=1;i<9;i++)pose[i]=mix(poses.infrared[i],hero[i],pull);
        // Return the extended lens first. Close the front plate while
        // the back faces the viewer, then finish the turn on the front.
        pose[0]=348+372*turn;
        pose[1]+=9*Math.sin(Math.PI*turn);
        pose[9]=108+22*ease(progress(t,0,.096))+38*ease(progress(t,.201,.276));
      }
      if(L.mobile){
        const {phone,h,w,scale,sy}=L;
        const macro=h*(phone?.744:.76)/scale;
        const close=[960,405,macro/14.8],open=[925,422,macro/62];
        const port=[960,466,Math.min(Math.max(w*1.13/36,h*.017)/scale,macro/36.8)],optical=[960,L.camera[1],L.camera[2]*poses.camera[2]];
        const middle=[960,540,Math.min(w*.70/36,h*.59/52)/scale];
        const landing=[...L.hero];
        let start=close,end=close,u=q;
        if(a==='city')start=middle;
        if(a==='voice-button'){end=open;u=ease(progress(t,.14,.62));}
        if(a==='spring-clip'){start=open;end=port;}
        if(a==='usb-c'){
          start=port;end=optical;
          const pull=ease(progress(t,0,.30));u=ease(progress(t,.52,.89));
          start=start.map((v,i)=>mix(v,middle[i],pull));
        }
        if(a==='camera'||a==='depth')start=end=optical;
        // The outgoing mobile card must clear the centre before the model drops.
        if(a==='infrared'){start=optical;end=landing;u=ease(progress(t,.12,.25));}
        pose[3]=mix(start[0],end[0],u);pose[4]=mix(start[1],end[1],u);pose[2]=mix(start[2],end[2],u);
        if(a==='city'||a==='main-button'||a==='voice-button'||a==='spring-clip'||a==='usb-c'){
          // Keep the rear jaw out of the side-button macro crops.
          const side=a==='city'?ease(progress(t,.7,.89)):a==='main-button'?1:
            a==='voice-button'?1-ease(progress(t,.14,.31)):0;
          const frame=side*(1-ease(Math.min(1,Math.abs(dragAngle*manual)/15)));
          if(frame)sc.clipPath='inset(0 '+(Math.max(0,50-5.06*pose[2]*scale/w*100)*frame)+'% 0 0)';
          if(veil>0){
            const edge=114-40*veil;
            sc.maskImage='linear-gradient(black '+(edge-14)+'%,transparent '+edge+'%)';
          }
        }
      }
      if(a==='city'){
        // A single locked front pose until the entire forecast has gone.
        const first=openingPose(1)[2];
        const last=L.mobile?L.h*(L.phone?.744:.76)/L.scale/14.8:poses['main-button'][2];
        pose[2]=first*Math.pow(last/first,q);
      }
      body(pose,{yaw:dragAngle*manual,pitch:dragPitch*manual});
    }else if(a==='dialogue-8'&&t){
      sound(t,0,960+1920*(1-ease(t)),655.5);
    }else if(a==='sound-map'){
      const [cx,cy,k]=L.mobile?L.sound:[960,655.5,1];
      const turn=ease(progress(t,0,.49)),align=ease(progress(t,.18,.57));
      const x=L.mobile?L.pad.x/L.sx:960,y=L.mobile?L.pad.y/L.sy:540;
      studio.draw({parts:[['fore']],cx:mix(cx,x,turn),cy:mix(cy,y,turn),unit:mix(6.414*k,L.mobile?L.pad.width/20.89/L.scale:3.8,align),
        az:180+90*turn,el:39.5*(1-turn),focus:[0,mix(-37,2,turn),mix(11,3.5,turn)]});
      sc.zIndex='2';sc.opacity=String(1-ease(progress(t,.65,.76)));
    }else if(a==='open-ear'&&t){bands(angle,0,1920*(1-ease(t)));}
    else if(a==='fits'){
      if(t){const width=1920*ease(progress(t,0,.80));dock(0,'top',L.mobile?[0,540-width*.28125,1920,width*.5625]:[960-width/2,0,width,1080]);}
      bands(angle,960*ease(progress(t,0,.80)));

    }else if(a==='dock'){dock(progress(t,0,.93),'approach');}
    else if(a==='alignment'){dock(progress(t,0,.85),'seat');}
    else if(a==='charging'){
      kits(t,angle,true);
    }else if(a==='kits'){kits(1,angle);if(t)sc.clipPath='inset(0 0 '+(ease(t)*100)+'% 0)';}
    else if(a==='faq'&&t){demo(t,elapsed);sc.clipPath=window.SenseShapes.demo(t);}
    else if(a==='demo'){demo(1,elapsed);}
    studio.end();
  }
  let pointer=null;
  const inspect=document.querySelector('.inspect-clip');
  const stage=document.querySelector('.stage');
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
    if(pointer.handle){
      if(event.pointerId!==pointer.pointerId)return;
      pointer.dx=(event.clientX-pointer.x)*.42;
      pointer.handle.yaw=pointer.yaw+pointer.dx-pointer.sign*phase;
      pointer.handle.pitch=Math.max(-28,Math.min(28,pointer.e+(event.clientY-pointer.y)*.15));
      window.dispatchEvent(new Event('sense-model'));
      return;
    }
    dragScene=pointer.id;
    dragAngle=pointer.a+(event.clientX-pointer.x)*.42;
    dragPitch=Math.max(-28,Math.min(28,pointer.e+(event.clientY-pointer.y)*.15));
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
  window.SenseShots={selectKit,paint,frameHero,kitShift,sample,demoSlide,primeTurn};
})();
