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
D.bad=t=>h('p',{cls:'bad',role:'alert'},t);
/* a choice inside a sentence: the chosen words underlined; pressing them shows the others in place */
/* A choice inside a sentence. Open, it stays open when the screen is drawn again (news from Huddle can come at any
   time), until the person chooses. */
let pickOpen=null,pickBack=null;
D.pick=(val,opts,onPick,label)=>{const s=h('span',{cls:'pk9'}),key=label||opts.map(o=>Array.isArray(o)?o[1]:o).join('|');const b=h('button',{cls:'pick','aria-expanded':'false','aria-label':label?`${label}: ${val}. Change`:null,'data-k':'pick:'+key},val);
 const open=focus=>{pickOpen=key;const g=h('span',{cls:'opts9',role:'group','aria-label':label||'Choose'},opts.map(o=>{const v=Array.isArray(o)?o[0]:o,t=Array.isArray(o)?o[1]:o;return h('button',{'aria-pressed':String(v===val||t===val),'data-k':`pick:${key}:${t}`,on:()=>{pickOpen=null;pickBack={key,at:Date.now()};if(onPick)onPick(v,t);else{b.textContent=t;s.replaceChildren(b);b.focus()}}},t)}));
  /* arrows move between the choices; Escape closes them and keeps what was chosen */
  g.addEventListener('keydown',e=>{const L=[...g.children],i=L.indexOf(document.activeElement);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();L[(i+(e.key==='ArrowDown'?1:L.length-1))%L.length]?.focus()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();pickOpen=null;pickBack={key,at:Date.now()};s.replaceChildren(b);b.focus()}});
  s.replaceChildren(g);if(focus)g.querySelector('[aria-pressed=true]')?.focus()||g.firstChild?.focus()};
 b.onclick=()=>open(true);s.append(b);
 /* chosen, and drawn again: the keyboard goes back to the words that now say the choice */
 if(pickBack?.key===key&&Date.now()-pickBack.at<2000){pickBack=null;requestAnimationFrame(()=>{if(b.isConnected)b.focus()})}
 /* drawn again while open: open again, and keep the focus in it if the old one had it */
 if(pickOpen===key)queueMicrotask(()=>open(!document.activeElement||document.activeElement===document.body));
 return s};
/* a number inside a sentence, saved when it changes */
D.num=(val,label,onSave,o={})=>{const i=h('input',{cls:'num9'+(o.wide?' w':''),value:String(val),inputmode:'numeric','aria-label':label,'data-k':'num:'+label});
 i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')i.blur()};i.onchange=()=>{const v=parseInt(i.value,10);if(!Number.isFinite(v)||(o.min!=null&&v<o.min)||(o.max!=null&&v>o.max)){i.value=String(val);C.say(`Between ${o.min} and ${o.max}.`);return}onSave(v)};return i};
/* a field, typed where its words will live */
D.field=(cls,label,o={})=>{const i=h('input',{cls:'f9 '+cls,'aria-label':label,placeholder:o.placeholder||null,spellcheck:'false',autocomplete:'off',maxlength:o.max||200,'data-k':'f:'+label});i.value=o.value||'';i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&o.enter){e.preventDefault();o.enter()}};if(o.input)i.oninput=()=>o.input(i.value);return i};
/* the code for Huddle's window, shown where it was asked for */
D.wcode=(code,what,hide)=>h('div',{cls:'wc',role:'status'},h('strong',{cls:'mono','aria-label':'Code '+String(code).split('').join(' ')},code),h('p',{},h('b',{},'Type this code into the window Huddle opened.'),' ',what,' ',hide?D.lnk('Hide the code',hide):null));
/* are you sure: for what cannot be undone */
D.sure=(q,more,yes,doIt,keep,onKeep)=>h('div',{cls:'sure',role:'group','aria-label':q},h('p',{},h('b',{},q),more?' '+more:''),h('div',{cls:'row9 r0'},D.btn(yes,doIt),D.btn(keep,onKeep,'k o')));

/* Ask Huddle for something. Its answer: words, a window code (shown under `key`), a restart, or a refusal. Returns
   {ok, said, confirm, restart, error, why}. */
D.ask=async(key,p)=>{try{const r=await p;if(r.confirm){C.showCode(key,r.confirm,r.said);return{ok:true,confirm:r.confirm,...r}}
 if(r.restart){HUD.screens.stopped?.restart(r.restart);return{ok:true,...r}}if(r.said)C.say(r.said);return{ok:true,...r}}
 catch(e){C.say(e.message);return{ok:false,error:e.message,why:e.why||null,answer:e.data||null}}};
/* Huddle's window: whatever gives rights or changes what reaches this computer is confirmed there, by the person at
   this computer. Where it cannot open (a server, a workspace with no screen), the screen says so once, before anything
   is started (winNote), and each action that needs it says so in the same words, and cannot be pressed (win). */
