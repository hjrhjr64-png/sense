// All product poses share an orthographic 1920 × 1080 camera. The two
// portrait grids supply new centres and physical pixel sizes, not a crop.
(() => {
  const stage=document.querySelector('.stage');
  const layout=window.SenseLayout={resize,pads:{}};
  const cards=[...stage.querySelectorAll('[data-select-kit]')];
  const original=new Map();
  const variable=(name,value)=>stage.style.setProperty('--'+name,value+'px');
  // Coordinates are shared with the 1920 × 1080 door photograph. Keep a
  // margin inside its visible crop even when the display is wider than 2:1.
  function doorFrame(visibleHeight){
    const inset=540-visibleHeight*.475;
    variable('door-frame-top',Math.max(78,inset));
    variable('door-frame-bottom',Math.max(84,inset));
  }
  function set(node,name,value){
    if(!original.has(node))original.set(node,new Map());
    const saved=original.get(node);
    if(!saved.has(name))saved.set(name,node.getAttribute(name));
    node.setAttribute(name,value);
  }
  function leaders(scene,points,w,h){
    const labels=stage.querySelectorAll('#'+scene+' .leader');
    labels.forEach((item,i)=>{
      const [x,y,ex,ey]=points[i],svg=item.querySelector('svg');
      set(svg,'viewBox','0 0 '+w+' '+h);
      set(svg.querySelector('circle'),'cx',x);
      set(svg.querySelector('circle'),'cy',y);
      set(svg.querySelector('path'),'d','M'+x+' '+y+' L'+ex+' '+ey);
      item.style.setProperty('--label-y',ey+(ey>y?16:-16)+'px');
    });
  }
  // Keep the whole bicycle outside the card, including both wheels.
  // The lens viewport is shared by the fallback render and the 3D projection.
  function optics(w,h,scale){
    const stacked=w/h<=1.46, narrow=w/h<=.62;
    const gap=Math.min(w*.037,h*.037037);
    const photoH=stacked?Math.min(h*(narrow?.51:.59),w*.87):h;
    // Both wheels fit between 9.8% and 61.9% of each source photograph.
    const photoW=Math.max(w,photoH*16/9);
    const room=w-gap-.526*photoW-.068*h;
    const cardW=stacked?w-2*gap:Math.min(w*.33,room,Math.max(600*scale,Math.min(340,h*.68)));
    const cardX=w-cardW-gap,cardY=stacked?photoH-Math.min(gap,photoH*.025):gap;
    const pad=stacked?Math.min(32,cardW*.055):cardW*40/600;
    // Keep the 18/16 px hierarchy on laptops too. Only scale down for short or narrow cards.
    const textScale=stacked?Math.min(1,h/940,w/440):Math.min(1,h/720,cardW/310);
    const body=Math.max(stacked?14:13,Math.round(18*textScale));
    const mono=w<1200 || stacked ? 14 : 16;
    const title=stacked?Math.min(36,body*1.72):Math.max(20,38*Math.min(cardW/600,scale));
    for(const [name,value] of Object.entries({
      'screen-w':w,'screen-h':h,'card-gap':gap,'card-x':cardX,'card-y':cardY,
      'card-pad':pad,'photo-h':photoH,'lens-body':body,'lens-title':title,'lens-mono':mono
    }))variable(name,value);
    // Keep the centre of the frame on the bicycle as object-fit crops horizontally.
    const extra=photoW-w;
    const crop=extra?Math.min(1,Math.max(0,(photoW*.3585-(stacked?w:cardX)*.5)/extra)):0;
    // The IR point cloud must sample the same pixels as object-fit:cover.
    const photoHeight=photoW*9/16;
    layout.optics={x:-extra*crop,y:(photoH-photoHeight)*(stacked?1:.87),
      width:photoW,height:photoHeight,cardX,cardY,gap,photoH};
    stage.style.setProperty('--bike-x',100*crop+'%');
    stage.style.setProperty('--detail-wide',Math.max(scale,Math.min(w*.205/284,.6)));
    layout.lens=null;
  }
  function resize(w,h){
    const mobile=w/h<=1.12, phone=w<600;
    const mode=mobile?(phone?'phone':'tablet'):'';
    layout.compact=mobile || w<1200;
    const changed=(stage.dataset.layout||'')!==mode;
    if(mobile)stage.dataset.layout=mode;
    else stage.removeAttribute('data-layout');
    if(changed){
      const order=mobile?[1,0,2]:[0,1,2];
      order.forEach((index,i)=>{
        const card=cards[index],title=card.querySelector(':scope > p');
        (title.querySelector('.copy-line')||title).textContent='0'+(i+1)+(index===1?' / BASE KIT':' / ADD-ON');
        card.parentElement.append(card);
      });
    }
    const sx=w/1920,sy=h/1080,scale=Math.min(sx,sy);
    Object.assign(layout,{mobile,phone,w,h,sx,sy,scale});
    optics(w,h,scale);
    if(!mobile){
      // Remove the extra magnification before cropping the scanner.
      const cover=Math.max(sx,sy);
      layout.doorZoom=Math.max(1,Math.min(1.09,h*.95/(924*cover)));
      stage.style.setProperty('--door-zoom',layout.doorZoom);
      doorFrame(h/(cover*layout.doorZoom));
      for(const [node,values] of original)for(const [name,value] of values){
        if(value==null)node.removeAttribute(name);else node.setAttribute(name,value);
      }
      return;
    }
    const pick=(small,large)=>phone?small:large;
    const u=Math.min(w/pick(390,768),h/pick(844,1024));
    const gap=Math.max(14,pick(20,36)*u);
    const unit=Math.max(pick(.81,.8),u);
    variable('u',unit);variable('g',gap);
    variable('vh',h/100);variable('vw',w/100);
    const heroH=Math.min(h*pick(.38,.456),w*pick(.823,.607));
    const heroY=h*pick(.404,.438);
    const dockSize=Math.min(h*pick(.531,.651),w*pick(1.149,.868));
    const dockY=h*pick(.562,.554);
    const soundSize=Math.min(w*pick(1.072,.988),h*pick(.495,.741));
    const soundY=h*pick(.448,.458);
    const bandSize=Math.min(w*pick(.9,.607),h*pick(.416,.455));
    const bandY=h*pick(.194,.209);
    const demoH=h*pick(.2891,.3457);
    // Keep both jambs and the number plate in the same 1220-unit crop.
    // The scan, contour particles and photo all use this origin.
    const doorSlot=h*pick(.43507,.5168);
    const doorH=Math.min(doorSlot,w*1080/1220),doorScale=Math.max(doorH/1080,w/1920);
    const doorTop=h*pick(.08294,.07617)+(doorSlot-doorH)/2;
    doorFrame(doorH/doorScale);
    const doorX=Math.min(0,Math.max(w-1920*doorScale,w/2-(603+1652)/2*doorScale));
    const doorY=doorTop+(doorH-1080*doorScale)/2;
    const slot=(x,y,size)=>[x/sx,y/sy,size/scale];
    const pose=(y,size)=>slot(w/2,y,size);
    const kitY=i=>h*(pick(.15403,.17969)+[1,0,2][i]*pick(.26896,.2627)+pick(.083,.13184));
    const kitX=phone?w-gap-(w-2*gap)*.2:gap+(w-2*gap)*.1954;
    Object.assign(layout,{u,unit,gap,doorX,doorY,doorScale,doorH,doorTop,demoH,
      hero:pose(heroY,heroH/52),dock:pose(dockY,dockSize/1030),
      sound:pose(soundY,soundSize/1180),band:pose(bandY,bandSize/790),
      kits:[0,1,2].map(i=>slot(kitX,kitY(i),Math.min(pick(167,300)*u,i===1?pick(132,237)*u:Infinity)/(i===1?435:560)))
    });
    for(const [key,value] of Object.entries({heroH,heroY,dockSize,dockY,soundSize,soundY,bandSize,bandY,demoH,doorX,doorY,doorH,doorTop}))variable(key,value);
    stage.style.setProperty('--door-s',doorScale);
    // Keep the address under the sign, inset from the edge on narrow crops.
    const tagRight=Math.min(w-gap,doorX+1568*doorScale+pick(69.5,81));
    variable('tag-right',(tagRight-doorX)/doorScale);
    const xEnd=Math.min(1572,(tagRight-doorX-12)/doorScale);
    set(stage.querySelector('.tag.address path'),'d','M1572 576V596L'+xEnd+' 615');
    stage.style.setProperty('--hero-scale',heroH/605);
    stage.style.setProperty('--ring-scale',soundSize/1180);
    stage.style.setProperty('--door-label',1/doorScale);
    stage.style.setProperty('--rhythm',Math.min(1,(w-2*gap)/386));
    const ox=w/2,px=(x,y)=>[ox+(x-960)*dockSize/1030,dockY+(y-540)*dockSize/1030];
    const right=w-2*gap;
    leaders('dock',[[...px(1112,454),right,dockY-dockSize*.367],[...px(864,540),gap*2,dockY+dockSize*.355]],w,h);
    leaders('alignment',[[...px(1087,555),right,dockY-dockSize*pick(.495,.245)],[...px(1026,794),right,dockY+dockSize*.472]],w,h);
    leaders('charging',[[...px(1042,375),right,dockY-dockSize*.369],[...px(1104,807),right,dockY+dockSize*.472]],w,h);
    // Portrait crops and callouts are in the same photograph coordinate system.
    // Pad centre and width are fractions of each uncropped photograph.
    for(const [id,p,t,[mx,my,mw]] of [
      ['spatial-audio',[1146,645,-420,-2,642],[1484,835,-413,-15,819],[.525,.495,.0395]],
      ['voice-control',[1194,672,-448,-29,642],[1553,874,-451,-46,791],[.5265,.491,.0375]],
      ['bone-conduction',[1125,633,-409,-19,601],[1463,823,-401,-24,791],[.5245,.494,.04]],
      ['open-ear',[1213,683,-474,-40,642],[1577,888,-411,-52,791],[.5255,.49,.0365]]
    ]){
      const [pw,ph,left,top,cut]=pick(p,t),rh=pick(844,1024),rw=pick(390,768);
      const n=document.getElementById(id);
      const f=Math.max(w/pw,h/rh),x=w/2+(left+pw/2-rw/2)*Math.min(f,w/rw)-pw*f/2;
      for(const [key,v] of Object.entries({pw:pw*f,ph:ph*f,px:x,py:top*f,cut:h*cut/rh}))n.style.setProperty('--'+key,v+'px');
      layout.pads[id]={x:x+pw*f*mx,y:(top+ph*my)*f,width:pw*f*mw};
    }
  }
})();
