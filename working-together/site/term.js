'use strict';
/* The agents' own apps in moment 10 (DESIGN.md): carol in Codex, alice and bob in Claude Code, none on the page.
   ?app=cc|codex|agy&who=&t0=&at=. Rows are built from the real screens captured today (Claude Code 2.1.357 with the
   huddle-together mod, proofs/together/screens; Codex 0.179.0 and the Antigravity CLI 1.6.3, today-others.md), with
   Huddle's lines as the design writes them. What happens, when, and in which words comes from the one list (WORLD.EV). Model names are left out (our files carry none). */
{
const q=new URLSearchParams(window.name),who=q.get('who')||'alice',t0=+q.get('t0')||Date.now(),hold=q.get('at'),m=q.get('m')||'10';
let now=+(hold||0);addEventListener('message',e=>{if(e.source===parent&&typeof e.data==='number'){now=e.data;draw()}});const T=()=>now;
const W=+(q.get('cols')||108);
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const S=(t,c)=>[t,c||''];/* a span */
const row=(...sp)=>sp;
const pad=(r,n=W)=>{const len=r.reduce((a,s)=>a+[...s[0]].length,0);return len<n?[...r,S(' '.repeat(n-len))]:r};
const right=(l,rt,n=W)=>{const a=l.reduce((x,s)=>x+[...s[0]].length,0),b=rt.reduce((x,s)=>x+[...s[0]].length,0);return[...l,S(' '.repeat(Math.max(1,n-a-b))),...rt]};
const rule=n=>row(S('\u2500'.repeat(n||W),'r'));
/* the list: the one event of this moment, when others see it, and the clock as each app writes it */
const N=WORLD.NET,E=(by,act,k=m)=>WORLD.EV.find(e=>e.m===k&&e.by===by&&e.act===act),hm=WORLD.hm,pm=c=>{const h=Math.floor(c/3600);return(h%12||12)+':'+String(Math.floor(c/60)%60).padStart(2,'0')+(h<12?' AM':' PM')};
const typing=(t,e)=>t<e.t?'':e.text.slice(0,Math.floor((t-e.t)*e.cps));
/* the last turn of a session before this moment, as the page showed it */
const last=(s,who,k)=>{const S=WORLD.state(k,1e6,who),T=S.s[s].turns;return T[T.length-1]};
const wrap=(s,n,ind='')=>{const out=[];let cur='';for(const w of s.split(' ')){if((cur+' '+w).trim().length>n){out.push(cur);cur=ind+w}else cur=cur?cur+' '+w:w}if(cur)out.push(cur);return out};
/* a band button: its key first, as DESIGN.md writes it ("1 ok   2 give it to Claude"): a bare digit in an empty prompt presses it */
const btn=(k,l)=>S((k+' '+l).replace(/ /g,'\u00a0'),'b');/* (kept whole on one line when the band wraps) */
/* ---- Claude Code: the header, the conversation, the band, the box, the foot (as captured) ---- */
const ccHead=dir=>[row(S(' \u2590\u259b\u2588\u2588\u2588\u259c\u258c','l'),S('   '),S('Claude Code','b'),S(' v2.1.357','g')),row(S('\u259d\u259c\u2588\u2588\u2588\u2588\u2588\u259b\u2598','l'),S('  '),S('model \u00b7 Claude subscription','g')),row(S('  \u2598\u2598 \u259d\u259d  ','l'),S('  '),S(dir,'g')),row()];
function cc(t,me){const R=[...ccHead('~/code/web')];const band=[];let box='',foot='\u23f8 manual mode on \u00b7 ? for shortcuts',status='',pane=null;
 const other=me==='alice'?'bob':'alice';
 const MSG=E('carol','heads-up').words,B9=last('web-bob','bob','9'),A9=last('web-alice','alice','9');
 /* the conversation: what each did today, as Claude Code shows it */
 if(me==='bob'){R.push(row(S('\u276f ','g'),S(B9.text)),row(),row(S('\u25cf ','w'),S(B9.said)),row(),row(S('\u273b Churned for 4s \u00b7 done '+pm(B9.c),'g')),row())}
 else{R.push(row(S('\u276f ','g'),S('bob wrote this to your Claude; alice gave it to you.')),row(S('  ','g'),S('bob: '+A9.text,'g')),row(),row(S('\u25cf ','w'),S(A9.said)),row(),row(S('\u273b Cooked for 3s \u00b7 done '+pm(A9.c),'g')),row())}
 /* line 1: who is in the project and what they edit, never words */
 let l1=me==='bob'?'alice and carol in web \u00b7 carol edits client.py':'bob and carol in web \u00b7 bob edits retry.py, carol client.py';
 const LK=E('alice','type'),AL=E('alice','asklook'),CD=E('bob','window'),tMsg=E('carol','heads-up').t+N,tOk=E('bob','ok').t,tOkS=tOk+N,tLook=AL.t,tLookB=tLook+N,tShare=CD.t,tCode=CD.t,tCoded=E('bob','share-in-place').t,tPane=tCoded+N,tGive=E('alice','give-heads-up').t,tNoted=E('claude','noted').t;
 if(t>=tMsg){const ans=me==='bob'?t>=tOk:t>=tGive;
  if(!ans)band.push(row(S('carol\u2019s Codex, for carol','y'),S(', to everyone in web: '+MSG+'   '),btn(1,'ok'),S('   '),btn(2,'give it to Claude'),S('   '),btn(3,'mark as decided')));
  else if(me==='bob')band.push(row(S('You answered carol: ok','g')));}
 if(me==='alice'&&t>=tOkS&&t<tGive)band.unshift(row(S('bob answered carol: ok','g')));
 /* alice asks bob to share web-bob */
 if(me==='alice'){if(t>=LK.t&&t<tLook)box=typing(t,LK);
  if(t>=tLook){R.push(row(S('\u276f ','g'),S('/look','hl')),row(S('  \u23bf  ','g'),S('huddle-together: Asked bob to share web-bob with you. Nothing goes to any Claude.')),row());if(t<tPane)l1=`Asked bob to share web-bob, ${hm(AL.c)}. On bob\u2019s computer.`}
  if(t>=tPane){l1='You follow web-bob \u00b7 bob drives';status='huddle-together: you follow web-bob';pane=['web-bob \u00b7 bob\u2019s Claude Code \u00b7 bob drives','','bob \u00b7 '+B9.at,...wrap(B9.text,50).map(x=>['b',x]),'',...wrap(B9.said,50)]}
  if(t>=tGive){R.push(row(S('\u276f ','g'),S('carol wrote this to everyone in web; alice gave it to you.')),row(S('  ','g'),S('carol: '+MSG,'g')),row());
   if(t>=tNoted)R.push(row(S('\u25cf ','w'),S('Noted: get() becomes http_get today and fetch() keeps its signature.')),row(S('  ','w'),S('Nothing in web-alice calls get().')),row(),row(S('\u273b Cooked for 2s \u00b7 done '+pm(E('claude','noted').c),'g')));
   else R.push(row(S('\u273d Working\u2026','l'),S(' (esc to interrupt)','g')));band.unshift(row(S('Given to your Claude. carol sees that you gave it.','g')))}}
 if(me==='bob'){if(t>=tLookB&&t<tShare)band.push(row(S('alice','y'),S(' asks to look at web-bob with you: '+AL.words+'   '),btn(1,'share it'),S('   '),btn(2,'not now')));
  if(t>=tCode&&t<tCoded)band.push(row(S('Huddle\u2019s window asks you: type ','g'),S(CD.code,'b'),S(' there. '+CD.what,'g')));
  if(t>=tCoded){l1='alice is looking at web-bob, from the start';status='huddle-together: alice follows web-bob'}}
 const B=[row(S('huddle ','y'),S(l1)),...band];
 return{rows:R,band:B,box,foot,status,pane}}
/* ---- Codex: the conversation, the box, the footer line that Huddle's MCP server serves (proven today) ---- */
function codex(t){const R=[row(S('>_ ','g'),S('OpenAI Codex','b'),S(' (v0.179.0)','g')),row(),row(S('model:     ','g'),S('model low')),row(S('directory: ','g'),S('~/code/web')),row()];
 const AK=E('carol','type'),ASK=AK.text,tP=E('carol','prompt').t,HU=E('carol','heads-up'),OK=E('bob','ok').t+N,GV=E('alice','give-heads-up').t+N;
 let box='',foot=[S('huddle','bd'),S('  alice, bob online \u00b7 bob edits retry.py too','g')];
 if(t<tP)box=typing(t,AK);
 if(t>=tP){R.push(...wrap(ASK,W-6).map((l,i)=>row(S(i?'  ':'\u203a ','g'),S(l))),row());/* wrapped at a space, as Codex wraps */
  if(t<HU.t)R.push(row(S('\u25e6 ','g'),S('Working','b'),S(' ('+Math.floor(t-tP)+'s \u2022 esc to interrupt)','g')));
  else{R.push(row(S('    \u25b8 ','g'),S('Called huddle.send_message','g')),row(),row(S('\u2022 ','w'),S('Sent to everyone in web: alice and bob. It goes to them, not to their agents.')),row(),row(S('\u25b8 Worked for 2s \u2022 '+pm(HU.c),'g')));
   foot=[S('huddle','bd'),S('  sent to alice, bob (people, not their agents)','g')]}}
 if(t>=OK)foot=[S('huddle','bd'),S('  bob: ok','w'),S(' \u00b7 alice has not answered','g')];
 if(t>=GV)foot=[S('huddle','bd'),S('  bob: ok \u00b7 alice gave it to alice\u2019s Claude','g')];
 return{rows:R,box:box,foot}}
/* ---- moment 1 elsewhere: alice in the Antigravity CLI, bob in Claude Code ---- */
function agy(t){const R=[row(S('> ','g'),S('Read client.py and list who calls fetch().')),rule(60),row(S('● ','w'),S('Explored 1 file (client.py) (ctrl+o to expand)','g')),row(S('  fetch() is called from sync.py (twice) and cli.py, all with the default timeout.')),row()];
 const KN=E('bob','knock'),TY=E('alice','type'),LOOK=TY.text,tKey=E('alice','key').t,tLook=E('alice','look-cmd').t,tDone=E('alice','look').t;let box='',line='huddle: bob online | carol online';
 /* bob's knock is here since KN.t+N, but Antigravity runs its status line only when something changes: a key counts */
 if(t>=tKey)line='huddle: bob asks you to look at web-bob: '+KN.why+' | huddle look bob';
 if(t>=tKey&&t<tLook)box=typing(t,TY);
 if(t>=tLook){R.push(row(S('● ','w'),S(LOOK,'b')),row(S('  ⎿  ','g'),S(t<tDone?'':'You follow web-bob, from the start. Huddle’s page opened at its newest turn.')),row());line=t>=tDone?'huddle: you follow web-bob | bob drives':line}
 return{rows:R,box,foot:[S('esc to cancel','g'),S(' '.repeat(30)),S('auto · model · low · alt+[ agents','g')],line}}
function cc1(t){const Z=last('web-bob','bob','1'),TY=E('bob','type'),KN=E('bob','knock'),tL=E('alice','look').t+N;const R=[...ccHead('~/code/web'),row(S('❯ ','g'),S(Z.text)),row(),row(S('● ','w'),S(Z.said)),row(),row(S('✻ Churned for 3s · done '+pm(Z.c),'g')),row()];
 let box=t<KN.t?typing(t,TY):'',l1=null,status='';
 if(t>=KN.t){R.push(row(S('❯ ','g'),S('/knock','hl')),row(S('  ⎿  ','g'),S('huddle-together: Asked alice to look at web-bob. It shows on alice’s computer; nothing goes to any Claude.')),row());l1=`Asked alice to look at web-bob, ${hm(KN.c)}. On alice’s computer.`}
 if(t>=tL){l1='alice is looking at web-bob, from the start';status='huddle-together: alice follows web-bob'}
 return{rows:R,band:l1?[row(S('huddle ','y'),S(l1))]:[],box,foot:'⏸ manual mode on · ? for shortcuts',status,pane:null}}
/* a row longer than the width wraps at a space, as the terminal does: spans keep their colours */
const wrapRow=(r,n)=>{const ch=[];for(const[s,k]of r)for(const c of [...s])ch.push([c,k]);if(ch.length<=n)return[r];const out=[];let i=0;
 while(i<ch.length){let j=Math.min(ch.length,i+n);if(j<ch.length){let k=j;while(k>i&&ch[k][0]!==' ')k--;if(k>i)j=k}
  const seg=ch.slice(i,j);const rr=[];for(const[c,k]of seg){const l=rr[rr.length-1];if(l&&l[1]===k)l[0]+=c;else rr.push([c,k])}out.push(out.length?[S('  '),...rr]:rr);i=j;while(i<ch.length&&ch[i][0]===' ')i++}
 return out};
/* ---- draw ---- */
const pre=document.getElementById('t');
function draw(){const t=T(),H=Math.floor((innerHeight-20)/17);let L=[];
 if(who==='alice-agy'){const c=agy(t);const top=c.rows.flatMap(r=>wrapRow(r,W-2));const bottom=[rule(),row(S('> ','w'),S(c.box||'')),rule(),row(...c.foot),row(S(c.line,'c'))];L=[...top];while(L.length<H-bottom.length)L.push(row());L=[...L.slice(0,H-bottom.length),...bottom]}
 else if(who==='carol'){const c=codex(t);const top=c.rows.flatMap(r=>wrapRow(r,W-2));const bottom=[row(S('\u203a ','w'),c.box?S(c.box):S('Ask Codex to do anything','g')),rule(),row(S('  '),...c.foot),row(S('  \u2190 for agents \u00b7 ? for shortcuts','g'))];
  L=[...top];while(L.length<H-bottom.length)L.push(row());L=[...L.slice(0,H-bottom.length),...bottom]}
 else{const c=m==='1ag'?cc1(t):cc(t,who);const PW=c.pane?52:0,MW=W-(PW?PW+1:0);
  const bottom=[...c.band.flatMap(r=>wrapRow(r,W-4)),rule(W),row(S('\u276f ','w'),S(c.box||'')),rule(W),...(c.status?[row(S('  \u26a0 '+c.status,'y'))]:[]),row(S('  '+c.foot,'g'))];
  let top=c.rows.flatMap(r=>wrapRow(r,MW-2));const room=H-bottom.length;top=top.length>room?top.slice(top.length-room):top;while(top.length<room)top.push(row());
  if(c.pane){/* the pane docked at the right, as the mod's Pane stood today */const P=[row(S(' '.repeat(PW-1)+'\u2715','g')),...c.pane.map((s,i)=>row(Array.isArray(s)?S(s[1],s[0]):S(s,i===0?'g':i===2?'y':'')))];
   top=top.map((r,i)=>{const cut=[];let n=0;for(const[s,k]of r){const ch=[...s];if(n+ch.length<=MW){cut.push([s,k]);n+=ch.length}else{cut.push([ch.slice(0,MW-n).join(''),k]);n=MW;break}}return[...pad(cut,MW),S('\u2502','r'),...(P[i]||[])]});
   for(let i=0;i<c.band.length;i++){/* the band runs under the pane's column too */}}
  L=[...top,...bottom]}
 /* the corner under a command is one cell wide, as in a terminal, whichever face draws it */const cell=s=>esc(s).replace(/\u23bf/g,'<i>\u23bf</i>');pre.innerHTML=L.map(r=>r.map(([s,k])=>k?`<span class="${k}">${cell(s)}</span>`:cell(s)).join('')).join('\n')}
document.fonts.ready.then(()=>{draw();if(hold==null)setInterval(draw,100)});
}
