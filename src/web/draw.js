'use strict';
/* Pieces the Start, Team, This computer and project screens share: words, buttons, the code for Huddle's window, an
   "are you sure", strands, and the colours of people. Text goes in through h() as text, never as HTML. */
{
const C=HUD.core,{h,sv}=C;
const D={};HUD.draw=D;
/* the screens build with conditions (x?node:null) and lists: put in the nodes only, never the word null */
for(const m of['append','prepend','replaceChildren','before','after']){const o=Element.prototype[m];Element.prototype[m]=function(...k){return o.apply(this,k.flat(9).filter(x=>x!=null&&x!==false))}}

/* ---------- words and controls ---------- */
D.btn=(t,f,c='k',o={})=>h('button',{cls:c,on:f,...o},t);
D.lnk=(t,f,o={})=>h('button',{cls:'lnk',on:f,...o},t);
D.say=(t,c)=>h('p',{cls:'say'+(c?' '+c:'')},t);
D.row=(...k)=>h('div',{cls:'row9'},...k);
D.done=t=>h('p',{cls:'say did9',role:'status'},t);
/* quiet: the page has said it already (a window's answer is said where the window is watched): shown, not said again */
D.bad=(t,quiet)=>h('p',{cls:'bad',role:quiet?null:'alert'},t);
/* a choice inside a sentence: the chosen words underlined; pressing them shows the others in place */
/* A choice inside a sentence. Open, it stays open when the screen is drawn again (news from Huddle can come at any
   time), until the person chooses. */
let pickOpen=null,pickBack=null;
/* a picker left open is not opened again on another screen or period */
D.pickClose=()=>{pickOpen=null};
D.pick=(val,opts,onPick,label)=>{const s=h('span',{cls:'pk9'}),key=label||opts.map(o=>Array.isArray(o)?o[1]:o).join('|');const b=h('button',{cls:'pick','aria-expanded':'false','aria-label':label?`${label}: ${val}. Change`:null,'data-k':'pick:'+key},val);
 const open=focus=>{pickOpen=key;const g=h('span',{cls:'opts9',role:'group','aria-label':label||'Choose'},opts.map(o=>{const v=Array.isArray(o)?o[0]:o,t=Array.isArray(o)?o[1]:o;return h('button',{'aria-pressed':String(v===val||t===val),'data-k':`pick:${key}:${t}`,on:()=>{pickOpen=null;pickBack={key,at:Date.now()};if(onPick)onPick(v,t);else{b.textContent=t;s.replaceChildren(b);b.focus()}}},t)}));
  /* arrows move between the choices; Escape closes them and keeps what was chosen */
  g.addEventListener('keydown',e=>{const L=[...g.children],i=L.indexOf(document.activeElement);if(/^Arrow(Down|Up|Left|Right)$/.test(e.key)){e.preventDefault();L[(i+(/Down|Right/.test(e.key)?1:L.length-1))%L.length]?.focus()}else if(e.key==='Escape'&&pickOpen===key/* chosen already, not yet drawn: the key is the screen's */){e.preventDefault();e.stopPropagation();pickOpen=null;pickBack={key,at:Date.now()};s.replaceChildren(b);b.focus()}});
  s.replaceChildren(g);if(focus)(g.querySelector('[aria-pressed=true]')||g.firstChild)?.focus()};
 b.onclick=()=>open(true);s.append(b);
 /* chosen, and drawn again: the keyboard goes back to the words that now say the choice */
 if(pickBack?.key===key&&Date.now()-pickBack.at<2000){pickBack=null;requestAnimationFrame(()=>{if(b.isConnected)b.focus()})}
 /* drawn again while open: open again, and keep the focus in it if the old one had it */
 if(pickOpen===key)queueMicrotask(()=>open(!document.activeElement||document.activeElement===document.body));
 return s};
/* a number inside a sentence, saved when it changes */
/* what is being typed in a number, kept across a redraw (one that lands while it is typed, after another number was
   saved, would put the old number back and lose it); dropped once saved, or once the number it was typed over changed */
D.numDraft={};D.numBad={};
D.num=(val,label,onSave,o={})=>{const was=String(val),d=D.numDraft[label];let done=false;
 const i=h('input',{cls:'num9'+(o.wide?' w':''),value:d&&d.from===was?d.v:was,inputmode:'numeric','aria-label':label,'data-k':'num:'+label});
 const commit=()=>{if(done)return;delete D.numDraft[label];if(i.value===was)return;const v=parseInt(i.value,10);if(!Number.isFinite(v)||(o.min!=null&&v<o.min)||(o.max!=null&&v>o.max)){const t=`${i.value.trim()||'Empty value'} isn\u2019t valid: enter a number from ${o.min} to ${o.max}${o.unit?' '+o.unit:''}.`;i.value=was;D.numBad[label]={t,at:Date.now()};bad();C.say(t);return}delete D.numBad[label];done=true;onSave(v)};
 /* a value refused is said beside the field, in words, until the next one is typed (and a minute at most): never put back without a word */
 const bad=()=>{const b=D.numBad[label],at=i.closest('p')||i.parentNode;at?.querySelector(`.numbad9[data-k="${CSS.escape(label)}"]`)?.remove();if(!at||!b||Date.now()-b.at>60000)return;/* on its own line under the sentence, which stays whole */at.append(h('span',{cls:'numbad9',role:'alert','data-k':label},b.t))};requestAnimationFrame(bad);
 i.oninput=()=>{D.numDraft[label]={v:i.value,from:was};if(D.numBad[label]){delete D.numBad[label];bad()}};
 /* Enter saves: the text may have been put back by a redraw, which the browser does not count as a change */
 i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){commit();i.blur()}};i.onchange=commit;return i};
/* a field, typed where its words will live */
const FULL=new Set();
D.field=(cls,label,o={})=>{const i=h(o.wrap?'textarea':'input',{cls:'f9 '+cls,'aria-label':label,placeholder:o.placeholder||null,spellcheck:'false',autocomplete:'off',maxlength:o.max||200,'data-k':'f:'+label,rows:o.wrap?'1':null});i.value=o.value||'';i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(o.enter||o.wrap)){e.preventDefault();o.enter?.()}};if(o.input)i.oninput=()=>o.input(i.value);
 /* o.wrap: one line of text that is never cut (a long path): it wraps and the field grows with it; a line break pasted is a space */
 if(o.wrap){const fit=()=>{if(/[\r\n]/.test(i.value)){const c=i.selectionStart;i.value=i.value.replace(/[\r\n]+/g,' ');i.selectionStart=i.selectionEnd=c;o.input?.(i.value)}i.style.height='auto';i.style.height=i.scrollHeight+'px'};i.addEventListener('input',fit);requestAnimationFrame(fit);new ResizeObserver(()=>{i.style.height='auto';i.style.height=i.scrollHeight+'px'}).observe(i)}
 /* at its last letter the field says so, under it, instead of dropping what is typed or pasted after it without a word
    (the field may be drawn again at each letter: which fields are full is kept by their label) */
 if(o.max){const said=()=>i.parentElement?.querySelector(`:scope>.max9[data-for="${CSS.escape(label)}"]`),show=on=>{let m=said();if(on&&!m&&i.parentElement){m=h('small',{cls:'max9','data-for':label,role:'status'},`${o.max} characters max; extra text is truncated.`);i.after(m)}else if(!on&&m)m.remove()},
   check=e=>{const full=i.value.length>=o.max||e?.type==='paste'&&(i.value.length+(e.clipboardData?.getData('text')||'').length-(i.selectionEnd-i.selectionStart))>o.max;if(full)FULL.add(label);else FULL.delete(label);show(full)};
  i.addEventListener('input',check);i.addEventListener('paste',check);/* (it stays when the field is left: taking it away then would move what is under it as it is pressed) */requestAnimationFrame(()=>{if(FULL.has(label)&&i.value.length>=o.max)show(true)})}
 return i};
/* the code for Huddle's window, shown where it was asked for */
/* typed, and being done: the code has nothing more to say */
/* WAITING, one look everywhere: a swell goes along a line now and then (`D.light`), and where Huddle knows how far it is, the
   line grows with it (`D.grow`). Both go on from where they were when the page draws again, by the clock. */
const RUN=5000,GROWN=new Map;
/* `d` drawn as far as `to` (0..1) of its length: it gets there from as far as it stood under this key (`o.from`: the first time) */
D.grow=(key,d,col,w,to,o={})=>{const p=D.fibre(d,col,w),g=GROWN.get(key),now=performance.now(),ease=t=>1-(1-Math.max(0,Math.min(1,t)))**3,at=g?g.from+(g.to-g.from)*ease((now-g.t)/g.ms):o.from||0;
 if(!g||g.to!==to)GROWN.set(key,{from:at,to,t:now+(o.wait||0),ms:o.ms||600});const n=GROWN.get(key),el=now-n.t;
 p.dataset.g='grow:'+key;p.setAttribute('pathLength','1');p.style.strokeDasharray='1 2';p.style.strokeLinecap='round';p.style.strokeDashoffset=1-n.to;if(!(at>0||to>0))p.style.visibility='hidden';
 if(el<n.ms&&!C.still.matches)p.animate([{strokeDashoffset:1-n.from},{strokeDashoffset:1-n.to}],{duration:n.ms,delay:-el,fill:'backwards',easing:'cubic-bezier(.2,.75,.2,1)'});return p};
D.grownAway=key=>{for(const k of GROWN.keys())if(k.startsWith(key))GROWN.delete(k)};
/* THE SWELL: something is under way and how far is not known. Now and then the line itself swells, in its own colour, from its
   start towards what it is on its way to; then it rests, three times as long (docs/look.md, "A wait is shown by the drawing").
   `o.col`: the line's colour (none: the person's at this computer); `o.to`: only as far as the line has got (0..1);
   `o.age`: how long the line has stood, in ms: the first swell waits until it is drawn (`o.after`), and a drawing made again
   goes on where it was. None with reduced motion */
D.long=d=>{try{return sv('path',{d}).getTotalLength()}catch(e){return 300}};
D.light=(d,w,o={})=>{const g=sv('g',{class:'lit9','data-g':'lit:'+d.slice(0,24)});if(C.still.matches)return g;const L=D.long(d)*(o.to??1),age=(o.age??performance.now())-(o.after||0),s=Math.min(72,L*.5),up=w>=10?9:w>3?5.5:4;
 for(const[k,q]of[[1,.18],[.84,.38],[.68,.58],[.5,.78],[.3,1]]){const p=D.fibre(d,o.col||D.mine(),1),l=s*k;p.style.strokeLinecap='round';p.style.strokeDasharray=`${l.toFixed(1)}px 9999px`;p.style.setProperty('--w',(w+up*q).toFixed(1)+'px');p.style.setProperty('--l0',(l/2).toFixed(1)+'px');p.style.setProperty('--l1',(l/2-L+s/2).toFixed(1)+'px');p.style.animationDelay=`${Math.round(age<0?-age:-(age%RUN))}ms`;g.append(p)}
 return g};
/* the colour of the person at this computer; ink before they have one */
D.mine=()=>{const me=HUD.state?.me;return me&&D.LOOK[me]?D.col(me):'var(--ink)'};
/* THE OTHER SIDE OF NOW: right of it is what has not happened. What this person asked of somebody comes from there: their strand,
   towards the one of who was asked, and how far its end still stands from it is how far the asking has got, as far as Huddle
   knows (`gap`, px; 0: they meet). Now and then a swell runs along it and its end leans over, then it rests; it lies still
   when nothing can happen (`still`). `lead`: how far left of here the other strand ends, or `stub`: a piece of it drawn here.
   `ring`: the other has seen it. `from`: the pressed button it grows out of, {w,h}. Kept over a drawing by its key (kit.js) */