const WIN=()=>HUD.state?.window&&HUD.state.window.ok===false?HUD.state.window:null;
D.winNote=()=>{const w=WIN();if(!w)return null;return h('div',{cls:'nw9',role:'note',id:'nw9'},h('p',{},h('b',{},'Huddle cannot open its window on this computer.'),' ',String(w.why||'').replace(/^Huddle cannot open its window on this computer:\s*/,'').split(/(?<=\.)\s+/).filter(x=>!/`/.test(x)).join(' ').replace(/^./,c=>c.toUpperCase())),h('p',{},'Some changes are confirmed only in that window, by whoever is at this computer: giving rights, comparing words, connecting agents. They are marked \u201cNeeds Huddle\u2019s window\u201d and cannot be made from this page here. Everything else works.'))};
D.win=b=>{if(!WIN())return b;b.disabled=true;b.setAttribute('aria-describedby','nw9');b.classList.add('nwb');return h('span',{cls:'nw9b'},b,h('small',{},'Needs Huddle\u2019s window'))};
D.code=key=>C.CODES.get(key)||null;
D.hide=key=>{C.CODES.delete(key);C.redraw()};

/* draw a screen into #p9, keeping focus and what was typed on the control that had it */
D.mount=(...nodes)=>{const root=C.$('#p9'),a=document.activeElement,k=a?.dataset?.k,sel=a&&'selectionStart' in a?[a.selectionStart,a.selectionEnd]:null;
 root.replaceChildren(...nodes.flat(9).filter(Boolean));if(k){const n=root.querySelector(`[data-k="${CSS.escape(k)}"]`);if(n){n.focus({preventScroll:true});if(sel&&n.setSelectionRange)try{n.setSelectionRange(...sel)}catch(e){}}}};
D.width=()=>C.$('#scroll').clientWidth;
D.narrow=()=>D.width()<900;

/* ---------- strands ---------- */
/* o.dash is a dasharray (dotted threads: waiting, not yet in) or a person's pattern from D.dash: {on,off} in strand
   widths. A person's pattern must never look dotted, because dotted means waiting: dashes with square ends, each at
   least twice as long as the strand is wide. */
D.fibre=(d,col,w,o={})=>{const pat=o.dash&&typeof o.dash==='object'?o.dash:null,dash=pat?`${+(w*pat.on).toFixed(1)} ${+(w*pat.off).toFixed(1)}`:o.dash;
 const p=sv('path',{d,style:`fill:none;stroke-linecap:${pat?'butt':'round'};stroke-linejoin:round;stroke:${col};stroke-width:${w}${dash?';stroke-dasharray:'+dash:''}${o.op?';opacity:'+o.op:''}`});if(o.cls)p.setAttribute('class',o.cls);if(o.who)p.dataset.who=o.who;if(pat)p.dataset.pat=pat.on;return p};
D.halo=(d,w,skip=0)=>sv('path',{d,style:`fill:none;stroke-linecap:round;stroke:var(--bg);stroke-width:${w}${skip?`;stroke-dasharray:0 ${skip} 99999`:''}`});
D.ring=(x,y,col,r=4.4)=>sv('circle',{cx:x,cy:y,r,style:`fill:var(--bg);stroke:${col};stroke-width:2.2`});
D.curve=(x1,y1,x2,y2,f=.58)=>{const dx=(x2-x1)*f;return`M${x1} ${y1}C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}`};
/* a strand draws itself once, when something happened; never while idle, never with reduced motion */
D.drawIn=p=>{if(C.still.matches)return p;requestAnimationFrame(()=>{const L=p.getTotalLength();p.style.setProperty('--len',L);p.classList.add('drawin')});return p};
D.svg=(w,hgt,label)=>sv('svg',{width:w,height:hgt,'aria-hidden':'true',class:'s9'});
D.at=(e,x,y,o={})=>{e.style.position='absolute';if(x!=null)e.style.left=x+'px';if(y!=null)e.style.top=y+'px';if(o.w!=null)e.style.width=o.w+'px';if(o.right!=null)e.style.right=o.right+'px';return e};

/* ---------- people's colours ----------
   Eight colours, light and dark (page.css --p0 to --p7). In the Team drawing each strand lies next to the ones above and
   below it and branches off the one that let it in: those are its neighbours. Each person gets the colour furthest from
   their neighbours' in every way it can be seen (light and dark, and as people with protanopia, deuteranopia or
   tritanopia see it, after Machado, Oliveira and Fernandes 2009). Where even the best colour stays close to a
   neighbour's, the strand also gets a pattern of its own: a second cue beside colour. */
const PAL={light:['#2350ff','#ff5a1f','#00a878','#8a35f0','#e0308a','#0a8fb8','#b07d00','#5f7d14'],dark:['#6d8dff','#ff7a47','#2cc896','#b68cff','#ff77b7','#41c3ea','#e6b43a','#9fc24a']};
const CVD={protan:[[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]],deutan:[[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.01182,.04294,.968881]],tritan:[[1.255528,-.076749,-.178779],[-.078411,.930809,.147602],[.004733,.691367,.3039]]};
const lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4,rgb=x=>[1,3,5].map(i=>lin(parseInt(x.slice(i,i+2),16)/255));
const mul=(m,v)=>m?m.map(r=>Math.min(1,Math.max(0,r[0]*v[0]+r[1]*v[1]+r[2]*v[2]))):v;
const lab=([r,g,b])=>{const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]};
/* the smallest distance between two of the colours, in OKLab x 100, over light and dark and the three kinds of vision */
const DIST=[...Array(8)].map((_,i)=>[...Array(8)].map((_,j)=>{let m=1e9;for(const t of['light','dark'])for(const k of[null,'protan','deutan','tritan']){const a=lab(mul(CVD[k],rgb(PAL[t][i]))),b=lab(mul(CVD[k],rgb(PAL[t][j])));m=Math.min(m,100*Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]))}return m}));
D.NEAR=10;/* closer than this, two strands side by side need a second cue */
D.PATTERNS=[null,{on:6,off:.8},{on:2.2,off:.8}];/* solid, long dashes, short dashes (in strand widths) */
D.dist=(i,j)=>DIST[i][j];
/* order: names top to bottom as drawn; parent: name -> who let them in. Returns name -> {c, pat} */
/* In tree order: each person gets the colour farthest from the two people drawn just before and from whoever let
   them in, as long as it is far enough (24, a choice); among colours far enough, the one used least, so all eight are
   used. A neighbour still closer than NEAR gets a pattern the close neighbour does not have. */
D.assign=(order,parent={},fixed={})=>{const out={},used=Array(8).fill(0);
 order.forEach((n,i)=>{const nb=[order[i-1],order[i-2],parent[n]].filter(x=>x&&out[x]);
  let best=fixed[n]??null;if(best==null){let score=-1e9;for(let c=0;c<8;c++){const m=nb.length?Math.min(...nb.map(x=>DIST[c][out[x].c]+(x===order[i-1]?0:4))):99;const s=Math.min(m,24)-used[c]*6-(m<D.NEAR+1?100:0);if(s>score){score=s;best=c}}}
  used[best]++;let pat=0;const close=[order[i-1],parent[n]].filter(x=>x&&out[x]&&DIST[best][out[x].c]<D.NEAR);if(close.length){const taken=new Set(close.map(x=>out[x].pat));pat=[1,2,0].find(p=>!taken.has(p))}
  out[n]={c:best,pat}});return out};
D.LOOK={};
/* Each person's one colour, the same on every screen and on every teammate's page: given in the order people joined the
   team (the signed member list, the same on every computer), each far from the two who joined before and from whoever
   let them in. Someone joining later never changes an earlier person's colour; someone taken out keeps theirs. */
D.TEAM={};
D.teamColours=people=>{const ps=[...people].sort((a,b)=>(a.joined||0)-(b.joined||0)||(a.name<b.name?-1:1));const by={};for(const p of ps)if(p.by)by[p.name]=p.by;
 const L=D.assign(ps.map(p=>p.name),by),out={};for(const[n,v]of Object.entries(L))out[n]=v.c;return out};
/* the team is read (start.js, team.js): every screen takes its colours from here */
D.setTeam=people=>{D.TEAM=D.teamColours(people);for(const[n,c]of Object.entries(D.TEAM))if(!D.LOOK[n]||D.LOOK[n].c!==c)D.LOOK[n]={c,pat:D.LOOK[n]?.pat||0};HUD.nav?.colours({...D.TEAM})};
D.col=n=>D.LOOK[n]?`var(--p${D.LOOK[n].c})`:D.TEAM[n]!=null?`var(--p${D.TEAM[n]})`:C.col(n);
D.dash=n=>D.PATTERNS[D.LOOK[n]?.pat||0];
/* a short sample of a person's strand, for lists: colour and pattern */
D.swatch=(n,w=26)=>{const s=D.svg(w,10);s.append(D.fibre(`M3 5H${w-3}`,D.col(n),5,{dash:D.dash(n),who:n}));return s};

/* ---------- time ---------- */
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
D.day=ms=>{const d=new Date(ms);return d.getDate()+' '+MON[d.getMonth()]};
D.today=ms=>{const d=new Date(ms),t=new Date();return d.toDateString()===t.toDateString()};
D.when=ms=>D.today(ms)?C.hm(ms):D.day(ms);
D.agentList=a=>C.list(a);
}
