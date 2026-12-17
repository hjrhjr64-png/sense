(() => {
  'use strict';
  const byLayer = id => document.querySelector('[data-layer="' + id + '"]');
  const navigation = byLayer('634:12709');
  navigation.append(byLayer('634:12712'));
  const dialog = document.getElementById('information');
  function message(title, text) {
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('p').textContent = text;
    dialog.showModal();
  }
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  const answers = [
    'Yes. Wear the clip on a pocket or lapel to ask questions and hear scene descriptions. Add a headset for the sound map.',
    byLayer('791:28495').textContent,
    'The forehead band rests above your eyebrows. The rear band curves behind your head. Both leave your ears open.',
    'Lower the clip into its magnetic dock, or connect a USB-C cable to the clip.',
    'Keep using your white cane or guide dog. SENSE adds spoken descriptions and sound cues to your existing mobility tools.'
  ];
  const questions = [...document.querySelectorAll('[data-question]')];
  const answerStyle = byLayer('791:28495').style.cssText;
  const rows = questions.map((button, index) => {
    const [number, label, sign, existing] = button.children;
    const answer = existing || document.createElement('p');
    if (!existing) {
      answer.style.cssText = answerStyle;
      answer.textContent = answers[index];
    }
    answer.id = 'answer-' + (index + 1);
    label.id = 'question-' + (index + 1);
    button.setAttribute('aria-labelledby', label.id);
    button.setAttribute('aria-controls', answer.id);
    const row=document.createElement('div');
    row.className='faq-row';
    row.style.cssText=button.style.cssText;
    button.replaceWith(row);
    const panel=document.createElement('div'),inner=document.createElement('div');
    panel.className='faq-answer';
    panel.inert=button.getAttribute('aria-expanded')!=='true';
    panel.append(inner);
    inner.append(answer);
    row.append(button,panel);
    sign.className='faq-sign';
    sign.textContent='';
    sign.setAttribute('aria-hidden','true');
    panel.addEventListener('transitionend',event=>{
      if(event.propertyName==='grid-template-rows'&&!panel.inert)keepInView(row);
    });
    button.style.cssText='position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;color:inherit;font-weight:inherit';
    answer.setAttribute('role','region');
    answer.setAttribute('aria-labelledby',label.id);
    return {row,button,number,sign,panel};
  });
  // The FAQ owns a small scroll area on short screens. Never scroll the
  // document to reveal an answer, which would move the entire presentation.
  function keepInView(row) {
    const list=row.parentElement;
    if(list.scrollHeight<=list.clientHeight)return;
    const min=row.offsetTop+row.offsetHeight-list.clientHeight;
    const top=Math.min(row.offsetTop,Math.max(min,list.scrollTop));
    list.scrollTo({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function expand(selected) {
    let y = 102;
    rows.forEach(({row, button, number, sign, panel}, i) => {
      const open = i === selected;
      row.style.top = y + 'px';
      row.style.height = (open ? 208 : 120) + 'px';
      button.setAttribute('aria-expanded', String(open));
      panel.inert = !open;
      number.style.color = sign.style.color = open ? '#ff854f' : '#fff';
      y += (open ? 208 : 120) + 12;
    });
  }
  rows.forEach(({button}, i) => {
    button.addEventListener('click', () => {
      button.focus({preventScroll:true});
      expand(button.getAttribute('aria-expanded') === 'true' ? -1 : i);
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)keepInView(rows[i].row);
    });
    button.addEventListener('keydown', event => {
      const index = event.key === 'ArrowDown' ? i + 1 : event.key === 'ArrowUp' ? i - 1 : -1;
      if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const next=rows[(index + rows.length) % rows.length];
        next.button.focus({preventScroll: true});
        keepInView(next.row);
      }
    });
  });

  const form = document.querySelector('#demo form');
  const options = [...form.querySelectorAll('[data-kit]')];
  const email=form.elements.email;
  const note=document.getElementById('email-note'),hint=note.textContent;
  const confirmation=form.querySelector('.confirmation');
  const content=form.querySelector('.form-content');
  let fade;
  function resetForm(){
    if(fade){fade.onfinish=null;fade.cancel();fade=null;}
    content.inert=false;
    confirmation.hidden=true;
    content.hidden=false;
  }
  window.addEventListener('sense-demo',resetForm);
  confirmation.querySelector('.request-again').addEventListener('click',()=>{
    resetForm();
    email.focus({preventScroll:true});
  });
  function choose(index) {
    resetForm();
    window.SenseShots.selectKit(index);
    form.closest('.scene').dataset.selection=index;
    options.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }
  options.forEach((button, i) => button.addEventListener('click', () => {
    button.focus({preventScroll:true});
    choose(i);
  }));
  options.forEach((button,i)=>button.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const next=e.key==='Home'?0:e.key==='End'?2:(i+(e.key==='ArrowRight'?1:-1)+options.length)%options.length;
    choose(next);options[next].focus({preventScroll:true});
  }));
  document.querySelectorAll('[data-select-kit]').forEach(card => {
    card.addEventListener('click', () => choose(Number(card.dataset.selectKit)));
  });
  function feedback(invalid){
    email.setAttribute('aria-invalid',String(invalid));
    const text=invalid?(email.value?'Enter a valid email address.':'Enter your email address.'):hint;
    const label=note.querySelector('.copy-line')||note;
    if(label.textContent!==text)label.textContent=text;
  }
  email.addEventListener('input',()=>feedback(false));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if(!email.validity.valid || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())){
      feedback(true);email.focus({preventScroll:true});return;
    }
    feedback(false);
    function confirmRequest(){
      email.value='';
      content.hidden=true;confirmation.hidden=false;
      fade=null;
      confirmation.querySelector('h2').focus({preventScroll:true});
    }
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){confirmRequest();return;}
    content.inert=true;
    fade=content.animate([{opacity:1},{opacity:0}],{duration:225,easing:'ease-in'});
    fade.onfinish=confirmRequest;
  });
  byLayer('835:31693').addEventListener('click',()=>message(
    'Privacy and accessibility',
    'Your email address stays in this tab and is cleared when you complete the form. This local demonstration does not send or store your details.\n\nUse your usual scroll controls to explore SENSE. Tab and Shift + Tab move between links and buttons. Enter or Space opens a question. Your system’s reduced-motion preference simplifies the transitions.'
  ));
})();