D.reach=o=>{const W=Math.round(o.w),x0=-(o.lead||0),sb=o.stub?46:0,T=W-x0-sb,g=Math.max(0,o.gap),y=12,s=D.svg(W,24),el=(t,a)=>sv(t,a),mv=C.still.matches;s.setAttribute('class','rch9'+(o.still||!g?' rest9':''));s.dataset.kit='reach:'+o.key;s.dataset.part=o.stub?'stub':'row';s.dataset.moves='';
 s.style.setProperty('--g',x0+sb+g+38+'px');s.style.setProperty('--e',W-38+'px');s.style.setProperty('--by',D.mine());const them=D.col(o.to),hair=el('path',{d:`M${x0+sb+9} ${y}H${W-2}`,class:'rch-h'+(o.still?' off':'')}),line=el('path',{d:`M${W-2} ${y}H${x0+sb-14}`,class:'rch-l'}),end=el('path',{d:`M${W-2} ${y}h-14`,class:'rch-e'})/* (its far end stays where it is while the near one leans over) */,bell=el('path',{d:'M-36-2C-15-2-11-6.2 0-6.2S15-2 36-2V2C15 2 11 6.2 0 6.2S-15 2-36 2Z',class:'rch-b'}),ring=el('circle',{cx:x0+sb,cy:y,r:6.5,class:'rch-r'+(o.ring?' on':''),style:`stroke:${them}`});
 const L=T+12;line.style.strokeDasharray=`${L}px ${L}px`;line.style.strokeDashoffset=Math.max(2,g)+12+'px';
 s.append(hair,o.stub?el('path',{d:`M2 ${y}H${sb}`,class:'rch-s',style:`stroke:${them}`}):'',line,end,bell,ring);
 if(o.from&&!mv){/* (drawn again meanwhile, it goes on from where it was: every part counts from the press) */const f=o.from,go=(e,k,t)=>{const a=e.animate(k,t);a.currentTime=Math.min(f.ago||0,t.duration)},b=el('rect',{x:0,y:y-2,width:W,height:3.5,rx:1.75,class:'rch-p'});s.append(b);
  go(b,[{x:(f.right?W-f.w:0)+'px',y:y-f.h/2+(f.dy||0)+'px',width:f.w+'px',height:f.h+'px',rx:f.h/2+'px',opacity:1},{x:'0px',y:y-2+'px',width:W+'px',height:'4px',rx:'2px',opacity:1}],{duration:280,easing:'cubic-bezier(.5,0,.2,1)'});
  go(line,[{strokeDashoffset:-x0+12+'px',opacity:0},{strokeDashoffset:-x0+12+'px',opacity:0,offset:.33},{strokeDashoffset:-x0+12+'px',opacity:1,offset:.34,easing:'cubic-bezier(.2,.75,.2,1)'},{strokeDashoffset:g+12+'px',opacity:1}],{duration:760});go(end,[{opacity:0},{opacity:0,offset:.99},{opacity:1}],{duration:280});go(hair,[{opacity:0},{opacity:0,offset:.6},{opacity:1}],{duration:420})}
 return s};
/* a line of its own, for a wait that is not drawn already: `of` is how far, when that is known */
D.going=(key,of,wd=300)=>{const s=D.svg(wd,12),d=`M2 6H${wd-2}`;s.classList.add('hstrand','go9');s.append(D.fibre(d,'var(--life)',1.5));
 if(of==null||!(of>0))s.append(D.light(d,2.5,{on:'hair'}));else{const W2=2+(wd-4)*of;s.append(D.grow('go:'+key,d,D.mine(),3,of));if(of>.2&&of<1)s.append(D.light(`M2 6H${W2.toFixed(1)}`,3,{age:performance.now()}))}return s};
/* `drawn`: the wait is in the drawing beside these words, so they have no line of their own */
D.doing=(b,more,drawn)=>h('div',{cls:'do9',role:'status'},drawn?null:D.going(b),h('p',{},h('b',{},b),more));
D.wcode=(code,what,hide)=>[...C.CODES.values()].some(c=>c.code===code&&c.doing)?D.doing('Confirmed.','Working on it\u2026'):h('div',{cls:'wc',role:'status'},h('strong',{cls:'mono','aria-label':'Code '+String(code).split('').join(' ')},code),h('p',{},h('b',{},'Enter this code in Huddle\u2019s confirmation dialog.'),' ',what,/* the page cannot close Huddle's window (no route cancels it), so the sentence says so, whole, and the word to hide
   the code follows it (on its own row in a panel, as the prototype's Cancel) */hide?[' The dialog stays open until you confirm or cancel.',' ',h('span',{cls:'wch'},D.lnk('Hide code',hide))]:null));
/* are you sure: for what cannot be undone. win: a yes goes on in Huddle's window */
/* the question keeps the control that asked it: Escape, like its keep button, closes it and the keyboard goes back there */
const SURE=new Map;
/* `win`: the yes needs Huddle's window ('pk': or a passkey, passkey.js) */
D.sure=(q,more,yes,doIt,keep,onKeep,win)=>{const a=document.activeElement;if(!SURE.has(q)&&a&&a!==document.body&&!a.closest('.sure'))SURE.set(q,SIG(a));
 const kb=D.btn(keep,()=>{const sg=SURE.get(q);SURE.delete(q);onKeep();requestAnimationFrame(()=>{const r=C.$('#p9'),n=sg&&r&&[...r.querySelectorAll(FOC)].find(x=>SIG(x)===sg&&x.offsetParent);n?.focus({preventScroll:true})})},'k o');
 const yb=D.btn(yes,()=>{SURE.delete(q);return doIt()});
 const g=h('div',{cls:'sure',role:'group','aria-label':q},h('p',{tabindex:'-1'},h('b',{},q),more?' '+more:''),h('div',{cls:'row9 r0'},win?D.win(yb):yb,kb));
 g.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();kb.click()}});return g};

/* Ask Huddle for something. Its answer: words, a window code (shown under `key`), a restart, or a refusal. Returns
   {ok, said, confirm, restart, error, why}. */
D.ask=async(key,p)=>{try{const r=await p;if(r.confirm){C.showCode(key,r.confirm,r.said);return{ok:true,confirm:r.confirm,...r}}
 if(r.restart){HUD.screens.stopped?.restart(r.restart);return{ok:true,...r}}if(r.said)C.say(r.said);return{ok:true,...r}}
 catch(e){C.say(e.message);C.failed?.(key,e.message,e.why);return{ok:false,error:e.message,why:e.why||null,answer:e.data||null}}};
/* Huddle's window: whatever gives rights or changes what reaches this computer is confirmed there, by the person at
   this computer. Where it cannot open (a server, a workspace with no screen), the screen says so once, before anything
   is started (winNote), and each action that needs it says so in the same words, and cannot be pressed (win). */
