'use strict';
/* Plays one moment: each person's screen is a frame, and all of them are sent the same time ten times a second. */
{
const $=i=>document.getElementById(i),A=WORLD.moments;
const TAB={'1':'Come and look','2':'Follow and point','3':'Write together','4':'Suggest','5':'Hand over','6':'Claude asks alice','7':'Messages','8':'Approve','8b':'Approve for bob','9':'Leave, return, end','10':'Three terminals','1ag':'Antigravity'};
const SAY={
'1':'bob asks alice to look at a session. alice sees one black question with the reason, and one press brings alice in.',
'2':'alice follows bob\u2019s session and points at a line; bob sees where alice points.',
'3':'Both write at once. alice\u2019s words show to bob as alice writes them; alice sees that bob writes, not what. Each can hide or show their words.',
'4':'alice suggests, bob sends it or sets it aside, and alice always learns which.',
'5':'bob hands control to alice, alice drives, bob takes it back at any time.',
'6':'bob\u2019s Claude puts a question to alice, the person, not to alice\u2019s Claude, and the answer goes back to it.',
'7':'A message goes to a person or to their Claude, and the answer returns to where it was asked.',
'8':'Claude wants to run something risky. alice gives an opinion; bob decides.',
'8b':'bob has let alice approve commands in this session, so alice answers and bob can still deny.',
'9':'alice leaves, comes back to a short account of what was missed, and keeps what they saw after bob ends it.',
'10':'Nobody has Huddle\u2019s page open: two are in Claude Code and one is in Codex. Everything arrives in the terminal they already use.',
'1ag':'The same request to look, from Claude Code to someone in the Antigravity command line.'};
let m='1',w=innerWidth<760?400:1440,th=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light',t=0,on=!matchMedia('(prefers-reduced-motion:reduce)').matches,last=performance.now(),frames=[];
const len=()=>A[m].length||40;
function fit(){const M=A[m],fw=M.w||w,fh=M.h||900,n=frames.length,room=Math.min(document.documentElement.clientWidth,1900)-40;
 let cols=n;while(cols>1&&(room-18*(cols-1))/cols<(M.w?420:fw===400?300:520))cols--;
 const cw=Math.min(fw,(room-18*(cols-1))/cols),k=cw/fw;$('stage').style.gridTemplateColumns=`repeat(${cols},${cw}px)`;
 for(const f of frames){f.width=fw;f.height=fh;f.style.transform=`scale(${k})`;f.parentNode.style.height=fh*k+'px'}}
function send(){for(const f of frames)f.contentWindow?.postMessage(t,'*');$('at').value=t;$('clock').textContent=t.toFixed(1)+' of '+len()+' s'}
function mark(){for(const b of document.querySelectorAll('[data-m]'))b.setAttribute('aria-pressed',b.dataset.m===m);for(const b of document.querySelectorAll('[data-w]'))b.setAttribute('aria-pressed',+b.dataset.w===w);for(const b of document.querySelectorAll('[data-t]'))b.setAttribute('aria-pressed',b.dataset.t===th);$('play').textContent=on?'Pause':'Play';$('wide').hidden=$('tone').hidden=!!A[m].w}
function open(k,keep){m=k;if(!keep)t=0;const M=A[m];document.documentElement.dataset.theme=th;$('h').textContent=M.title;$('say').textContent=SAY[m]||'';$('at').max=len();frames=[];$('stage').textContent='';
 for(const who of Object.keys(M.people)){const box=document.createElement('div'),cap=document.createElement('p'),fr=document.createElement('div'),f=document.createElement('iframe');cap.className='cap';cap.textContent=M.people[who];fr.className='fr';
  f.name=new URLSearchParams({m,who,theme:th,at:t}).toString();f.title=M.people[who];f.onload=send;f.src=M.screen?.[who]||'screen.html';fr.append(f);box.append(cap,fr);$('stage').append(box);frames.push(f)}
 fit();mark();send()}
for(const k of['1','2','3','4','5','6','7','8','8b','9','10','1ag'])if(A[k]){const b=document.createElement('button');b.dataset.m=k;b.textContent=TAB[k];b.onclick=()=>{open(k);history.replaceState(null,'','#m'+k)};$('nav').append(b)}
$('wide').onclick=e=>{if(e.target.dataset.w){w=+e.target.dataset.w;open(m,true)}};
$('tone').onclick=e=>{if(e.target.dataset.t){th=e.target.dataset.t;open(m,true)}};
$('play').onclick=()=>{on=!on;if(on&&t>=len())t=0;mark()};
$('at').oninput=e=>{on=false;t=+e.target.value;mark();send()};
setInterval(()=>{const n=performance.now(),d=(n-last)/1000;last=n;if(!on)return;t+=Math.min(d,.5);if(t>=len()){t=len();on=false;mark()}send()},100);
addEventListener('resize',fit);
const go=()=>{const k=location.hash.slice(2);return A[k]&&location.hash[1]==='m'?k:'1'};addEventListener('hashchange',()=>open(go()));open(go());
}
