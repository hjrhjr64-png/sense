// All product poses share an orthographic 1920 × 1080 camera. The two
// portrait grids supply new centres and physical pixel sizes, not a crop.
(() => {
  const stage=document.querySelector('.stage');
  const layout=window.SenseLayout={resize,placeBands,pads:{}};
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
  function leaders(scene,points,w,h,gap){
    const labels=stage.querySelectorAll('#'+scene+' .leader');
    labels.forEach((item,i)=>{
      const [x,y,ey,bend]=points[i],svg=item.querySelector('svg');
      // Geist Mono at 14 px advances by 0.6 em. Aim at the middle of 01 or 02.
      const ch=14*.6,letters=item.querySelector('span').textContent.trim().length;
      const ex=scene==='dock' && i===1 ? gap+ch : w-gap-(letters-1)*ch;
      set(svg,'viewBox','0 0 '+w+' '+h);
      set(svg.querySelector('circle'),'cx',x);
      set(svg.querySelector('circle'),'cy',y);
      const via=bend?' L'+bend.join(' '):'';
      set(svg.querySelector('path'),'d','M'+x+' '+y+via+' L'+ex+' '+ey);
      item.style.setProperty('--label-y',ey+(ey>y?16:-16)+'px');
    });
  }
  // Keep the whole bicycle outside the card, including both wheels.
  // The lens viewport is shared by the fallback render and the 3D projection.
  function optics(w,h,scale){
    const stacked=w/h<=1.46, narrow=w/h<=.62;
    const gap=Math.min(w*.037,h*.037037);
    // A wrapped depth title needs space above the mode label on short phones.
    // All three spectra and the particle pass use this same image rectangle.
    const minCard=layout.mobile && layout.phone && !narrow ? (w<390?258:222) : 0;
    const photoH=stacked?Math.min(h*(narrow?.51:.59),w*.87,
      Math.max(w*9/16,h-gap-minCard)):h;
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
  // Reserve the actual text height before fitting the rotating arcs on short screens.
  // Read only on layout changes, never during a scroll or rotation frame.
  const fits=document.getElementById('fits');
  function placeBands(){
    const {w,h,mobile,phone,scale,sy}=layout;
    const cardH=mobile?h/2:h;
    let y=mobile?h*(phone?296/844:340/1024):595*sy;
    const nominal=mobile?Math.min(w*(phone?.9:.607),h*(phone?.416:.455)):790*scale;
    let size=nominal;
    if(layout.compact){
      fits.style.display='block';
      let bottom=0;
      for(const block of fits.querySelectorAll('.band-copy')){
        bottom=Math.max(bottom,block.getBoundingClientRect().bottom-block.parentElement.getBoundingClientRect().top);
      }
      fits.style.removeProperty('display');
      const room=Math.max(0,cardH-bottom-24);
      size=Math.min(nominal,room/.54);
      y=Math.max(bottom+12+.27*size,Math.min(y,cardH-12-.27*size));
    }
    const ratio=size/(790*scale);
    layout.band=[960,y/sy,ratio];
    variable('bandSize',size);
    variable('bandY',mobile?y:y/sy);
    fits.style.setProperty('--bandZoom',ratio);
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
    // Pose 249 in the two Hero frames. The scan, metal and live camera
    // use the same square, including the part cropped below the viewport.
    const heroSize=Math.min(w*pick(670/390,1216/768),h*pick(.84,1216/1024));
    const heroX=w/2-heroSize*pick(5/670,10/1216);
    // Leave room for a third line of body text on short phones.
    const heroY=h*pick(673/844,834/1024)+Math.max(0,540-h)*.24;
    const doorSpread=Math.min(h*pick(.38,.456),w*pick(.823,.607))/(52*scale);
    const dockSize=Math.min(h*pick(.531,.651),w*pick(1.149,.868));
    const dockY=h*pick(.562,.554);
    const soundSize=Math.min(w*pick(1.072,.988),h*pick(.495,.741));
    const soundY=h*pick(.448,.458);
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
    // The cards, fallback images and rotating products share the same slots.
    const kitStart=Math.max(h*pick(.15403,.17969),h*pick(.0723,.0898)+pick(50,72));
    const kitGap=pick(12,16)*unit,kitH=(h-kitStart-gap-2*kitGap)/3;
    const kitStep=kitH+kitGap,kitX=(w-2*gap)*pick(.78,.213),kitY=kitH*pick(.296,.5);
    const kitSize=Math.min((w-2*gap)*pick(.418,.387),kitH*pick(.702,1.04));
    for(const [key,value] of Object.entries({kitStart,kitH,kitStep,kitX,kitY,kitSize}))variable(key,value);
    Object.assign(layout,{u,unit,gap,doorX,doorY,doorScale,doorH,doorTop,demoH,
      hero:slot(heroX,heroY,heroSize/78),doorSpread,dock:pose(dockY,dockSize/1030),
      sound:pose(soundY,soundSize/1180),
      kits:[0,1,2].map(i=>slot(gap+kitX,kitStart+[1,0,2][i]*kitStep+kitY,
        kitSize*(i===1?.79/435:1/560)))
    });
    for(const [key,value] of Object.entries({heroSize,heroY,dockSize,dockY,soundSize,soundY,demoH,doorX,doorY,doorH,doorTop}))variable(key,value);
    stage.style.setProperty('--door-s',doorScale);
    // Keep the address under the sign, inset from the edge on narrow crops.
    const tagRight=Math.min(w-gap,doorX+1568*doorScale+pick(69.5,81));
    variable('tag-right',(tagRight-doorX)/doorScale);
    const xEnd=Math.min(1572,(tagRight-doorX-12)/doorScale);
    set(stage.querySelector('.tag.address path'),'d','M1572 576V596L'+xEnd+' 615');
    stage.style.setProperty('--ring-scale',soundSize/1180);
    stage.style.setProperty('--door-label',1/doorScale);
    stage.style.setProperty('--rhythm',Math.min(1,(w-2*gap)/386));
    // The top view stays in the centre. The following tilted view
    // reserves room above the cradle for the descending clip.
    const ox=w/2,px=(x,y,cy=dockY)=>[ox+(x-960)*dockSize/1030,cy+(y-540)*dockSize/1030];
    // Clear the title block even on nearly square tablets.
    const guideTop=Math.max(h/2-dockSize*.367,h*pick(.0806,.109)+128);
    leaders('dock',[[...px(1112,454,h/2),guideTop],[...px(864,540,h/2),h/2+dockSize*.355]],w,h,gap);
    // On phones, route the top callout around the camera glass.
    const alignTop=dockY-dockSize*pick(.495,.245);
    const bend=phone?[ox+dockSize*.27,alignTop+dockSize*.075]:null;
    leaders('alignment',[[...px(1087,555),alignTop,bend],[...px(1026,794),dockY+dockSize*.472]],w,h,gap);
    leaders('charging',[[...px(1042,375),dockY-dockSize*.369],[...px(1104,807),dockY+dockSize*.472]],w,h,gap);
    // Keep the contact pad centred in the photo, independent of the copy below.
    // Pad coordinates and width are measured on the 2880 × 1621 source images.
    const portraitScale=h/pick(844,1024),cut=pick(642,791)*portraitScale;
    for(const [id,photoHeight,copyStart,mx,my,mw] of [
      ['spatial-audio',pick(652,835),pick(642,819),1512,804,114],
      ['voice-control',pick(672,874),pick(642,791),1516,797.5,108],
      ['bone-conduction',pick(652,823),pick(601,791),1511,803,115],
      ['open-ear',pick(683,888),pick(642,791),1514.5,796,105]
    ]){
      const n=document.getElementById(id);
      const f=Math.max(photoHeight*portraitScale/1621,w/(2*(2880-mx)));
      const x=w/2,y=cut/2;
      const crop={pw:2880*f,ph:1621*f,px:x-mx*f,py:y-my*f,cut,'copy-cut':copyStart*portraitScale};
      for(const [key,v] of Object.entries(crop))n.style.setProperty('--'+key,v+'px');
      layout.pads[id]={x,y,width:mw*f};
    }
  }
})();