const WIN=()=>HUD.state?.window&&HUD.state.window.ok===false?HUD.state.window:null;
/* one line first, so that what the screen is for stays in the first view; what it changes and what to do instead, one press away */
let nwOpen=false;
D.winNote=()=>{const w=WIN();if(!w)return null;return h('div',{cls:'nw9',role:'note',id:'nw9'},h('p',{},h('b',{},'Huddle can\u2019t open its confirmation dialog on this machine.'),' ',String(w.why||'').replace(/^Huddle(?:(?: cannot| can['\u2019]t) open its (?:window|confirmation dialog)|['\u2019]s confirmation dialog can['\u2019]t open) on this (?:computer|machine):\s*/,'').split(/(?<=\.)\s+/).filter(x=>!/`/.test(x)).join(' ').replace(/^./,c=>c.toUpperCase()),' ',D.lnk(nwOpen?'Less':'Details',()=>{nwOpen=!nwOpen;C.redraw()},{'aria-expanded':String(nwOpen),'aria-controls':'nw9more','data-k':'nw9more'})),nwOpen?h('div',{id:'nw9more'},HUD.passkey?.note()||[h('p',{},'Sensitive actions (granting permissions, verifying teammates, connecting agents, starting live sessions) require confirmation in the native dialog on this machine. Those controls are disabled here; everything else works normally.'),
 /* where there is no screen at all (a workspace, a server), what to do instead, as the refusals of the commands say it (daemon/elsewhere.rs) */
 /^(Huddle(?:(?: cannot| can['\u2019]t) open its (?:window|confirmation dialog)|['\u2019]s confirmation dialog can['\u2019]t open) on this (?:computer|machine):\s*)?no screen/i.test(String(w.why||''))?h('p',{},`Run these actions from another machine with a display in ${HUD.state?.team?.name||'your team'} (or set up a passkey). Machine-local actions like verifying keys can\u2019t be confirmed here without a passkey. Pending agent approvals can still be answered from another machine or denied here.`):null]):null)};
/* (a passkey stands in for it on a computer without a screen; `screen`: only a computer with one will do, as for connecting agents) */
D.win=(b,screen)=>{if(!WIN()||(screen!=='screen'&&HUD.passkey?.ready()))return b;b.disabled=true;b.setAttribute('aria-describedby','nw9');b.classList.add('nwb');return h('span',{cls:'nw9b'},b,h('small',{},'Needs native dialog'))};
D.code=key=>C.CODES.get(key)||null;
D.hide=key=>{C.CODES.delete(key);C.redraw()};

/* draw a screen into #p9, keeping focus and what was typed on the control that had it */
/* a control without a key of its own is found again by what it is and says (the n-th of its kind) */
const SIG=e=>e.tagName+'|'+(e.getAttribute('aria-label')||e.textContent).trim().replace(/\s+/g,' ').slice(0,120),FOC=':is(button,input,textarea,select,[tabindex]):not([aria-hidden=true] *,[aria-hidden=true])',TAB=':is(button,input,textarea,select,[tabindex]):not([tabindex="-1"],[aria-hidden=true] *,[aria-hidden=true])';
/* where focus was, to come back to after a panel closes, even when the screen was drawn again in between */
D.spot=(e,root=C.$('#p9'))=>{if(!e||!root||!root.contains(e)||e===root)return null;const g=SIG(e),A=[...root.querySelectorAll(FOC)];return{k:e.dataset?.k||null,sig:g,nth:A.filter(x=>SIG(x)===g).indexOf(e),idx:[...root.querySelectorAll(TAB)].filter(x=>x.offsetParent&&!x.disabled).indexOf(e),code:!!e.closest('.code,.wc'),sel:'selectionStart' in e?[e.selectionStart,e.selectionEnd]:null}};
D.back=(m,root=C.$('#p9'))=>{if(!m||!root)return null;const L=[...root.querySelectorAll(FOC)].filter(x=>x.offsetParent&&!x.disabled&&SIG(x)===m.sig),A=[...root.querySelectorAll(TAB)].filter(x=>x.offsetParent&&!x.disabled);
 /* the same control; else the one that says the same; else the one in its place (its words changed: Copy became Copied) */return(m.k&&root.querySelector(`[data-k="${CSS.escape(m.k)}"]`))||L[Math.min(Math.max(0,m.nth),L.length-1)]||code(root)||/* the code answered: the box to write in, where there is one */(m.code?root.querySelector('#msg,#wmsg'):null)||(m.idx>=0?A[Math.min(m.idx,A.length-1)]:null)||null};
/* a code to type into Huddle's window that took the place of the button that asked for it */
const code=root=>{const c=[...root.querySelectorAll('.wc .lnk,.cw9,.code>.big')].find(x=>x.offsetParent);if(c&&!c.matches(FOC))c.tabIndex=-1;return c||null};
/* draw again without losing the keyboard: what had focus in root has it again after */
D.keep=(root,draw)=>{const m=D.spot(document.activeElement,root);draw();D.again(m,root)};
D.again=(m,root)=>{if(!m||root.contains(document.activeElement)&&document.activeElement!==root)return;const n=D.back(m,root);if(n){n.focus({preventScroll:true});if(m.sel&&n.setSelectionRange)try{n.setSelectionRange(...m.sel)}catch(e){}}};
let opened9=null;
const near9=(r,ra)=>{if(!r||!ra)return null;const d=x=>{const b=x.getBoundingClientRect();return Math.abs(b.top-ra.top)*4+Math.abs(b.left-ra.left)};return[...r.querySelectorAll(TAB)].filter(x=>x.offsetParent&&!x.disabled&&x.tabIndex>=0).sort((p,q)=>d(p)-d(q))[0]||null};
/* GRAFT: draw anew without taking the control that has the keyboard out of the page. A redraw that replaced it made the
   keyboard leave and come back each time the page heard something (a screen reader read it out again each time), and
   where the control was drawn only after the screen was placed (Team's list of people), it fell to another control.
   The new drawing goes in; the focused control is moved into the place of its twin there (by its key, its id, else
   what it is and says, a time or count in its words aside) and takes the twin's attributes, words and handlers; a
   field keeps its caret and what is typed. A twin drawn later in the same redraw is waited for, the control set
   aside out of the flow until then. Where the browser cannot move an element and keep its focus, the elements around
   it are kept instead. lost() runs when the control has no twin any more (pressed, gone with its panel). */
const LOOSE9=g=>g.replace(/\d+/g,'#'),ON9=['onclick','oninput','onkeydown','onkeyup','onchange','onfocus','onblur','onpointerdown','onmousedown','onmouseenter','onmouseleave','onpaste','onscroll','onsubmit'],FIELD9=/^(INPUT|TEXTAREA|SELECT)$/;
const desc9=(a,root)=>{const F=[...root.querySelectorAll(FOC)],s=SIG(a),l=LOOSE9(s);return{k:a.dataset?.k||null,id:a.id||null,tag:a.tagName,s,l,n:F.filter(x=>SIG(x)===s).indexOf(a),ln:F.filter(x=>LOOSE9(SIG(x))===l).indexOf(a)}};
const find9=(m,all)=>{const one=(L,i)=>L.filter(x=>x.tagName===m.tag)[Math.max(0,i)]||L.find(x=>x.tagName===m.tag)||null;let t=null;
 if(m.k)t=one(all(`[data-k="${CSS.escape(m.k)}"]`),0);if(!t&&m.id)t=one(all('#'+CSS.escape(m.id)),0);if(t)return t;
 const F=all(FOC);return one(F.filter(x=>SIG(x)===m.s),m.n)||one(F.filter(x=>LOOSE9(SIG(x))===m.l),m.ln)};
const like9=(a,n,inner)=>{for(const x of[...a.attributes])if(!n.hasAttribute(x.name))a.removeAttribute(x.name);for(const x of n.attributes)if(a.getAttribute(x.name)!==x.value){/* (a style through the CSSOM, which the page's rules allow) */if(x.name==='style')a.style.cssText=n.style.cssText;else a.setAttribute(x.name,x.value)}
 for(const p of ON9)if(a[p]!==n[p])a[p]=n[p];
 /* a field keeps what is typed in it. The code that drew its twin goes on holding the twin (its Send reads it, its
    handlers now serve this field): from here on the twin stands for the field, so what is sent is what is typed, to
    whom the new drawing says, never the words as they were at the redraw */
 if(FIELD9.test(a.tagName)){twin9(n,a);return}if(inner)a.replaceChildren(...n.childNodes)};
const twin9=(n,a)=>{for(const p of['value','checked','selectedIndex','selectionStart','selectionEnd','files','style','scrollHeight','scrollWidth','scrollTop','scrollLeft','clientWidth','clientHeight','offsetWidth','offsetHeight','offsetTop','offsetLeft','offsetParent','isConnected','parentNode','parentElement'])if(p in a)Object.defineProperty(n,p,{configurable:true,get:()=>a[p],set:v=>{a[p]=v}});
 for(const p of['focus','blur','select','setSelectionRange','after','before','remove','replaceWith','closest','dispatchEvent','setAttribute','removeAttribute','getBoundingClientRect'])if(typeof a[p]==='function')Object.defineProperty(n,p,{configurable:true,value:(...x)=>a[p](...x)})};
D.graft=(root,nodes,lost)=>{nodes=nodes.flat(9).filter(x=>x!=null&&x!==false);const a=document.activeElement;
 if(!a||a===root||!root.contains(a)){root.replaceChildren(...nodes);return false}
 const m=desc9(a,root),inNew=s=>nodes.flatMap(n=>n.nodeType!==1?[]:[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]),n=find9(m,inNew);
 /* the old control stands in for its twin only when the twin holds text alone (or is a field): code that drew the twin
    may still measure or read what is inside it (start.js reads an agent row's name), which must stay the twin's own.
    Else, and where moveBefore is missing, the new drawing goes in whole and the keyboard is put on the twin. */
 const ok=t=>FIELD9.test(t.tagName)||!t.firstElementChild;
 if(root.moveBefore&&!(n&&!ok(n))){const old=[...root.childNodes],put=t=>{HUD.kit.move(a,t);t.remove();like9(a,t,true)};root.append(...nodes);/* (the controls of the kit stay: kit.js) */HUD.kit?.stay(old,nodes);
  if(!old.some(o=>o.contains(a))){for(const o of old)o.remove();return true}
  try{if(n)put(n);else{const pk=h('div',{'data-park':'',css:'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden'});root.append(pk);pk.moveBefore(a,null);
   queueMicrotask(()=>{/* (a later redraw placed it already, or the screen put the keyboard elsewhere on purpose) */if(!pk.contains(a)||document.activeElement!==a){pk.remove();return}let t=find9(m,s=>[...root.querySelectorAll(s)].filter(x=>!pk.contains(x)));
    try{if(t&&ok(t))put(t);else t=null}catch(e){t=null}pk.remove();if(!t)lost?.()})}}catch(e){}
  for(const o of old)if(o!==a&&o.isConnected&&o.parentNode===root)o.remove();if(document.activeElement===a)return true;lost?.();return true}
 root.replaceChildren(...nodes);return false};
/* the panel beside the screen stays where it was read, whatever has the keyboard */
D.mount=(...nodes)=>{const root=C.$('#p9'),sd=root.querySelector('#side9'),y9=sd?.scrollTop,t9=sd?.querySelector('h2')?.textContent,a=document.activeElement,inside=a&&a!==root&&root.contains(a),k=a?.dataset?.k,sel=a&&'selectionStart' in a?[a.selectionStart,a.selectionEnd]:null,sig=inside&&!k?SIG(a):null,nth=sig?[...root.querySelectorAll(FOC)].filter(e=>SIG(e)===sig).indexOf(a):0,idx=inside?[...root.querySelectorAll(TAB)].filter(x=>x.offsetParent&&!x.disabled).indexOf(a):-1,ra=inside?a.getBoundingClientRect():null,box=inside?a.closest('aside[id]')?.id:null;
 /* the control and its twin: kept in place (graft); else found again here, now or once the drawing is whole */
 const again=()=>{let n=k?root.querySelector(`[data-k="${CSS.escape(k)}"]`):sig?[...root.querySelectorAll(FOC)].filter(e=>SIG(e)===sig)[Math.max(0,nth)]:null;
 /* its words hold a time or a count that moved on (4:57 left, 2 more): the same control all the same */
 if(!n&&sig){const g=LOOSE9(sig),L=[...root.querySelectorAll(FOC)].filter(e=>LOOSE9(SIG(e))===g);n=L[Math.min(Math.max(0,nth),L.length-1)]||null}
 /* the control is gone (pressed, or the screen moved on): the keyboard stays on the page, at the code it asked for, else at the headline */
 if(!n&&inside){const said=sig&&sig.split('|')[1],back=opened9&&[...root.querySelectorAll(FOC)].find(x=>SIG(x)===opened9&&x.offsetParent);n=/* a button that opened its own part: the part's heading, which says the same; the part closed (Not now, Cancel): the button again */(said&&[...root.querySelectorAll('h2,h3')].find(x=>x.textContent.trim()===said&&x.offsetParent))||back||root.querySelector('.wc .lnk')||root.querySelector('.wc strong')||/* its words changed (Give became Try again): the control nearest to where it stood, in the same panel */near9(box?root.querySelector('#'+CSS.escape(box)):null,ra)||(idx>=0?D.back({idx,sig:null,nth:0},root):null)||root.querySelector('h1');opened9=n&&/^H[23]$/.test(n.tagName)?sig:null;if(n&&!n.matches(FOC))n.tabIndex=-1}
 if(n){n.focus({preventScroll:true});if(sel&&n.setSelectionRange)try{n.setSelectionRange(...sel)}catch(e){}}};
 /* a redraw never scrolls the page: what is drawn anew has no height until its lines are placed, and a browser
    scrolls a page that is short for a moment. Its height is kept until the next frame, and where it was read */
 const sc=C.$('#scroll'),y8=sc?.scrollTop||0,one=root.firstElementChild?.id,was=y8&&one&&nodes.flat(9).find(Boolean)?.id===one;
 if(was){const hold=root.style.minHeight=root.offsetHeight+'px';requestAnimationFrame(()=>requestAnimationFrame(()=>{if(root.style.minHeight===hold)root.style.minHeight=''}))}
 if(!D.graft(root,nodes,again))again();
 if(was&&sc.scrollTop!==y8)sc.scrollTop=y8;
 if(y9){const n=root.querySelector('#side9');if(n&&n!==sd&&n.querySelector('h2')?.textContent===t9)n.scrollTop=y9}};
D.width=()=>C.$('#scroll').clientWidth;
D.narrow=()=>D.width()<900;

/* ---------- strands ---------- */
/* o.dash is a dasharray (dotted threads: waiting, not yet in) or a person's pattern from D.dash: {on,off} in strand
   widths. A person's pattern must never look dotted, because dotted means waiting: dashes with square ends, each at
   least twice as long as the strand is wide. */
D.fibre=(d,col,w,o={})=>{const pat=o.dash&&typeof o.dash==='object'?o.dash:null,dash=pat?`${+(w*pat.on).toFixed(1)} ${+(w*pat.off).toFixed(1)}`:o.dash;
 const p=sv('path',{d,style:`fill:none;stroke-linecap:${pat?'butt':'round'};stroke-linejoin:round;stroke:${col};stroke-width:${w}${dash?';stroke-dasharray:'+dash:''}${o.op?';opacity:'+o.op:''}`});if(o.cls)p.setAttribute('class',o.cls);if(o.who)p.dataset.who=o.who;if(pat)p.dataset.pat=pat.on;return p};
/* LIMB: a line that leaves a level one and turns into another direction, in one soft bend, never a corner.
   D.limb(x, y0, y, x1): down (or up) at x from y0, then level at y out to x1: the ways of a list hang from one stem.
   D.drop(x0, y0, x, y): level from (x0, y0), then straight down (or up) at x to y. The bend fits in the room there is. */
D.limb=(x,y0,y,x1)=>{const s=y<y0?-1:1,r=Math.min(24,Math.abs(y-y0),Math.abs(x1-x));return`M${x} ${y0}V${y-s*r}C${x} ${y-s*r*.42} ${x+r*.42} ${y} ${x+r} ${y}H${x1}`};
D.drop=(x0,y0,x,y)=>{const s=y<y0?-1:1,r=Math.min(Math.abs(x-x0),Math.abs(y-y0)),k=x<x0?-1:1;return`M${x0} ${y0}H${x-k*r}C${x-k*r*.42} ${y0} ${x} ${y0+s*r*.42} ${x} ${y0+s*r}V${y}`};
/* FALL: from one row to another far above or below, in little width: a bend out of the row, straight down, a bend into
   the other. Where there is room for it the soft S of D.curve is drawn instead: an S squeezed narrow only leans.
   at 0 to 1: where in that width it falls, so that several people's falls stand side by side. */
D.fall=(x1,y1,x2,y2,at=.5)=>{const dx=x2-x1,dy=y2-y1,s=Math.sign(dy);if(Math.abs(dy)<dx*2.4)return D.curve(x1,y1,x2,y2,.5);const r=Math.min(dx*.34,14),x=x1+r+(dx-2*r)*at,q=r*1.5,k=.45;
 return`M${x1} ${y1}H${x-r}C${x-r*k} ${y1} ${x} ${y1+s*q*k} ${x} ${y1+s*q}V${y2-s*q}C${x} ${y2-s*q*k} ${x+r*k} ${y2} ${x+r} ${y2}H${x2}`};
D.halo=(d,w,skip=0)=>sv('path',{d,style:`fill:none;stroke-linecap:round;stroke:var(--bg);stroke-width:${w}${skip?`;stroke-dasharray:0 ${skip} 99999`:''}`});
D.curve=(x1,y1,x2,y2,f=.58)=>{const dx=(x2-x1)*f;return`M${x1} ${y1}C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}`};
/* a strand draws itself once, when something happened; never while idle, never with reduced motion */
D.drawIn=p=>{if(C.still.matches)return p;/* (not seen whole for a frame before it starts) */p.style.visibility='hidden';requestAnimationFrame(()=>{p.style.visibility='';const L=p.getTotalLength();p.style.setProperty('--len',L);p.classList.add('drawin')});return p};
D.svg=(w,hgt,label)=>sv('svg',{width:w,height:hgt,'aria-hidden':'true',class:'s9'});
D.at=(e,x,y,o={})=>{e.style.position='absolute';if(x!=null)e.style.left=x+'px';if(y!=null)e.style.top=y+'px';if(o.w!=null)e.style.width=o.w+'px';if(o.right!=null)e.style.right=o.right+'px';return e};

/* ---------- people's colours ----------
   Twenty-four colours, light and dark (page.css --p0 to --p23): the eight of the agreed look, then the prototype's further
   hues (design3 tools/pal2.py) that stand clear of those eight, then five more found as far as can be from all of them
   (CIEDE2000, also as a panel dims the drawing), so that a team of twenty and more never repeats a colour. In the Team drawing each strand lies next to the ones
   above and below it and branches off the one that let it in: those are its neighbours. Distances are in OKLab x 100,
   the smaller of light and dark: DISTN as most people see, DIST also as people with protanopia, deuteranopia or
   tritanopia see it (after Machado, Oliveira and Fernandes 2009). */
const PAL={light:['#2350ff','#ff5a1f','#00a878','#8a35f0','#e0308a','#0a8fb8','#b07d00','#5f7d14','#ba1d27','#ca61d1','#9931a0','#575e0a','#7491d0','#93532d','#803e60','#067094','#c47890','#6434b4','#6f6bad','#00a51e','#2d693c','#785a1e','#ff002d','#1e5a96'],
 dark:['#6d8dff','#ff7a47','#2cc896','#b68cff','#ff77b7','#41c3ea','#e6b43a','#9fc24a','#e54c4a','#f6acfa','#c058c7','#798136','#b4cbf9','#c68c6b','#ad7b92','#4d93b3','#dea5b5','#976ef1','#9291cb','#52d656','#5a9666','#a6864c','#ff5a5f','#4c87c6']};
const NC=PAL.light.length;D.NC=NC;
const CVD={protan:[[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]],deutan:[[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.01182,.04294,.968881]],tritan:[[1.255528,-.076749,-.178779],[-.078411,.930809,.147602],[.004733,.691367,.3039]]};
const lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4,rgb=x=>[1,3,5].map(i=>lin(parseInt(x.slice(i,i+2),16)/255));
const mul=(m,v)=>m?m.map(r=>Math.min(1,Math.max(0,r[0]*v[0]+r[1]*v[1]+r[2]*v[2]))):v;
const lab=([r,g,b])=>{const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]};
const dtab=kinds=>[...Array(NC)].map((_,i)=>[...Array(NC)].map((_,j)=>{let m=1e9;for(const t of['light','dark'])for(const k of kinds){const a=lab(mul(CVD[k],rgb(PAL[t][i]))),b=lab(mul(CVD[k],rgb(PAL[t][j])));m=Math.min(m,100*Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]))}return m}));
const DISTN=dtab([null]),DIST=dtab([null,'protan','deutan','tritan']);
/* CIEDE2000 between two colours of the palette, the smallest of light and dark, as drawn and as a panel dims the drawing
   (.35 on the paper): what a person tells apart side by side */
const lab76=(x,a=1,bg=[1,1,1])=>{const[r,g,b]=[1,3,5].map((i,k)=>lin(a*parseInt(x.slice(i,i+2),16)/255+(1-a)*bg[k])),f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116,X=f((r*.4124+g*.3576+b*.1805)/.95047),Y=f(r*.2126+g*.7152+b*.0722),Z=f((r*.0193+g*.1192+b*.9505)/1.08883);return[116*Y-16,500*(X-Y),200*(Y-Z)]};
const de00=([L1,a1,b1],[L2,a2,b2])=>{const r=Math.PI/180,C1=Math.hypot(a1,b1),C2=Math.hypot(a2,b2),Cb=(C1+C2)/2,G=.5*(1-Math.sqrt(Cb**7/(Cb**7+25**7))),A1=(1+G)*a1,A2=(1+G)*a2,c1=Math.hypot(A1,b1),c2=Math.hypot(A2,b2);
 let h1=Math.atan2(b1,A1)/r;if(h1<0)h1+=360;let h2=Math.atan2(b2,A2)/r;if(h2<0)h2+=360;let dh=c1*c2?h2-h1:0;if(dh>180)dh-=360;else if(dh<-180)dh+=360;
 const dL=L2-L1,dC=c2-c1,dH=2*Math.sqrt(c1*c2)*Math.sin(dh*r/2),Lb=(L1+L2)/2,cb=(c1+c2)/2;let hb=h1+h2;if(c1*c2){if(Math.abs(h1-h2)>180)hb+=hb<360?360:-360;hb/=2}
 const T=1-.17*Math.cos((hb-30)*r)+.24*Math.cos(2*hb*r)+.32*Math.cos((3*hb+6)*r)-.2*Math.cos((4*hb-63)*r),dth=30*Math.exp(-(((hb-275)/25)**2)),Rc=2*Math.sqrt(cb**7/(cb**7+25**7)),Sl=1+.015*(Lb-50)**2/Math.sqrt(20+(Lb-50)**2),Sc=1+.045*cb,Sh=1+.015*cb*T;
 return Math.sqrt((dL/Sl)**2+(dC/Sc)**2+(dH/Sh)**2-Math.sin(2*dth*r)*Rc*(dC/Sc)*(dH/Sh))};
const PAPER={light:[1,1,1],dark:[16/255,17/255,19/255]};
const DE=[...Array(NC)].map((_,i)=>[...Array(NC)].map((_,j)=>Math.min(...['light','dark'].flatMap(t=>[1,.35].map(a=>de00(lab76(PAL[t][i],a,PAPER[t]),lab76(PAL[t][j],a,PAPER[t])))))));
D.de=(i,j)=>DE[i][j];
D.NEAR=10;/* closer than this (as most people see), two strands side by side need a second cue */
D.PATTERNS=[null,{on:6,off:.8},{on:2.2,off:.8}];/* solid, long dashes, short dashes (in strand widths) */
D.dist=(i,j)=>DISTN[i][j];
/* order: names in the order they joined; parent: name -> who let them in. Returns name -> {c, pat}.
   Each person takes a colour nobody has yet while one is left (so a team of twenty-five has twenty-five hues): the next
   of D.NEXT (the prototype's order, each hue the farthest from those before it), never a copy of one. Once all are taken, the
   one used least, far from the two who joined just before and from whoever let them in. A neighbour
   still closer than NEAR gets a pattern the close neighbour does not have. */
D.assign=(order,parent={},fixed={})=>{const out={},used=Array(NC).fill(0),passed=new Set();
 order.forEach((n,i)=>{const nb=[order[i-1],order[i-2],parent[n]].filter(x=>x&&out[x]);
  let best=fixed[n]??null;
  /* while a colour is left that nobody has: the next of D.NEXT nobody has, else the farthest from all those given.
     A hue of D.NEXT closer than D.APART to one already given (the first eight are fixed, so --p15 meets gus's --p5) is
     passed over for good, and this person takes the hue of the later ones nearest to it that stands clear of all. */
  if(best==null){const given=used.map((u,c)=>u?c:-1).filter(c=>c>=0),clear=c=>given.every(g=>DE[c][g]>=D.APART);
   for(const c of D.NEXT){if(used[c]||passed.has(c))continue;if(clear(c)){best=c;break}passed.add(c);
    const more=D.NEXT.slice(D.PROTO).filter(m=>!used[m]&&!passed.has(m)&&m!==c&&clear(m)).sort((a,b)=>DE[a][c]-DE[b][c]);
    if(more.length&&D.NEXT.indexOf(c)<D.PROTO){best=more[0];break}}}
  if(best==null&&used.some(u=>!u)){let far=-1;const given=used.map((u,c)=>u?c:-1).filter(c=>c>=0);for(let c=0;c<NC;c++){if(used[c])continue;const m=given.length?Math.min(...given.map(g=>DE[c][g])):99;if(m>far+1e-9){far=m;best=c}}}
  if(best==null){let score=-1e9;for(let c=0;c<NC;c++){const mn=nb.length?Math.min(...nb.map(x=>DISTN[c][out[x].c]+(x===order[i-1]?0:4))):99,mc=nb.length?Math.min(...nb.map(x=>DIST[c][out[x].c])):99;
    const s=-used[c]*100+Math.min(mn,18)-(mc<2?4:0);if(s>score){score=s;best=c}}}
  used[best]++;let pat=0;const close=[order[i-1],parent[n]].filter(x=>x&&out[x]&&DISTN[best][out[x].c]<D.NEAR);if(close.length){const taken=new Set(close.map(x=>out[x].pat));pat=[1,2,0].find(p=>!taken.has(p))}
  out[n]={c:best,pat}});return out};
/* The ninth person on takes the next hue nobody has, in the order the prototype's own distance rule gave them
   (design3 tools/pal2.py: each the farthest from all before it), so that a team of twenty looks as agreed: hana red,
   kim orchid, lena light blue, then deep teal, magenta, slate violet, rust, dark green, rose, olive, indigo, uma plum;
   then the five found later. (A colour fixed to a person, the first eight, is never offered again.) */
D.NEXT=[8,9,12,15,10,18,13,20,16,11,17,14,19,21,22,23];
/* D.PROTO: how many of D.NEXT the prototype's twenty uses. D.APART: the closest two people of the prototype's twenty stand
   (dana and tao, CIEDE2000 as D.de measures): no hue given from the ninth on comes closer than that to one given before. */
D.PROTO=12;D.APART=3.7;
D.LOOK={};
/* Each person's one colour, the same on every screen and on every teammate's page: given in the order people joined the
   team (the signed member list, the same on every computer), each far from the two who joined before and from whoever
   let them in. Someone joining later never changes an earlier person's colour; someone taken out keeps theirs. */
D.TEAM={};
/* The first eight to join take --p0 to --p7 as they stand (blue, orange, green, purple, pink, ...), so that a team looks
   as agreed; from the ninth on, the distance rule above. D.RANK: name -> place in the order of joining. */
D.RANK={};
D.teamColours=people=>{const ps=[...people].sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1));const by={},fixed={};for(const p of ps)if(p.by)by[p.name]=p.by;
 ps.forEach((p,i)=>{D.RANK[p.name]=i;if(i<8)fixed[p.name]=i});
 const L=D.assign(ps.map(p=>p.name),by,fixed),out={};for(const[n,v]of Object.entries(L))out[n]=v.c;return out};
/* the first five never carry a pattern: where a later person shares a neighbour's colour, the later one does */
D.plain=n=>(D.RANK[n]??99)<5;
/* the team is read (start.js, team.js): every screen takes its colours from here */
D.setTeam=people=>{D.TEAM=D.teamColours(people);for(const[n,c]of Object.entries(D.TEAM))if(!D.LOOK[n]||D.LOOK[n].c!==c)D.LOOK[n]={c,pat:D.plain(n)?0:D.LOOK[n]?.pat||0};HUD.nav?.colours({...D.TEAM})};
D.col=n=>D.LOOK[n]?`var(--p${D.LOOK[n].c})`:D.TEAM[n]!=null?`var(--p${D.TEAM[n]})`:C.col(n);
D.dash=n=>D.plain(n)?null:D.PATTERNS[D.LOOK[n]?.pat||0];
/* a short sample of a person's strand, for lists: colour and pattern */
D.swatch=(n,w=26)=>{const s=D.svg(w,10);s.append(D.fibre(`M3 5H${w-3}`,D.col(n),5,{dash:D.dash(n),who:n}));return s};

/* ---------- time ---------- */
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
D.day=ms=>{const d=new Date(ms);return d.getDate()+' '+MON[d.getMonth()]};
D.today=ms=>{const d=new Date(ms),t=new Date();return d.toDateString()===t.toDateString()};
/* a time as a person says it: today the clock; another day says the day too ("yesterday at 18:48") */
/* how a computer that is connected is reached, and how long it takes to answer where that was read in the last minute:
   "directly, 15 ms", "through the relay, 140 ms"; null: not connected, or how is not known */
D.ms=(m,read)=>m.online&&m.rtt!=null&&Date.now()-read<60000?`, ${m.rtt||'under 5'} ms`:'';
D.way=(m,read)=>!m.online||!m.via?null:(m.via==='relay'?'through the relay':'directly')+D.ms(m,read);
D.when=ms=>D.today(ms)?C.hm(ms):ms<Date.now()&&C.dayWord?`${C.dayWord(ms)} at ${C.hm(ms)}`:D.day(ms);
D.agentList=a=>C.list(a);
}

/* ---------- one hand: the marks every screen draws with ----------
   PORTED from the agreed prototypes, not designed again: design3/full/src/b-team.js (ribbon9, bumps9, the braid of
   team(), the marks between rows), f-ink.js (thread9, clock9, axis9, lines9) and p8/design10 (small(), weave(): the
   project day's sessions and threads). Each mark has one function here; a screen places marks and never draws its own.
   The measures are D.HAND below; what each mark means and when to use it is its comment. x and y are px in the
   drawing; `who` is a person's name (their colour, and data-who for hover); null draws in grey. */
{
const C=HUD.core,{h,sv}=C,D=HUD.draw;
const sst=u=>u<=0?0:u>=1?1:u*u*(3-2*u);D.sst=sst;
const f1=v=>(+v).toFixed(1);
/* the prototype's measures (team(): hair, SW, BG, TH, HW, ramp, TW; the marks between rows), at 1440 (wide), under 900
   (narrow) and under 560 (tiny). A screen may scale a whole set (D.M(size, k)) where its rows are taller. */
D.HAND={
 wide:  {rise:26,hair:1.25,sw:3.6,swell:5,  spread:5,drive:16,in:3.6,pill:8,  under:2,  underGap:1.6,pin:3.2,ring:4.2,ringW:2.2,ramp:9,cross:30,join:56,edge:1.8,dot:3,  knot:3.2,wait:5,waitOver:8,turn:2.5},
 narrow:{rise:20,hair:1.25,sw:3.6,swell:3.5,spread:4,drive:12,in:3.6,pill:6,  under:2,  underGap:1.6,pin:3.2,ring:4.2,ringW:2.2,ramp:9,cross:22,join:40,edge:1.6,dot:3,  knot:3.2,wait:5,waitOver:8,turn:2.2},
 tiny:  {rise:14,hair:1,   sw:3,  swell:3.5,spread:4,drive:9, in:2.6,pill:4.6,under:1.6,underGap:1.2,pin:2.4,ring:3,  ringW:2.2,ramp:6,cross:18,join:28,edge:1.4,dot:2.2,knot:2.4,wait:5,waitOver:7,turn:2}};
D.size=()=>{const s=C.$&&C.$('#scroll'),w=s?s.clientWidth:innerWidth;return w<560?'tiny':w<900?'narrow':'wide'};
const SCALE=['sw','swell','spread','drive','in','pill','under','join','cross'];
D.M=(size,k=1)=>{const m=D.HAND[size||D.size()];if(k===1)return m;const o={...m};for(const q of SCALE)o[q]=+(m[q]*k).toFixed(2);return o};
const ink=(who,o)=>o&&o.col||(who==null?'var(--mid)':D.col(who));
const tag=(e,who,cls)=>{if(cls)e.setAttribute('class',cls);if(who!=null)e.dataset.who=who;return e};

/* ---- the ink every strand is made of ---- */
/* ribbon9: a band through sampled points {x, y, w}, round at both ends (the prototype's arcs turned the other way: its
   ends bit into the strand, where the theme asks for a round end). o.flat 'start', 'end' or 'both': flat there,
   only where it continues a piece drawn before or after it (a crossing laid over its own strand). */
D.ribbonPath=(pts,o={})=>{const fl0=o.flat||'';
 /* nothing to draw (a crossing with no room for its paper edge, a time that is not known) draws nothing, and never
    takes the rest of the screen with it */
 pts=pts.filter(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.w));if(!pts.length)return'';
 /* a round end ends where the strand ends: the points are drawn in by half the width, so the cap lands on the end
    (shorter than its own width, the strand becomes one round dot) */
 if(pts.length>1&&!/both/.test(fl0)){const s0=pts[0],e0=pts[pts.length-1],a=/start/.test(fl0)?s0.x:s0.x+s0.w/2,b=/end/.test(fl0)?e0.x:e0.x-e0.w/2;
  if(b<=a){const m=(s0.x+e0.x)/2,q=pts.reduce((u,v)=>Math.abs(v.x-m)<Math.abs(u.x-m)?v:u);pts=[{...q,x:m-.01},{...q,x:m+.01}]}
  else{const at=x=>{let i=1;while(i<pts.length-1&&pts[i].x<x)i++;const p=pts[i-1],q=pts[i],u=q.x>p.x?(x-p.x)/(q.x-p.x):0;return{x,y:p.y+(q.y-p.y)*u,w:p.w+(q.w-p.w)*u}};
   pts=[at(a),...pts.filter(q=>q.x>a&&q.x<b),at(b)]}}
 const L=[],R=[];for(let i=0;i<pts.length;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];let dx=b.x-a.x,dy=b.y-a.y;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;const w=pts[i].w/2;if(o.upright){dx=1;dy=0}L.push([pts[i].x-dy*w,pts[i].y+dx*w]);R.push([pts[i].x+dy*w,pts[i].y-dx*w])}
 /* o.upright: the band is measured straight up and down, as design10's rib() does, so a steep crossing narrows into a
    clean X instead of bulging; the team's ribbon9 measures across the path.
    A strand runs left to right: where a tight turn would fold an edge back on itself (a crowded crossing), that edge
    keeps only the points that still go forward, so the band stays one clean shape */
 const fwd=S=>{const k=[S[0]];for(let i=1;i<S.length-1;i++)if(S[i][0]>=k[k.length-1][0])k.push(S[i]);if(S.length>1)k.push(S[S.length-1]);return k};
 if(pts.length>2){const l=fwd(L),q=fwd(R);L.length=0;for(const v of l)L.push(v);R.length=0;for(const v of q)R.push(v)}
 const f=p=>p[0].toFixed(1)+' '+p[1].toFixed(1),e=pts[pts.length-1],s=pts[0],fl=o.flat||'',r=q=>(q.w/2).toFixed(2);
 return'M'+L.map(f).join('L')+(/end|both/.test(fl)?'L':`A${r(e)} ${r(e)} 0 0 0 `)+f(R[R.length-1])+'L'+R.reverse().map(f).join('L')+(/start|both/.test(fl)?'L':`A${r(s)} ${r(s)} 0 0 0 `)+f(L[0])+'Z'};
D.ribbon=(pts,who,o={})=>pts.length<2?null:tag(sv('path',{d:D.ribbonPath(pts,o),style:`fill:${ink(who,o)}`}),who,'tm-s'+(o.cls?' '+o.cls:''));
/* bumps9: moments of work at xs (a position, or [position, weight 0 to 1]); where they crowd they merge into one swell instead of adding up.
   The cap is soft (THEME 1): up to .6 of the swell a bell is as it is, above it the sum bends smoothly towards 1.15 of it, so
   crowded bells round over into one swell and never stand as a flat plateau with shoulders (a stretched hexagon) */
D.soft=(v,a)=>{const k=.6*a,c=.55*a;return v<=k?v:k+c*Math.tanh((v-k)/c)};
D.bumps=(x,xs,a,s)=>D.soft(xs.reduce((v,b)=>v+a*(b[1]??1)*Math.exp(-(((x-(b[0]??b))/s)**2)),0),a);

/* ---- a person ---- */
/* STRAND WITH SWELLS (thread9, and a person's row in team()). A hair from x0 to x1 that rises to the session weight
   over each stretch of work and swells in a soft bell at each moment of it. o.work: [{a, b (null: still going), xs
   (moments, px)}]; o.crowd: smaller bells (a big team, a narrow screen); o.away: x where Huddle stopped seeing them
   (the strand stops there, a grey hair runs on: draw D.away there); o.sw, o.hair: other weights. Round at both ends.
   Returns {els, pts}: pts lets threads and words find the strand. */
D.strand=(x0,x1,y,who,o={})=>{const M=o.M||D.M(o.size),hair=o.hair??M.hair,SW=o.sw??M.sw,ramp=o.ramp??M.ramp,amp=o.amp??(o.crowd?Math.min(3.5,M.swell):M.swell),sp=o.spread??(o.crowd?Math.min(4,M.spread):M.spread),pts=[];
 /* sampled only from where it can be seen: work that began long before the clock's start (one from the day before, at
    00:10) would otherwise be a great many points far off to the left */
 if(!Number.isFinite(x0)||!Number.isFinite(x1))return{els:[],pts};
 for(let x=Math.min(x1,Math.max(x0,-64));;x=Math.min(x1,x+1.5)){let w=hair;
  for(const s of o.work||[]){const a=s.a,b=s.b??1e9;if(x<a-ramp||x>b+ramp)continue;const u=Math.min(sst((x-a)/ramp+1),s.b!=null?sst((b-x)/ramp+1):1);
   /* a run shorter than its two ramps (a session of a minute) keeps its whole swell, spread over the ramps */
   const env=s.b!=null&&b-a<2*ramp?u:(x>=a&&x<=b?sst((x-a)/ramp)*(s.b!=null?sst((b-x)/ramp):1):0);
   w=Math.max(w,hair+(SW-hair)*u+(s.xs?D.bumps(x,s.xs,amp,sp)*env:0))}
  pts.push({x,y,w});if(x>=x1)break}
 const els=[];if(o.away!=null){els.push(D.ribbon(pts.filter(q=>q.x<=o.away-4.5),who,o));els.push(...D.away(o.away,y,who,{to:x1,M}))}
 else els.push(D.ribbon(pts,who,o));return{els:els.filter(Boolean),pts}};
/* HAIR: a person's thread where nothing is happening (o.d: along that path instead; o.life: grey, they are away;
   o.w: another weight, such as the thin end of a strand going to its name) */
D.hair=(x0,x1,y,who,o={})=>{const M=o.M||D.M(o.size);return tag(sv('path',{d:o.d||`M${f1(x0)} ${f1(y)}H${f1(x1)}`,class:'tm-hair',style:`stroke:${o.life?'var(--life)':ink(who,o)};stroke-width:${o.w??M.hair}`}),who,'tm-hair')};
/* TOGETHER: the fine line of your colour under a past day's pill, over the hours you were in one session with them */
D.under=(c,d,y,o={})=>{const M=o.M||D.M(o.size),H=o.h??M.pill,th=o.th??M.under,me=o.me??C.me?.();return tag(sv('rect',{x:f1(c),y:f1(y+H/2+(o.gap??M.underGap)),width:f1(Math.max(d,c+3)-c),height:th,rx:th/2,style:`fill:${D.col(me)}`}),me,'tm-s tm-tog')};
/* PAST-DAY PILL: a past day's work, a bead with round ends over its hours, never shorter than 0.9 of its height. o.with:
   [c, d] the hours you were in one session with them: a fine line of your colour under the bead, for those only. */
D.pill=(a,b,y,who,o={})=>{const M=o.M||D.M(o.size),H=o.h??M.pill,e=Math.max(b,a+H*.9),out=[tag(sv('rect',{x:f1(a),y:f1(y-H/2),width:f1(e-a),height:H,rx:H/2,style:`fill:${ink(who,o)}`}),who,'tm-s')];
 if(o.with){const c=Math.max(o.with[0],a);out.push(D.under(c,Math.min(Math.max(o.with[1],c+3),e),y,{...o,M,h:H}))}
 return out};
/* LIVE BAND: a live session at its full weight (the project day's own sessions, a session row): one band, round ends */
D.band=(x0,x1,y,who,o={})=>{const M=o.M||D.M(o.size),w=o.w??M.drive,b=Math.max(x1,x0+.5);return D.ribbon([{x:x0,y,w},{x:(x0+b)/2,y,w},{x:b,y,w}],who,o)};
/* began here: joined the team, a session started (a filled dot a little wider than a hair) */
D.pin=(x,y,who,o={})=>{const M=o.M||D.M(o.size);return tag(sv('circle',{cx:f1(x),cy:f1(y),r:o.r??M.pin,style:`fill:${ink(who,o)}`}),who,'tm-pin')};
/* JOIN, or expected: an open ring in their colour. Where a strand comes into a session, at its lane */
/* (older screens call D.ring(x, y, colour, r): a colour such as var(--p2) and a number still work) */
D.ring=(x,y,who,o={})=>{if(typeof o==='number')o={r:o};if(typeof who==='string'&&/^(var\(|#|rgb)/.test(who)){o={...o,col:who};who=null}const M=o.M||D.M(o.size);return tag(sv('circle',{cx:f1(x),cy:f1(y),r:o.r??M.ring,class:'tm-ring',style:`stroke:${ink(who,o)};stroke-width:${o.sw??M.ringW}`}),who,'tm-ring')};
/* the curve by which a strand leaves its row and settles on a lane: level where it leaves and where it arrives; its
   weight goes from w0 to w1. Returns the ribbon; D.ring at (x1, y1) says it joined there. */
/* o.lead: the points of the strand it goes on from (D.strand's pts, ending at x0): one path from the strand into the
   curve, which leaves at the strand's end weight and takes its own over its first eighth, so no joint shows */
/* SWEEP: a whole strand in one piece: level from x at y0 to x0, one curve, level at both ends, to (x1, y1), its weight
   going from w0 to w1 along the curve, so a strand that ends in a finer line runs into it without a step */
D.sweep=(x,y0,x0,x1,y1,who,o={})=>{const w0=o.w0??8,w1=o.w1??w0,pts=[{x,y:y0,w:w0}],k=(x1-x0)*.55,n=48;
 for(let i=0;i<=n;i++){const u=i/n,v=1-u;pts.push({x:v*v*v*x0+3*v*v*u*(x0+k)+3*v*u*u*(x1-k)+u*u*u*x1,y:(v*v*v+3*v*v*u)*y0+(3*v*u*u+u*u*u)*y1,w:w0+(w1-w0)*sst(u)})}return D.ribbon(pts,who,{col:o.col,flat:o.flat??(w1<w0?'end':'')})};
D.join=(x0,y0,x1,y1,who,o={})=>{const M=o.M||D.M(o.size),L=o.lead?.length?o.lead:null,w0=L?L[L.length-1].w:o.w0??M.hair,w1=o.w1??M.in,pts=L?[...L]:[];
 for(let i=L?1:0;i<=32;i++){const u=i/32,e=sst(u);pts.push({x:x0+(x1-x0)*u,y:y0+(y1-y0)*e,w:w0+(w1-w0)*(L?sst(u/.12):sst((u-.75)/.25))})}return D.ribbon(pts,who,{flat:o.flat??(L?'end':'both'),col:o.col,cls:o.cls})};
/* AWAY: a ring at the end of a strand, where Huddle last saw them; a grey hair runs on to `to` (now) */
D.away=(x,y,who,o={})=>{const M=o.M||D.M(o.size),out=[];if(o.to!=null&&o.to>x+1)out.push(tag(sv('path',{d:`M${f1(x)} ${f1(y)}H${f1(o.to)}`,class:'tm-hair',style:`stroke:var(--life);stroke-width:${M.hair}`}),who,'tm-hair tm-life'));
 out.push(D.ring(x,y,who,{M}));return out};
/* ended by a decision (taken out, taken back, refused): a short grey bar across the strand's end */
D.cut=(x,y,o={})=>sv('line',{x1:f1(x+2),x2:f1(x+2),y1:f1(y-(o.half??8)),y2:f1(y+(o.half??8)),class:'tm-cut'});

/* ---- a session of two and more: the braid ---- */
/* HANDOVER BRAID (team()'s braid; the crossing's clean edge from design10's braid()). Each member is a strand on a
   lane; the driver holds lane 0 at the full weight, the others lie on lanes 1, 2, ... in the order given, at the thin
   weight. Where the wheel changes hands the two strands cross in a smooth S over 2 x cross px, the one taking the wheel
   passing over the other with a clean edge of paper. B: {members [{name, from, to, row}], drive [[x, name]], turns [x],
   end}; x in px; to: where they left (null: still in at end); row: the y of their own row, which they leave in a level
   curve before `from` and go back to after `to` (null: they start at `from`, with a ring). o.lane(i): y of lane i (i
   may be fractional while moving); o.M: the measures. Returns {els, laneY(n, x), width(n, x), driverAt(x), pts}. */
D.braid=(B,o={})=>{const M=o.M||D.M(o.size),TH=o.in??M.in,BG=o.drive??M.drive,hair=M.hair,ramp=o.rise??M.rise??M.ramp,JN=o.join??M.join,CR=o.cross??M.cross,CRW=o.crowd??1,end=B.end,NOW=B.now??end;
 const lane=i=>{const a=Math.floor(i),b=Math.ceil(i);return a===b?o.lane(a):o.lane(a)+(o.lane(b)-o.lane(a))*(i-a)};
 const mem=B.members.filter(m=>m.from<NOW),names=mem.map(m=>m.name),by=Object.fromEntries(mem.map(m=>[m.name,m]));
 /* A SHORT TURN AT THE WHEEL: two crossings need room (each its width, and a level stretch between them). A run with less, between two others, is not crossed for: the band stays with the one who had
    it and the short run lies on it as a piece of that person's colour with round ends, edged with paper; everyone
    keeps their lane. The lanes until then are the ones that hold after it, so that nothing crosses for it later either.
    o.brief: the least length that is crossed for; 0: every run is */
 const need=o.brief??2*CR+BG*.5,brief=[];
 if(need>0){const dr=[...B.drive].filter(d=>d[0]<NOW).sort((a,b)=>a[0]-b[0]).filter((d,i,A)=>!i||d[1]!==A[i-1][1]),out=[];let L=B.lanes?B.lanes.map(([t,l])=>[t,{...l}]):null;
  dr.forEach((d,i)=>{const e=dr[i+1]?.[0],p=out[out.length-1],/* (a crossing that would run into now is drawn earlier, which takes from the run before it) */e1=i+1===dr.length-1&&!o.ahead?Math.min(e,NOW-CR-BG-4):e;if(!p||e==null||e1-Math.max(d[0],B.start??-1e9)>=need){if(!p||p[1]!==d[1])out.push(d);return}
   if(p[1]!==d[1])brief.push([d[0],e,d[1]]);
   if(L){const at=x=>{let v=null;for(const[t,l]of L)if(t<=x)v=l;return v},was=at(d[0]-.01),aft=at(e),same=dr[i+1][1]===p[1];
    /* since when the lanes stood as they were before it: the last time anyone changed lanes */
    /* unless the next change brings back the lanes that stood before it: then those hold all through, and each stays in
       the lane they had (on the team: the one who started stays on their own row until someone else drives for longer) */
    const was0=was&&aft?L.find(([t,l])=>t>e&&Object.keys(l).some(n=>aft[n]!=null&&aft[n]!==l[n])):null;
    if(same&&was0&&Object.keys(was).every(n=>was0[1][n]==null||was0[1][n]===was[n])){L=L.map(([t,l])=>t<d[0]||t>=was0[0]?[t,l]:[t,{...l,...Object.fromEntries(Object.keys(l).filter(n=>was[n]!=null).map(n=>[n,was[n]]))}]);return}
    let s=-1e9;if(same){let q=null;for(const[t,l]of L){if(t>=d[0])break;if(q&&Object.keys(l).some(n=>q[n]!=null&&q[n]!==l[n]))s=t;q=l}}
    L=L.map(([t,l])=>{if(t>=e||t<(same?s:d[0]))return[t,l];const src=same?aft:was;if(!src)return[t,l];const o={},used=new Set();for(const n in l)if(src[n]!=null){o[n]=src[n];used.add(src[n])}
     for(const n in l)if(o[n]==null){let v=l[n];if(used.has(v)){v=1;while(used.has(v))v++}o[n]=v;used.add(v)}return[t,o]})}});
  B={...B,drive:out,...(L?{lanes:L}:{})}}
 {const dr=[...B.drive].sort((a,b)=>a[0]-b[0]),keep=[];dr.forEach((d,i)=>{const nx=i<dr.length-1?dr[i+1][0]:NOW;if(nx-d[0]>=(o.minRun??6)||!i||i===dr.length-1&&!o.ahead)keep.push(d)});
  /* a run too short to see is left to the one before it, as design10's small() does (there even the last one; on the
     team the last stays, since it is who drives now) */B={...B,drive:keep.filter((d,i)=>!i||d[1]!==keep[i-1][1])}}
 const kf={},dk={},cross=new Set();for(const n of names){kf[n]=[];dk[n]=[]}
 const drv=t=>{let d=null;for(const[x,n]of B.drive)if(x<=t)d=n;return d};
 const evs=[...new Set([...mem.flatMap(m=>[m.from,m.to].filter(v=>v!=null&&v<NOW)),...B.drive.map(d=>d[0]).filter(v=>v<NOW),...(B.lanes||[]).map(q=>q[0])])].sort((a,b)=>a-b);
 if(B.lanes){/* lanes as kept (the prototype's own data): [[x, {name: lane}]] */let prev={};for(const[t,L]of B.lanes){if(Object.keys(L).some(n=>prev[n]!=null&&prev[n]!==L[n]))cross.add(t);for(const n in L)if(kf[n])kf[n].push([t,L[n]]);prev=L}}
 else{/* the driver on lane 0; the others keep their lanes (first free lane, in the order given) and a new driver only
     swaps lanes with the one before, so with eight people a handover moves two strands, not all; someone alone on o.alone */
  let was=null;const keep={};
  for(const t of evs){const here=names.filter(n=>by[n].from<=t&&(by[n].to==null||by[n].to>t));let d=drv(t);if(!here.includes(d))d=here[0]??null;
   for(const n in keep)if(!here.includes(n))delete keep[n];
   for(const n of here)if(keep[n]==null){const used=new Set(Object.values(keep));let l=n===d&&!used.has(0)?0:1;while(used.has(l))l++;keep[n]=l}
   if(d!=null&&keep[d]!==0){const o0=Object.keys(keep).find(n=>keep[n]===0);if(o0!=null)keep[o0]=keep[d];keep[d]=0}
   const ln={};if(here.length===1&&o.alone!=null)ln[d]=o.alone;else Object.assign(ln,keep);
   if(was&&Object.keys(ln).some(n=>was[n]!=null&&was[n]!==ln[n]))cross.add(t);for(const n of names)if(ln[n]!=null)kf[n].push([t,ln[n]]);was=ln}}
 for(const t of evs){const d=drv(t);for(const n of names)dk[n].push([t,n===d?1:0])}
 for(const n of names){const f=kf[n][0],g=dk[n][0];kf[n].unshift([-1e9,f?f[1]:1]);dk[n].unshift([-1e9,g?g[1]:0])}/* each begins as it first is: no swell at the start */
 /* each change eases over the crossing's half-width, or over o.crowd of the gap to its neighbour where that is less.
    The team's 1 lets close changes overlap into one soft wave, as in the prototype's team; design10's project day
    passes .4, so that each change reaches its lane before the next begins. The one passing over is redrawn no further
    than halfway to the next crossing, and its paper edge thins to nothing at both ends so that no corner shows. */
 const hand=[...cross].sort((a,b)=>a-b),tw=t=>{const j=hand.indexOf(t);if(j<0)return CR;const g=o.ahead?(j>0?t-hand[j-1]:t-(B.start??-1e9)):Math.min(j>0?t-hand[j-1]:1e9,j<hand.length-1?hand[j+1]-t:1e9);return Math.min(CR,Math.max(2,g*CRW))};

 /* o.ahead (design10's project day): a change is done by the moment it happens, its crossing just before it */
 /* (one that happened just now is drawn done, right before now: never half a crossing cut off at the edge) */
 const mid=t=>!cross.has(t)?t:o.ahead?t-tw(t):Math.min(t,Math.max(NOW-tw(t)-BG-4,(hand[hand.indexOf(t)-1]??-1e9)+tw(t)));
 const room=t=>{const j=hand.indexOf(t),m=mid(t);return Math.min(j>0?m-mid(hand[j-1]):1e9,j<hand.length-1?mid(hand[j+1])-m:1e9)/2};
 const ease=(k,x,fast)=>{let v=k[0][1];for(let i=1;i<k.length;i++){const t=k[i][0],w=fast&&!cross.has(t)?Math.min(ramp/2,tw(t)):tw(t);v+=(k[i][1]-k[i-1][1])*sst((x-mid(t))/(2*w)+.5)}return v};
 const laneY=(n,x)=>lane(ease(kf[n],Math.min(x,NOW))),width=(n,x)=>TH+(BG-TH)*ease(dk[n],Math.min(x,NOW),true);
 const driverAt=x=>{const d=drv(x);return d&&by[d]&&by[d].from<=x?d:names.find(n=>by[n].from<=x)??names[0]};
 const els=[],pts={};
 for(const n of names){const m=by[n],row=m.row,stop=Math.min(m.stop??m.to??end,end),back=m.to!=null&&m.to<NOW&&row!=null,moves=row!=null&&Math.abs(row-laneY(n,m.from+1))>.5,xs=moves?m.from-JN:m.from-(row!=null?ramp:0),
   /* going back to their row at the end mirrors coming in: a join curve when the lane is not their row, else the strand
      eases down to its hair over a ramp, a soft shoulder as where it began, never a long point */
   goes=back&&Math.abs(row-laneY(n,stop))>.5,xe=back?Math.min(end,stop+(goes?JN:ramp)):stop,P=[];
  /* (sampled only where it can be seen: a session that began long before the clock's start, a clock set at 00:02 for
     one begun the day before, would otherwise be millions of points far off to the left) */
  for(let x=Math.min(xe,Math.max(xs,-64));;x=Math.min(xe,x+1.5)){const q=Math.min(Math.max(x,m.from),stop),ly=laneY(n,q),dw=width(n,q);let y=ly,w=dw;
   if(x<m.from&&moves&&dw>TH+2){/* one who comes in at the wheel: their line runs level into the band's round start */const r=dw/2;y=row+(ly-row)*sst((x-xs)/(m.from-r-xs));w=Math.max(hair,2*Math.sqrt(Math.max(0,r*r-Math.pow(Math.max(0,m.from-x),2))))}
   else if(x<m.from&&row!=null&&!moves&&dw>TH+2){/* one who starts it at the wheel on their own row (the host): the hair runs into the band's round start, as a live session's band begins, never a long point */const r=dw/2;w=Math.max(hair,2*Math.sqrt(Math.max(0,r*r-Math.pow(Math.max(0,m.from-x),2))))}
   else if(x<m.from&&row!=null){const u=sst((x-xs)/(m.from-xs));y=row+(ly-row)*u;w=moves?hair+(dw-hair)*sst((x-(m.from-5))/5):hair+(dw-hair)*u}
   if(back&&x>stop){const u=sst((x-stop)/Math.max(1,xe-stop));y=ly+(row-ly)*u;w=goes?dw+(hair-dw)*sst((x-stop)/5):dw+(hair-dw)*u}
   P.push({x,y,w});if(x>=xe)break}
  pts[n]=P;els.push(D.ribbon(P,n,{flat:row!=null?(back?'both':'start'):m.stop!=null?'end':'',cls:o.cls,upright:o.upright}))}
 /* whoever takes the wheel passes over, edged with paper where they cross */
 const ue=[],uo=[],tops=[],overs=[];for(const t of cross){/* who moves into lane 0 at this change, from the keyframes themselves */
  const lnAt=(n,x)=>{let v=null;for(const k of kf[n])if(k[0]<=x)v=k[1];return v},movers=names.filter(n=>{const k=kf[n].find(q=>q[0]===t);return k&&lnAt(n,t-.001)!==k[1]});
  const L0=movers.find(n=>lnAt(n,t)===0)??driverAt(t+.01),w=tw(t),rm=room(t),ew=Math.max(0,Math.min(w*.8,rm-3)),c=mid(t);
  /* every strand that moves is edged with paper where it passes the others; the one moving into lane 0 last, on top.
     o.edges 'top' (design10's project day): only the one taking the wheel is edged and laid again, so the one going
     under stays one piece. The piece laid again always reaches past its paper by a few px: no seam where they meet */
  for(const n of o.edges==='top'?[L0]:[...movers.filter(m=>m!==L0),L0]){const P=pts[n];if(!P)continue;
   const edge=P.filter(q=>q.x>=c-ew&&q.x<=c+ew).map(q=>({...q,w:q.w+2*M.edge*sst(Math.min(1,(ew-Math.abs(q.x-c))/4))})),reach=Math.min(rm,ew+Math.max(0,...edge.map(q=>q.w/2))+2),seg=P.filter(q=>q.x>=c-reach&&q.x<=c+reach);
   if(seg.length<3)continue;if(edge.length>1)(n===L0?tops:ue).push(tag(sv('path',{d:D.ribbonPath(edge,{flat:'both',upright:o.upright})}),null,'tm-s tm-edge'));(n===L0?overs:uo).push(D.ribbon(seg,n,{flat:'both',cls:'tm-over',upright:o.upright}))}}
 /* the paper edges first, then the strands passing over: those moving under the others, then those moving into lane 0 */
 els.push(...ue,...uo,...tops,...overs);
 /* where someone joined: their ring on their lane */
 for(const m of mem)if(m.from>(B.start??-1e9)+.5&&o.rings!==false)els.push(D.ring(m.from,laneY(m.name,m.from+1),m.name,{M,r:o.ring}));
 /* turns: a fine seam across the driving strand where a request went in, only where it lies level at full weight */
 /* the short runs on the band, never thinner than half the band is thick, one after the other */
 const bits=[];for(const[a,b,n]of brief){const g=M.edge,d=driverAt(a),w=Math.max(b-a,BG*.55),lo=Math.max((by[d]?.from??a)+BG*.5,bits.length?bits[bits.length-1].b+2*g+1:-1e9),hi=Math.min(NOW-BG*.5,...hand.filter(t=>t>a).slice(0,1).map(t=>mid(t)-tw(t)-g-1)),x0=Math.min(Math.max(a,lo,...hand.filter(t=>t<=a).slice(-1).map(t=>mid(t)+tw(t)+g+1)),hi-w);if(x0<lo-.5||hand.some(t=>Math.abs(mid(t)-x0-w/2)<w/2+tw(t)))continue;/* clear of the crossings beside it; a band too short to show it on goes without */
  const q=bits[bits.length-1];if(q&&q.n===n&&a-q.b<2*g+3){q.b=Math.max(q.b,x0+w);continue}bits.push({a:x0,b:x0+w,n})}
 for(const q of bits)els.push(...D.bit(q.a,q.b,laneY(driverAt(q.a),(q.a+q.b)/2),BG,q.n,{...o,M}));
 const holds=x=>bits.find(q=>x>=q.a&&x<=q.b)?.n??driverAt(x);
 let last=-1e9;for(const x of B.turns||[]){if(x>=NOW-2||x-last<3.5||bits.some(q=>x>q.a-5&&x<q.b+3))continue;const d=driverAt(x);if(!d||Math.abs(ease(dk[d],x,true)-1)>.02)continue;const yy=laneY(d,x);if(Math.abs(yy-lane(Math.round(ease(kf[d],x))))>.5)continue;els.push(D.turn(x,yy,BG,{M}));last=x}
 return{els:els.filter(Boolean),laneY,width,driverAt,holds,bits,pts,cross:[...cross]}};
/* a short turn at the wheel: a round-ended piece of that person's colour lying on the driver's band (h: its thickness),
   edged with paper */
D.bit=(a,b,y,h,who,o={})=>{const M=o.M||D.M(o.size),g=M.edge,r=(w,t)=>f1(Math.min(w,t)/2),W=b-a;return[
 tag(sv('rect',{x:f1(a-g),y:f1(y-h/2-1),width:f1(W+2*g),height:f1(h+2),rx:r(W+2*g,h+2),style:'fill:var(--bg)'}),null,'tm-s tm-edge'),
 tag(sv('rect',{x:f1(a),y:f1(y-h/2),width:f1(W),height:f1(h),rx:r(W,h),style:`fill:${ink(who,o)}`}),who,'tm-s tm-bit')]};
/* a turn: a fine seam of paper across a driving strand */
D.turn=(x,y,w,o={})=>{const M=o.M||D.M(o.size),r=Math.max(1.5,w/2-M.turn);return sv('line',{x1:f1(x),x2:f1(x),y1:f1(y-r),y2:f1(y+r),class:'tm-turn'})};

/* ---- between strands ---- */
/* WAITS: what waits for you, black, and only that. On the strand where it began to wait: a bar across it, hw (half
   the strand's weight there) plus waitOver above and below */
D.wait=(x,y,o={})=>{const M=o.M||D.M(o.size),hw=o.hw??M.in/2,w=o.w??M.wait;return sv('rect',{x:f1(x-w/2),y:f1(y-hw-M.waitOver),width:w,height:f1(2*hw+2*M.waitOver),rx:w/2,class:'tm-blk'})};
/* beside the words: a black rule on their left, the sentence, the one thing to press (team.js .tm-wait) */
D.waitWords=(text,button)=>h('div',{cls:'tm-wait'},h('p',{},text),button);
/* MESSAGE THREAD, in the sender's colour. From the sender's strand at a = {x, y, hw} to the strand it reached at b: it
   leaves along the edge of the strand, turns once and runs straight up or down to the edge of the other, edged with paper where it crosses others; where it
   was given, a dot of its colour; held for you, it stops short and the black bar of a wait stands across that strand.
   o.level: the project day's form (design10 weave()): it leaves level from a, runs into b level, and ends on o.end:
   'held' (black; o.held a colour: a teammate holds it), 'open' (not yet there: a ring) or 'given' (a dot of its colour on the receiver's strand). Returns {line, end}. */
D.thread=(a,b,who,o={})=>{const M=o.M||D.M(o.size),c=ink(who,o);
 if(o.level){if(o.up)b={...b,x:a.x-(o.end==='given'?3:0)}/* (upright, both ends at one x: threads side by side stay parallel, 1 px apart if they must) */;const dx=Math.max(8,Math.min(Math.max(34,Math.min(120,Math.abs(b.y-a.y)*.62)),/* two ends close together: it leans, and never swings out past either */b.x-a.x>0?(b.x-a.x)*1.5:8)),gx=b.x+(o.end==='held'?2.75:o.end==='open'?4:3),/* held or open: it comes down onto its own mark (the bar, the ring), so the line ends where its mark is, also on a thick band */ty=o.end==='open'?(o.at??b.y)+(b.y>a.y?-4.4:4.4):o.at??b.y,d=`M${f1(a.x)} ${f1(a.y)}`+(o.up?`V${f1(o.at??b.y)}`:o.end==='held'||o.end==='open'?`C${f1(a.x+(gx-a.x)*.62)} ${f1(a.y)} ${f1(gx)} ${f1(ty-(ty-a.y)*.62)} ${f1(gx)} ${f1(ty)}`:o.end==='given'?/* given: it comes down onto the strand and ends on its dot there */`C${f1(a.x+(gx-a.x)*.62)} ${f1(a.y)} ${f1(gx)} ${f1(b.y-(b.y-a.y)*.62)} ${f1(gx)} ${f1(o.at??b.y)}`:`C${f1(a.x+dx*.56)} ${f1(a.y)} ${f1(b.x-dx*.56)} ${f1(b.y)} ${f1(b.x)} ${f1(b.y)}${o.tail?`H${f1(b.x+9)}`:''}`);
  const line=[sv('path',{d,class:'gap'}),tag(sv('path',{d,class:'f',style:`stroke:${c}`}),who)];if(o.free)line.push(D.pin(a.x,a.y,who,{r:4,col:o.col}));
  const end=o.end==='held'?[sv('rect',{x:f1(b.x),y:f1(b.y-11),width:5.5,height:22,rx:2.7,class:'tm-blk',...(typeof o.held==='string'?{style:`fill:${o.held}`}:{})})]:o.end==='open'?[D.ring(b.x+4,b.y,who,{r:4.4,col:o.col})]:o.end==='given'?[tag(sv('circle',{cx:f1(b.x+3),cy:f1(o.at??b.y),r:3.6,class:'tm-dot',style:`fill:${c}`}),who,'tm-dot')]:[];
  return{line,end,d}}
 const down=b.y>a.y,ys=a.y+(down?a.hw:-a.hw),ye=o.held?b.y+(down?-b.hw-7:b.hw+7):b.y+(down?-b.hw:b.hw),sg=down?1:-1,r=Math.max(1,Math.min(b.x-a.x,Math.abs(ye-ys)*.6)),bend=`C${f1(b.x-r*.42)} ${f1(ys)} ${f1(b.x)} ${f1(ys+sg*r*.5)} ${f1(b.x)} ${f1(ys+sg*r*1.2)}V${f1(ye)}`,/* from a wide band there is nothing to turn out of: it stands on the band's edge */d=a.hw>4?`M${f1(b.x)} ${f1(ys)}V${f1(ye)}`:`M${f1(b.x-r)} ${f1(ys)}${bend}`;
 /* (the paper edge starts its own half width clear of the sender's strand, so its round end meets the strand's edge and
    never cuts through a strand thinner than itself, a hair at 400; the thread itself stands on the strand) */
 const dh=`M${f1(b.x)} ${f1(ys+sg*Math.min(r*1.2+2,Math.abs(ye-ys)*.8))}V${f1(ye)}`;
 const line=[sv('path',{d:dh,class:'tm-halo'}),tag(sv('path',{d,class:'tm-msg',style:`stroke:${c}`}),who,'tm-msg')];
 const end=o.held?[D.wait(b.x,b.y,{hw:b.hw,M})]:[tag(sv('circle',{cx:f1(b.x),cy:f1(b.y),r:M.dot,class:'tm-dot',style:`fill:${c}`}),who,'tm-dot')];
 return{line,end,d}};
/* BRANCH: a question's thread in a conversation (threads.js). One path, in the asker's colour and a message thread's
   weight: from the question's dot at a down one stem, and in one soft bend (D.limb) into each answer's dot in ends.
   The dots stand over its ends. w, hgt: the box it is drawn in. */
D.branch=(a,ends,col,w,hgt)=>{const s=D.svg(Math.ceil(w),Math.ceil(hgt)),r1=v=>Math.round(v*10)/10,d=ends.map(e=>D.limb(r1(a.x),r1(a.y),r1(e.y),r1(e.x))).join('');s.append(sv('path',{d,class:'tm-msg',style:`stroke:${col}`}));return s};
/* UNCROSSING (the project day's threads). D.points: a path's points about every `step` px along it (its d: absolute
   M, L, H, V and C, as this file writes them). D.crossings: where polyline B crosses polyline A, as the length along A
   and the angle between them in degrees. D.uncross: where a thread is crossed by one drawn over it, it stops a fixed
   length (o.h px of paper, its round ends outside that) before and after, along its own path: no outline of the upper
   one does the cutting. A cut that would leave less than o.end (14) px of the thread before its end, besides the o.tail (9)
   px that runs along under a strand, is not made: a piece that short would float
   or read as a stub, so there the upper one simply lies over it. ps: the threads' paths, lowest first. */
D.points=(d,step=1)=>{const P=[],re=/([MLHVC])([^MLHVC]*)/g;let x=0,y=0,m;while((m=re.exec(d))){const n=(m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/g)||[]).map(Number),c=m[1];
  if(c==='M'){x=n[0];y=n[1];P.push([x,y])}
  else if(c!=='C'){const nx=c==='V'?x:n[0],ny=c==='H'?y:c==='V'?n[0]:n[1],q=Math.max(1,Math.ceil(Math.hypot(nx-x,ny-y)/step));for(let i=1;i<=q;i++)P.push([x+(nx-x)*i/q,y+(ny-y)*i/q]);x=nx;y=ny}
  else for(let j=0;j+5<n.length;j+=6){const[x1,y1,x2,y2,x3,y3]=n.slice(j,j+6),q=Math.max(2,Math.ceil((Math.hypot(x1-x,y1-y)+Math.hypot(x2-x1,y2-y1)+Math.hypot(x3-x2,y3-y2))/step));
   for(let i=1;i<=q;i++){const t=i/q,u=1-t;P.push([u*u*u*x+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3,u*u*u*y+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3])}x=x3;y=y3}}
 return P};
D.crossings=(A,B)=>{const out=[];let sA=0;for(let i=1;i<A.length;i++){const p=A[i-1],q=A[i],l=Math.hypot(q[0]-p[0],q[1]-p[1]);
  for(let j=1;j<B.length;j++){const r=B[j-1],t=B[j],e=(q[0]-p[0])*(t[1]-r[1])-(q[1]-p[1])*(t[0]-r[0]);if(!e)continue;
   const u=((r[0]-p[0])*(t[1]-r[1])-(r[1]-p[1])*(t[0]-r[0]))/e,v=((r[0]-p[0])*(q[1]-p[1])-(r[1]-p[1])*(q[0]-p[0]))/e;
   if(u>=0&&u<1&&v>=0&&v<1){let g=Math.abs(Math.atan2(q[1]-p[1],q[0]-p[0])-Math.atan2(t[1]-r[1],t[0]-r[0]))%Math.PI;g=Math.min(g,Math.PI-g);out.push({s:sA+u*l,deg:g*180/Math.PI})}}
  sA+=l}return out};
D.uncross=(ps,o={})=>{const w=o.w??3,g=(o.h??5)+w/2,S=ps.map(p=>{const P=D.points(p.getAttribute('d')||'',2);let l=0;for(let i=1;i<P.length;i++)l+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);
  const xs=P.map(q=>q[0]),ys=P.map(q=>q[1]);return{p,P,l,bb:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],at:[]}});
 for(let i=0;i<S.length;i++)for(let j=i+1;j<S.length;j++){const A=S[i],B=S[j];if(A.bb[2]<B.bb[0]||B.bb[2]<A.bb[0]||A.bb[3]<B.bb[1]||B.bb[3]<A.bb[1])continue;for(const c of D.crossings(A.P,B.P))A.at.push(c.s)}
 for(const A of S){A.p.removeAttribute('stroke-dasharray');A.p.removeAttribute('stroke-dashoffset');if(!A.at.length)continue;
  const iv=[];for(const s of A.at.sort((a,b)=>a-b).filter(s=>s-g>=(o.end??14)+(o.tail??9)&&s+g<=A.l-(o.end??14)-(o.tail??9))){const a=Math.max(0,s-g),b=Math.min(A.l,s+g);if(iv.length&&a<=iv[iv.length-1][1]+1)iv[iv.length-1][1]=b;else iv.push([a,b])}
  /* a dash pattern that starts in its gap where a cut reaches the thread's start (it runs on from the offset) */
  const arr=[];let x=0,b0=0;for(const[a,b]of iv){if(a<=.5&&!arr.length&&x===0){b0=x=b;continue}if(a-x<1&&arr.length){arr[arr.length-1]+=b-x}else arr.push(a-x,b-a);x=b}
  if(x<A.l-1)arr.push(A.l-x);else arr.pop();if(!arr.length){A.p.setAttribute('stroke-dasharray','0 1e5');continue}arr.push(1e5);
  A.p.setAttribute('stroke-dasharray',arr.map(v=>+v.toFixed(2)).join(' '));A.p.setAttribute('stroke-dashoffset',+(arr.reduce((p,v)=>p+v,0)-b0).toFixed(2))}
 return S};
/* SHARED-FILE THREAD: one file changed in two sessions. Grey and straight between the two strands at x, from the edge
   of the upper (y1) to the edge of the lower (y2), edged with paper, a knot on each */
D.stitch=(x,y1,y2,o={})=>{const M=o.M||D.M(o.size),d=`M${f1(x)} ${f1(y1)}V${f1(y2)}`;return[sv('path',{d,class:'tm-halo2'}),sv('path',{d,class:'tm-file'}),sv('circle',{cx:f1(x),cy:f1(y1),r:M.knot,class:'tm-knot'}),sv('circle',{cx:f1(x),cy:f1(y2),r:M.knot,class:'tm-knot'})]};
/* its words beside it: the file in mono, ink; under it what joins them, grey (o.one: on one line) */
D.stitchWords=(file,sub,o={})=>h('div',{cls:'tm-fl'+(o.one?' one':'')},h('span',{cls:'mono'},file),sub?h('span',{},sub):null);

/* ---- time ---- */
/* AXIS AND NOW LINE. The hairline at now, from y0 to y1; the fine line between the past days and today */
D.now=(x,y0,y1)=>sv('line',{x1:f1(x),x2:f1(x),y1:f1(y0),y2:f1(y1),class:'tm-now'});
D.gap=(x,y0,y1)=>sv('line',{x1:f1(x),x2:f1(x),y1:f1(y0),y2:f1(y1),class:'tm-gap'});
/* the clock's words in `box` at y: labels [x, text, kind] in the order they matter ('now': now in ink, ending at x
   when kind has 'en'; 'st': starting at x; else centred). A label that would come within 8 px of one placed before
   it is left out; once laid out, an hour that still touches a kept label gives way. */
D.axis=(box,labels,o={})=>{const placed=[],em=o.em||6.9,G=o.gap??6;
 for(const[x,t,cl='']of labels){const e=D.at(h('span',{cls:'tm-t'+(cl?' '+cl:''),/* the hours are for the eye: what happened when is said in words where it is drawn */'aria-hidden':'true'},t),x,o.y||0);box.append(e);/* measured where the box is laid out, else estimated */
  const w=e.offsetWidth||String(t).length*em+2,al=/st/.test(cl)?0:/en/.test(cl)?1:.5,a=x-w*al,b=a+w;if(placed.some(([p,q])=>a<q+G&&b>p-G)){e.remove();continue}placed.push([a,b])}
 requestAnimationFrame(()=>{const keep=[...box.querySelectorAll('.tm-t.st,.tm-t.now')].map(e=>e.getBoundingClientRect());for(const e of box.querySelectorAll('.tm-t')){if(e.matches('.st,.now'))continue;const q=e.getBoundingClientRect();if(keep.some(r=>q.left<r.right+2&&q.right>r.left-2))e.hidden=true}});return box};

/* ---- words at the drawing ---- */
/* NAME AT A STRAND: where a person's strand ends. The name (You for you) large, what is true now grey after it, and
   o.x, a second line, under them. o.on: pressing the name opens the person; o.off: away or out (the name grey);
   o.act: [words, f], one underlined thing to do, at the row's right. Place it with D.at at (nameX, y of the strand). */
D.who=(name,phrase,o={})=>{const you=o.you??(C.me&&name===C.me()),r=h('div',{cls:'tm-r'+(o.off?' off':'')+(o.x?' two':'')+(o.cls?' '+o.cls:''),'data-who':name,/* (it moves as one: kit.js glide) */'data-k':'row:'+name});r.style.setProperty('--who',D.col(name));
 r.append(h('div',{cls:'l1'},h('button',{cls:'nm','data-k':'nm:'+name,on:o.on||null,'aria-expanded':o.open==null?null:String(!!o.open),'aria-label':o.aria||null},you?'You':name),phrase?h('span',{cls:'d'},phrase):null,o.act?h('button',{cls:'tm-do',on:o.act[1],'aria-label':o.act[2]||null},o.act[0]):null));
 if(o.x){const x=h('p',{cls:'x'+(o.xb?' b':'')},o.x);if(o.xl)x.append(' ',D.lnk(o.xl[0],o.xl[1],o.xl[2]?{'aria-label':o.xl[2]}:undefined));r.append(x)}return r};
/* TITLE WITH ITS LINE: a session's name and, after it (o.big: under it, larger), the line of what was asked. On the
   Team drawing it stands just above where its strand begins. o.day: the project day's form (design10): the name, the
   line, and o.meta (where and whose) grey under them, standing over its row (o.late: ending at x, at the row's height). */
D.title=(name,line,o={})=>{
 if(o.day){const b=h('div',{cls:'lb'+(o.late?' late':'')},h('button',{cls:'nm9',on:o.on||null},name),line?h('p',{},line):null,o.meta?h('small',{},...[].concat(o.meta)):null);return b}
 const e=h('button',{cls:'tm-sn'+(o.big?' b':'')+(o.cls?' '+o.cls:''),on:o.on||null,'data-k':o.key||null,'aria-label':o.aria||null},h('b',{},name),line?h('span',{},line):null);if(o.ended)e.dataset.ended='1';return e};

/* ---- motion: once, when it happened; never while idle; none with less motion asked for ---- */
/* a strand that has just come draws itself in (the prototype's drawin, on a stroke) or, for a filled ribbon, comes in
   from its left as a wipe; dots and rings fade in as it reaches them */
D.reveal=(el,o={})=>{if(C.still?.matches||!el)return el;el.style.animationDelay=(o.delay||0)+'ms';if(o.dur)el.style.animationDuration=o.dur+'ms';el.classList.add('hd-in');return el};
}
