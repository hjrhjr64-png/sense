// The first signal, frames 01–23. The station and the phrase share targets.
// All coordinates are in the 1920 × 1080 storyboard, including the crop of pose 249.
window.SenseSignal = async function (canvas) {
  const response = await fetch('assets/signal.bin?v=1', {priority:'high'});
  if (!response.ok) throw Error('Station data unavailable');
  const data = new DataView(await response.arrayBuffer());
  let offset = 0, seed = 69823;
  const u8 = () => data.getUint8(offset++);
  const u16 = () => { const n = data.getUint16(offset,true); offset += 2; return n; };
  const rand = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
  const count = u16(), glyphs = u16();
  const extraCount=(data.byteLength-4-9*count-14*glyphs)/6;
  if (!Number.isInteger(extraCount) || extraCount<0) throw Error('Incomplete station data');
  const mix = (a,b,t) => a+(b-a)*t;
  const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
  const times = [120,240,720,1440,2160,2880];
  // Each station return stores its destination index and reveal cohort.
  const station = Array.from({length:count}, () => {
    const x=u16()/16, y=u16()/16, d=u8()/16, alpha=u8()/255, to=u16(), birth=u8();
    const i=Math.floor(birth/50), duration=Math.min(340,times[i+1]-times[i]);
    return {x,y,d,alpha,to,duration,at:mix(times[i],times[i+1]-duration,birth%50/49)};
  });
  // Each glyph sample also carries its final position on the metal or glass rim.
  const letters = Array.from({length:glyphs}, () => {
    const x=u16()/16, y=u16()/16, tx=u16()/16, ty=u16()/16;
    const alpha=u8()/255, endAlpha=u8()/255, d=u8()/16, start=u8()/255, noise=u8()/255, flags=u8();
    const phase=(flags&63)*Math.PI/32, curl=(y-540)/66, turn=(x-960)/755;
    const end=.815+.17*noise-((flags&64)?.123:0);
    const dx=82*Math.sin(turn*3.1+curl)+noise*24+Math.cos(phase)*48;
    const dy=curl*128+Math.sin(4*turn+curl*1.15)*74+Math.sin(phase)*52;
    return {x,y,tx,ty,alpha,endAlpha,d,start,end,dx,dy,orange:!!(flags&128),hits:0};
  });
  for (const p of station) {
    const to=letters[p.to], dx=(p.x-960)/960, dy=(p.y-540)/540, r=rand(), h=rand(), j=rand()-.5;
    p.to=to;
    p.extra=to.hits++>0;
    p.start=to.orange?.07:.105*Math.abs(dx)+.145*h;
    p.end=to.orange?.95:.712+.188*to.x/1920+r*.1;
    p.dx=to.orange?13*j:22*j+43*Math.sin(dy*2.7+dx*3.1);
    p.dy=to.orange?-(146+45*h):38*Math.sin(dx*5+dy*2.5)+15*j;
  }
  // Taller viewports also see the portion of the render below the desktop crop.
  const lower=Array.from({length:extraCount},()=>{
    const tx=u16()/16,ty=u16()/16,d=u8()/16,alpha=u8()/255;
    const source=letters[Math.floor(rand()*letters.length)];
    return {tx,ty,d,alpha,source};
  });
  const ctx=canvas.getContext('2d');
  // Cache a completed hold. A resize always redraws the same moment.
  let previous=-1, width=0, height=0;
  return (ms,layout,pose) => {
    const {w,h,sx,sy,scale}=layout;
    const time=ms>=9960?9960:ms>=5280 && ms<7200?5280:ms;
    if (time===previous && w===width && h===height) return;
    previous=time;width=w;height=h;
    const ratio=Math.min(2,1920/w,1440/h);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,canvas.width/2,canvas.height/2);
    ctx.clearRect(-w/2,-h/2,w+1,h+1);
    // Fit the full height of the station. Crop its sides without stretching the clock.
    const arch=layout.mobile?sy:Math.min(sy,sx*1.62), type=Math.min(sx*(layout.mobile?1.11:1),sy);
    const k=pose[2]*scale*78/1953, centerX=pose[3]*sx-w/2,centerY=pose[4]*sy-h/2;
    let orange=false;
    ctx.fillStyle='#fff';
    const dot=(x,y,d,a,color)=>{
      if (a<.003 || Math.abs(x)>(w+d)*.5+1 || Math.abs(y)>(h+d)*.5+1) return;
      if (orange!==color) {orange=color;ctx.fillStyle=color?'#ff6319':'#fff';}
      ctx.globalAlpha=a;
      ctx.fillRect(x-d*.5,y-d*.5,d,d);
    };
    if (time<5280) {
      const t=Math.max(0,(time-2880)/2400);
      for(const p of station) {
        if(time<=p.at)continue;
        const to=p.to;
        const edge=arch<sy ? ease(Math.min(p.y,1080-p.y)/135) : 1;
        // Before the morph these points have no displacement. Skip the
        // trigonometry and the cropped wings of the station on narrow screens.
        if (t<=p.start) {
          dot((p.x-960)*arch,(p.y-540)*arch,p.d*arch,p.alpha*edge*ease((time-p.at)/p.duration),to.orange);
          continue;
        }
        const q=ease((t-p.start)/(p.end-p.start)), f=Math.sin(Math.PI*q);
        // Merge duplicate returns before the reading pause to avoid a brightness step.
        const alpha=mix(p.alpha*edge,to.alpha,q)*ease((time-p.at)/p.duration)*(p.extra?1-ease((q-.84)/.16):1);
        const x=mix((p.x-960)*arch,(to.x-960)*type,q)+p.dx*arch*f;
        const y=mix((p.y-540)*arch,(to.y-540)*type,q)+p.dy*arch*f;
        const d=mix(p.d*arch,2.96*type,q)*(1-(to.orange?.35:.23)*f);
        dot(x,y,d,alpha*(1-(to.orange?.22:.18)*f),to.orange);
      }
    } else {
      // Interpolate the six marked times of the letter-to-clip motion.
      const keys=[7200,7440,7920,8400,9000,9480,9960];
      const values=[0,.26,.41,.55,.69,.84,1];
      const i=Math.max(1,keys.findIndex(key=>time<=key));
      const t=mix(values[i-1],values[i],(time-keys[i-1])/(keys[i]-keys[i-1]));
      for(const p of letters) {
        const q=ease((t-p.start)/(p.end-p.start)), f=Math.sin(q*Math.PI);
        const x=mix((p.x-960)*type,centerX+(p.tx-960.5)*k,q)+f*p.dx*type;
        const y=mix((p.y-540)*type,centerY+(p.ty-917.5)*k,q)+f*p.dy*type;
        dot(x,y,mix(2.96*type,p.d*k,q),mix(p.alpha,p.endAlpha,q)*(1-.24*f),p.orange);
      }
      if (time>7200 && centerY+162.5*k<h/2-1) {
        for (const p of lower) {
          const a=p.source, q=ease((t-a.start)/(a.end-a.start)), f=Math.sin(q*Math.PI);
          const x=mix((a.x-960)*type,centerX+(p.tx-960.5)*k,q)+f*a.dx*type;
          const y=mix((a.y-540)*type,centerY+(p.ty-917.5)*k,q)+f*a.dy*type;
          dot(x,y,mix(2.96*type,p.d*k,q),p.alpha*q,false);
        }
      }
    }
    ctx.globalAlpha=1;
  };
};
