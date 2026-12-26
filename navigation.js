(() => {
  const header=document.querySelector('[data-name="SENSE / Site header"]');
  const nav=header.querySelector('nav'),stage=document.querySelector('.stage');
  const links=nav.querySelector('[data-name="Links / Center"]');
  const demo=nav.querySelector('[data-name="Action / Request a demo"]');
  const toggle=document.createElement('button');
  toggle.type='button';toggle.className='nav-toggle';
  toggle.setAttribute('aria-label','Open navigation');toggle.setAttribute('aria-expanded','false');
  const brand=nav.querySelector('[data-name="Brand / SENSE"]');
  // Two rounded edges move on the same transform clock as the wordmark.
  const backdrop=document.createElement('span');
  backdrop.className='nav-backdrop';
  backdrop.setAttribute('aria-hidden','true');
  const fill=document.createElement('span');
  backdrop.append(fill);
  nav.append(backdrop);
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
  let isOpen=false,inner=false,waiting=false;
  let opening=[];
  function cancelOpening(){
    for(const animation of opening)animation.cancel();
    opening=[];
  }
  // Start at the exact capsule geometry. Only the masks and the positions
  // move, so the wordmark and the labels retain their natural proportions.
  function expand(){
    const dx=(1816*window.SenseLayout.sx/window.SenseLayout.scale-155)/2;
    const move={duration:720,easing:'cubic-bezier(.32,0,.2,1)'};
    const fade={duration:280,delay:345,fill:'backwards'};
    opening=[
      backdrop.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0)'}],move),
      fill.animate([{transform:'translateX('+(-2*dx)+'px)'},{transform:'translateX(0)'}],move),
      backdrop.animate([{opacity:1},{opacity:0}],310),
      brand.animate([{transform:'translateX('+(dx+13)+'px)'},{transform:'translateX(0)'}],move),
      brand.animate([{color:'#fff'},{color:'#101010'}],{duration:135,easing:'steps(1,end)'}),
      demo.animate([{transform:'translateX('+(-dx)+'px)',clipPath:'inset(2px 4px 2px 127px round 24px)'},
        {transform:'translateX(0)',clipPath:'inset(0px 0px 0px 0px round 24px)'}],move),
      demo.firstElementChild.animate([{opacity:0},{opacity:1}],fade),
      links.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],fade)
    ];
  }
  function shape(capsule,animate=false){
    if(inner===capsule)return;
    inner=capsule;
    if(window.SenseLayout.compact)return;
    const focus=header.contains(document.activeElement);
    cancelOpening();
    update();
    if(animate && !reduced.matches)expand();
    if(focus && !capsule)brand.focus({preventScroll:true});
  }
  // Leave the full bar intact until it clears the viewport. A reversal
  // during its exit must bring back only the capsule on inner scenes.
  function present(hidden,atTop){
    waiting=false;
    if(hidden){
      if(!header.inert){close();header.inert=true;}
      return;
    }
    if(atTop){
      shape(false,true);
    }else if(header.inert && !inner){
      if(!window.SenseLayout.compact && header.getAnimations().some(a=>a.transitionProperty==='translate')){
        waiting=true;return;
      }
      shape(true);
    }
    if(header.inert)header.inert=false;
  }
  function exited(event){
    if(event.target!==header || event.propertyName!=='translate' || !header.inert)return;
    // A quick change of direction cancels the return while the bar is still
    // on screen. Only change its width once the whole header has cleared it.
    if(!reduced.matches && header.getBoundingClientRect().bottom>0)return;
    shape(true);
    if(waiting){waiting=false;header.inert=false;}
  }
  header.addEventListener('transitionend',exited);
  header.addEventListener('transitioncancel',exited);
  function update(){
    const {sx,scale}=window.SenseLayout;
    const compact=inner || window.SenseLayout.compact;
    if(!compact || header.inert)isOpen=false;
    const width=compact?155:1816*sx/scale;
    nav.style.backgroundColor=compact?'#101110':'transparent';
    nav.style.width=width+'px';
    nav.style.height=compact?'52px':'60px';
    brand.style.top=compact?'2px':'6px';
    brand.style.left=compact?'-4px':'-17px';
    brand.style.color=compact?'white':'#101010';
    brand.querySelector('p').style.color='inherit';
    for(const text of links.querySelectorAll('p'))text.style.color='#101010';
    links.style.left=(width-492)/2+'px';
    links.style.top='8px';
    links.style.visibility=demo.style.visibility=compact?'hidden':'visible';
    links.inert=demo.inert=compact;
    demo.style.top='6px';
    demo.style.right='0';
    demo.style.left='auto';
    toggle.hidden=!compact;panel.inert=!isOpen;
    panel.setAttribute('aria-hidden',String(!isOpen));
    toggle.setAttribute('aria-expanded',String(isOpen));
    toggle.setAttribute('aria-label',isOpen?'Close navigation':'Open navigation');
    header.classList.toggle('menu-open',isOpen);
  }
  function close(focus=false){
    if(!isOpen)return;
    isOpen=false;update();
    if(focus)toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click',()=>{isOpen=!isOpen;update();if(isOpen)panel.querySelector('a').focus({preventScroll:true});});
  nav.addEventListener('click',e=>{if(e.target.closest('a'))close();});
  document.addEventListener('pointerdown',e=>{if(!header.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close(true);});
  header.addEventListener('focusout',e=>{if(e.relatedTarget && !header.contains(e.relatedTarget))close();});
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
  reduced.addEventListener('change',cancelOpening);
  window.SenseNavigation={close,present,resize(){cancelOpening();update();},prepareLabels(root){
    root.querySelectorAll(action).forEach(prepare);
  },dock(){
    if(header.parentElement!==stage){stage.append(header);header.classList.add('floating-header');}
  }};
})();
