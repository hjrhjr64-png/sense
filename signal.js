// The phrase and the device share samples in the 1920 × 1080 storyboard.
window.SenseSignal = async function (canvas) {
  const response = await fetch('assets/signal.bin?v=1', {priority:'high'});
  if (!response.ok) throw Error('Signal data unavailable');
  const data = new DataView(await response.arrayBuffer());
  let offset = 0, seed = 69823;
  const u8 = () => data.getUint8(offset++);
  const u16 = () => { const n = data.getUint16(offset,true); offset += 2; return n; };
  const rand = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
  const count = u16(), glyphs = u16();
  const extraCount=(data.byteLength-4-9*count-14*glyphs)/6;
  if (!Number.isInteger(extraCount) || extraCount<0) throw Error('Incomplete signal data');
  const mix = (a,b,t) => a+(b-a)*t;
  const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
  // Skip the unused first point cloud in the original binary.
  offset+=9*count;
  // Each glyph sample also carries its final position on the metal or glass rim.
  const letters = Array.from({length:glyphs}, () => {
    const x=u16()/16, y=u16()/16, tx=u16()/16, ty=u16()/16;
    const alpha=u8()/255, endAlpha=u8()/255, d=u8()/16, start=u8()/255, noise=u8()/255, flags=u8();
    const phase=(flags&63)*Math.PI/32, curl=(y-540)/66, turn=(x-960)/755;
    const end=.815+.17*noise-((flags&64)?.123:0);
    const dx=82*Math.sin(turn*3.1+curl)+noise*24+Math.cos(phase)*48;
    const dy=curl*128+Math.sin(4*turn+curl*1.15)*74+Math.sin(phase)*52;
    return {x,y,tx,ty,alpha,endAlpha,d,start,end,dx,dy,orange:!!(flags&128)};
  });
  // Taller viewports also see the portion of the render below the desktop crop.
  const lower=Array.from({length:extraCount},()=>{
    const tx=u16()/16,ty=u16()/16,d=u8()/16,alpha=u8()/255;
    const source=letters[Math.floor(rand()*letters.length)];
    return {tx,ty,d,alpha,source};
  });
  // The scan moves out from the centre. Each return lights up in place
  // and stays put until the whole field has been sampled.
  // Match nearby columns to limit crossing paths, without imprinting the type
  // on the field. Keep the original sample order for the camera transition.
  const scanEnd=1750, gatherStart=2070, assembled=3890;
  const field=letters.map(p=>({p,order:p.x+350*(rand()-.5)})).sort((a,b)=>a.order-b.order);
  field.forEach(({p},i)=>{
    p.fieldX=(i+.5)/glyphs-.5;
    p.fieldY=rand()-.5;
    p.bend=rand()-.5;
    const distance=Math.hypot(p.fieldX,p.fieldY)*Math.SQRT2;
    p.fade=190+70*rand();
    p.appear=(scanEnd-260)*(distance*.72+rand()*.28);
    p.brightness=.32+.63*rand();
    p.depart=gatherStart+155*(p.fieldX+.5)+115*rand();
    p.land=assembled-255*(.5-p.fieldX)-135*rand();
  });
  const ctx=canvas.getContext('2d');
  // Cache a completed hold. A resize always redraws the same moment.
  let previous=-1, width=0, height=0;
  return (ms,layout,pose) => {
    const {w,h,sx,sy,scale}=layout;
    const time=ms<gatherStart?Math.min(ms,scanEnd):ms<4800?Math.min(ms,assembled):Math.min(ms,9960);
    if (time===previous && w===width && h===height) return;
    previous=time;width=w;height=h;
    const ratio=Math.min(2,1920/w,1440/h);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,canvas.width/2,canvas.height/2);
    ctx.clearRect(-w/2,-h/2,w+1,h+1);
    const type=Math.min(sx*(layout.mobile?1.11:1),sy);
    const k=pose[2]*scale*78/1953, centerX=pose[3]*sx-w/2,centerY=pose[4]*sy-h/2;
    let orange=false;
    ctx.fillStyle='#fff';
    const dot=(x,y,d,a,color)=>{
      if (a<.003 || Math.abs(x)>(w+d)*.5+1 || Math.abs(y)>(h+d)*.5+1) return;
      if (orange!==color) {orange=color;ctx.fillStyle=color?'#ff6319':'#fff';}
      ctx.globalAlpha=a;
      ctx.fillRect(x-d*.5,y-d*.5,d,d);
    };
    if(time<assembled){
      const diameter=Math.max(1.05,2.6*type);
      const drift=Math.min(w,h)*.07;
      for(const p of letters){
        if(time<=p.appear)continue;
        const q=ease((time-p.depart)/(p.land-p.depart));
        const arc=4*drift*p.bend*q*(1-q);
        const x=mix(p.fieldX*w,(p.x-960)*type,q)+arc;
        const y=mix(p.fieldY*h,(p.y-540)*type,q);
        const size=mix(diameter*(.65+.55*p.brightness),2.96*type,q);
        const alpha=mix(p.brightness*ease((time-p.appear)/p.fade),p.alpha,q);
        // Keep the edge-to-edge field quieter behind the four corner labels.
        const corner=ease((Math.abs(x)/w-(layout.mobile?.02:.28))/.13);
        const edge=ease((Math.abs(y)/h-(y<0?.39:.30))/.09);
        dot(x,y,size,alpha*(1-.82*corner*edge),p.orange);
      }
      ctx.globalAlpha=1;
      return;
    }
    // Hold the assembled phrase, then follow the original path to the clip.
    const keys=[0,240,720,1200,1800,2280,2760];
    const values=[0,.26,.41,.55,.69,.84,1];
    const phase=Math.max(0,time-4800)*2760/5160;
    const i=Math.max(1,keys.findIndex(key=>phase<=key));
    const t=mix(values[i-1],values[i],(phase-keys[i-1])/(keys[i]-keys[i-1]));
    for(const p of letters) {
      const q=ease((t-p.start)/(p.end-p.start)), f=Math.sin(q*Math.PI);
      const x=mix((p.x-960)*type,centerX+(p.tx-960.5)*k,q)+f*p.dx*type;
      const y=mix((p.y-540)*type,centerY+(p.ty-917.5)*k,q)+f*p.dy*type;
      dot(x,y,mix(2.96*type,p.d*k,q),mix(p.alpha,p.endAlpha,q)*(1-.24*f),p.orange);
    }
    if (t>0 && centerY+162.5*k<h/2-1) {
      for (const p of lower) {
        const a=p.source, q=ease((t-a.start)/(a.end-a.start)), f=Math.sin(q*Math.PI);
        const x=mix((a.x-960)*type,centerX+(p.tx-960.5)*k,q)+f*a.dx*type;
        const y=mix((a.y-540)*type,centerY+(p.ty-917.5)*k,q)+f*a.dy*type;
        dot(x,y,mix(2.96*type,p.d*k,q),p.alpha*q,false);
      }
    }
    ctx.globalAlpha=1;
  };
};
