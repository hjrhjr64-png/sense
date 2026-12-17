(() => {
  const header=document.querySelector('[data-name="SENSE / Site header"]');
  const nav=header.querySelector('nav'),stage=document.querySelector('.stage');
  const links=nav.querySelector('[data-name="Links / Center"]');
  const demo=nav.querySelector('[data-name="Action / Request a demo"]');
  const toggle=document.createElement('button');
  toggle.type='button';toggle.className='nav-toggle';
  toggle.setAttribute('aria-label','Open navigation');toggle.setAttribute('aria-expanded','false');
  const brand=nav.querySelector('[data-name="Brand / SENSE"]');
  toggle.innerHTML='<span aria-hidden="true"></span>';
  nav.append(toggle);toggle.hidden=true;
  const panel=document.createElement('div');
  panel.className='compact-links';panel.id='compact-links';panel.inert=true;
  const destinations=[...links.querySelectorAll('a'),demo];
  for(const item of destinations){
    const link=document.createElement('a');
    link.href=item.getAttribute('href');link.textContent=item.textContent.trim();
    panel.append(link);
  }
  header.append(panel);toggle.setAttribute('aria-controls',panel.id);
  panel.addEventListener('click',()=>close());
  let isOpen=false,lastFold=0;
  function update(fold){
    lastFold=fold;
    const sample=window.SenseShots.sample;
    const compact=fold>=.68;
    if(!compact||header.inert)isOpen=false;
    const {sx,scale}=window.SenseLayout;
    const width=sample(fold,[1816*sx/scale,1100,675,396,239,155]);
    const ink=sample(fold,[16,16,146,255,255,255]);
    nav.style.backgroundColor='rgba(16,17,16,'+Math.min(1,fold*2)+')';
    for(const text of nav.querySelectorAll('[data-name="Brand / SENSE"] p, [data-name="Links / Center"] p')){
      text.style.color='rgb('+ink+','+ink+','+ink+')';
    }
    const height=sample(fold,[60,58.88,56.8,54.24,52.8,52]);
    nav.style.width=width+'px';nav.style.height=height+'px';
    brand.style.top=(height-48)/2+'px';brand.style.left=(-17+13*fold)+'px';
    links.style.left=(width-492)/2+'px';links.style.top=(height-44)/2+'px';
    links.style.opacity=String(sample(fold,[1,.45,0,0,0,0]));
    links.inert=fold>.32;demo.inert=fold>.30;
    demo.style.visibility=compact?'hidden':'visible';
    demo.style.top=(height-44)/2-2*(1-fold)+'px';
    demo.style.height=(48-4*fold)+'px';
    demo.style.width=sample(fold,[175,175,114.737,67.579,44,44])+'px';
    demo.style.right=(4*fold)+'px';demo.style.left='auto';
    demo.firstElementChild.style.opacity=String(sample(fold,[1,.85,0,0,0,0]));
    toggle.hidden=!compact;panel.inert=!isOpen;
    panel.setAttribute('aria-hidden',String(!isOpen));
    toggle.setAttribute('aria-expanded',String(isOpen));
    toggle.setAttribute('aria-label',isOpen?'Close navigation':'Open navigation');
    header.classList.toggle('menu-open',isOpen);
  }
  function close(focus=false){
    if(!isOpen)return;
    isOpen=false;update(lastFold);
    if(focus)toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click',()=>{isOpen=!isOpen;update(lastFold);if(isOpen)panel.querySelector('a').focus({preventScroll:true});});
  nav.addEventListener('click',e=>{if(e.target.closest('a'))close();});
  document.addEventListener('pointerdown',e=>{if(!header.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close(true);});
  header.addEventListener('focusout',e=>{if(e.relatedTarget && !header.contains(e.relatedTarget))close();});
  let foldFrame=0,destination=0,progress=0;
  function fold(collapsed,instant){
    const goal=Number(collapsed||window.SenseLayout.compact);
    if(header.inert && isOpen)close();
    if(destination===goal && (!instant || progress===goal))return;
    destination=goal;cancelAnimationFrame(foldFrame);
    if(instant){progress=goal;update(goal);return;}
    let last=performance.now();
    function advance(now){
      const step=Math.max(0,now-last)/510;
      progress=goal?Math.min(1,progress+step):Math.max(0,progress-step);
      last=now;update(progress*progress*(3-2*progress));
      if(progress!==goal)foldFrame=requestAnimationFrame(advance);
    }
    foldFrame=requestAnimationFrame(advance);
  }
  // The same inline glyphs own the resting and moving states. Replacing
  // separate glyph runs with a kerned string at rest shifts ink in WebKit.
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function prepare(trigger){
    const lines=trigger.querySelectorAll('.copy-line');
    for(const label of lines.length?lines:[trigger]){
      const text=label.firstChild;
      if(text?.nodeType!==3||!text.data.trim())continue;
      const run=document.createElement('span');
      run.className='glyphs';
      for(const [i,char] of Array.from(text.data).entries()){
        const glyph=document.createElement('span');
        glyph.style.animationDelay=Math.min(19,300/text.length)*i+'ms';
        glyph.textContent=char;
        run.append(glyph);
      }
      text.replaceWith(run);
    }
  }
  function roll(trigger){
    if(reduced.matches||trigger.closest('[inert]'))return;
    prepare(trigger);
    for(const run of trigger.querySelectorAll('.glyphs:not(.letters)')){
      run.classList.add('letters');
      setTimeout(()=>run.classList.remove('letters'),740);
    }
  }
  const action='a[href]:not([data-select-kit]),button';
  document.addEventListener('pointerover',e=>{
    const trigger=e.target.closest(action);
    if(trigger&&e.pointerType==='mouse'&&!trigger.contains(e.relatedTarget))roll(trigger);
  });
  document.addEventListener('focusin',e=>{
    const trigger=e.target.closest(action);
    if(trigger?.matches(':focus-visible'))roll(trigger);
  });
  window.SenseNavigation={fold,close,resize:()=>update(lastFold),prepareLabels(root){
    root.querySelectorAll(action).forEach(prepare);
  },dock(){
    if(header.parentElement!==stage){stage.append(header);header.classList.add('floating-header');}
  }};
})();
