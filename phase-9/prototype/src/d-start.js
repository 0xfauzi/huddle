/* =================================================================== START: a strand that has not met anyone yet */
const HEAD={
 first:['Nobody else is here yet.','Huddle lets your team\u2019s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.'],
 left:['You left acme.','This computer is on its own again. alice-studio is still in acme. Start a new team, or join one.'],
 'start-name':['Name the team.','Teammates see the name. This computer is the first in it.'],
 'start-relay':['How acme connects.','Most computers reach each other directly. When two cannot, a relay carries their traffic; it sees which computers connect and when, never what they say. Huddle uses no public relay: acme stays on computers you choose.'],
 'start-working':['Starting acme.','Making the team on this computer.'],
 'start-restart':['Huddle is starting again.','It restarts once to join the network as acme. This page comes back by itself.'],
 'start-fail':['Huddle did not come back.','acme was made before Huddle stopped. Open Huddle from Applications and this page comes back. If it does not open, the message it shows says what is wrong.'],
 'start-done':['acme has started.','Connect your agents, then send the link to the people you work with.'],
 'agents-done':['Claude Code is connected.','Codex needs one step in Codex. Then send the link.'],
 'join-paste':['Join a team.','Paste the link someone sent you, or four words from a teammate or from your other computer.'],
 'join-read':['The link is for acme.','It names three computers in acme to ask. Who is in acme shows once you are in.'],
 'join-joining':['Joining acme.','Asking the computers on the link to let eli-laptop in.'],
 'join-done':['You are in acme.','alice-laptop let you in. Nothing is shared yet: a project decides who sees whose sessions.'],
 'join-bad':['That is not a team link.','A team link starts with hd1-. Four words look like plum-tiger-lake-orbit.'],
 'join-old':['That link was replaced.','Someone in acme made a newer link. This one no longer lets anyone in.'],
 'join-used':['Those words were used.','Four words let in one computer, once, within 24 hours.'],
 'join-taken':['acme has an eli already.','Names in a team are unique. Pick another, or join as the eli you already are.'],
 'join-other':['This computer is in northwind.','A computer is in one team at a time.'],
 'join-offline':['No one in acme answered.','Huddle asked the three computers the link names. None answered: they may be asleep or offline.'],
 second:['Add this computer to acme.','Type the four words your other computer showed. This computer joins as you, not as a new person.'],
 'second-done':['This computer is in acme.','It is one of alice\u2019s computers. alice-laptop let it in, so your projects count it as yours.']};
for(const x of['pc','own','ok','bad','none'])HEAD['start-relay-'+x]=HEAD['start-relay'];
HEAD['start-words']=HEAD['agents-code']=HEAD['start-done'];HEAD['join-agents']=HEAD['join-compare']=HEAD['join-done'];HEAD['second-agents']=HEAD['second-done'];

function start(){
 const k=K,narrow=innerWidth<900;
 const join=/^(join|second)/.test(k),second=/^second/.test(k),left=k==='left';
 const you=join&&!second?'eli':'alice',col=C(you);
 const st=h('section',{id:'start',cls:/^(start-done|start-words|agents|join-(done|agents|compare|joining)|second-(done|agents))/.test(k)?'tight':''});root.append(st);
 st.append(h('p',{cls:'mark'},'Huddle',h('span',{},second?'On a new computer, alice-studio-2':join?'On this computer, eli-laptop':'On this computer, alice-laptop')));
 const L=HEAD[k]||HEAD.first;
 st.append(h('h1',{cls:'lede'},L[0]),h('p',{cls:'lede2'},L[1]));
 const dw=h('div',{id:'sdraw'});st.append(dw);
 const W=root.clientWidth-(narrow?32:56);
 const svg=sv('svg',{width:W,height:440,'aria-hidden':'true'});dw.append(svg);
 const B=[],F=[];
 if(/^(start-done|start-words|agents)/.test(k))startDone(k,dw,svg,B,F,W,narrow,col);
 else if(/^(join-(joining|done|agents|compare)|second-(done|agents))/.test(k))joinIn(k,dw,svg,B,F,W,narrow,col,second);
 else{
  const sp=narrow&&/^start-(name|relay|working|restart|fail)/.test(k),ch=narrow&&(k==='first'||left)||sp,y0=narrow?(join?110:200):150,fx=sp?W*.3:ch?W*.2:narrow?W*.08:W*.34,ex=sp?W*.42:ch?W*.4:narrow?W*.2:W*.47,yu=y0-(narrow?70:100),yd=y0+(narrow?70:100);
  /* who you are: typed where your name will stand */
  dw.append(h('div',{cls:'me9 on9',css:`left:0;top:${y0-42}px;width:${Math.min(fx-30,320)}px;--mine:${col}`},h('input',{cls:'f9 mid','aria-label':'Your name',value:you}),h('span',{cls:'cap'},second?'Your name in acme. This computer joins as you.':'Your name. Teammates see it.')));
  if(left){for(const[i,p]of['bob','carol','dana','eli'].entries())B.push(fibre(`M0 ${y0-60+i*14}H${fx*.5}`,C(p),3,{op:.25}));B.push(fibre(curve(0,y0-74,fx*.55,y0)+`H${fx}`,col,8))}
  const choose=k==='first'||left,startPath=/^start-(name|relay|working|restart|fail)/.test(k),relay=/^start-relay/.test(k);
  if(!left)B.push(fibre(`M2 ${y0}H${fx}`,col,8));
  const up=`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yu} ${ex} ${yu}`,dn=`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yd} ${ex} ${yd}`;
  if(choose){B.push(fibre(up,'var(--bar)',1.5),fibre(dn,'var(--bar)',1.5));
   const fu=h('button',{cls:'fork',css:`left:${ex+22}px;top:${yu}px;transform:translateY(-50%)`,on:()=>go('start-name')},h('b',{},'Start a team'),h('span',{},'and send the link'));
   const fd=h('button',{cls:'fork',css:`left:${ex+22}px;top:${yd}px;transform:translateY(-50%)`,on:()=>go('join-paste')},h('b',{},'Join a team'),h('span',{},'with a link, or four words'));
   const pu=B[B.length-2],pd=B[B.length-1];
   const hov=(b,p)=>{b.onmouseenter=b.onfocus=()=>{p.style.stroke=col;p.style.strokeWidth=5};b.onmouseleave=b.onblur=()=>{p.style.stroke='var(--bar)';p.style.strokeWidth=1.5}};hov(fu,pu);hov(fd,pd);
   dw.append(fu,fd)}
  if(startPath){
   const cut=k==='start-restart'||k==='start-fail';
   if(k==='start-name')dw.append(h('button',{cls:'lnk',css:`position:absolute;left:${ex+22}px;top:${yd-10}px`,on:()=>go('join-paste')},'Join a team instead'));
   if(cut){/* Huddle stopped to start again: the strand is cut; it waits for the other end to come back */
    const xc=ex-34;B.push(fibre(`M${fx} ${y0}C${fx+60} ${y0} ${xc-70} ${yu} ${xc} ${yu}`,col,8));B.push(sv('path',{d:`M${xc+7} ${yu-11}V${yu+11}`,style:`stroke:${col};stroke-width:2.5`}));
    if(k==='start-fail')B.push(fibre(`M${xc+22} ${yu}H${ex+4}`,'var(--life)',1.5));else{const r=ring(ex+2,yu,col,6);r.classList.add('wait9');F.push(r)}}
   else B.push(fibre(up+`H${ex+4}`,col,8));
   B.push(fibre(dn,'var(--life)',1.5));
   const f=h('div',{cls:'step9',css:`left:${ex+28}px;top:${yu-36}px;width:min(520px,${W-ex-40}px);--mine:${col}`});
   f.append(h('input',{cls:'f9 big','aria-label':'Team name',placeholder:'Team name',value:k==='start-name'?'':'acme'}));
   if(k==='start-name')f.append(h('div',{cls:'row9'},btn('Next',()=>go('start-relay'))));
   if(relay){const ch={'start-relay-pc':'pc','start-relay-own':'own','start-relay-ok':'own','start-relay-bad':'own','start-relay-none':'none'}[k]||null;
    const rb=h('div',{css:narrow?`position:absolute;left:0;top:${yd+40}px;width:${W}px`:'margin-top:20px'},relayAsk({ctx:'start',q:'When two of acme\u2019s computers cannot reach each other directly:',lead:narrow?0:62,choice:ch,test:k==='start-relay-ok'?'ok':k==='start-relay-bad'?'bad':null,onPick:x=>go('start-relay-'+x),onTest:r=>go('start-relay-'+r),done:()=>go('start-working')}));if(narrow)dw.append(rb);else f.append(rb);
    dw.style.minHeight=narrow?'900px':'700px';
    f.style.width=`min(640px,${W-ex-40}px)`;
    /* the team's strand bends down into the three ways, measured after layout so the joint is exact */
    if(!narrow)setTimeout(()=>{const a=dw.querySelector('.ra9 svg');if(!a)return;const r=a.getBoundingClientRect(),d=dw.getBoundingClientRect(),ox=r.left-d.left+5,oy=r.top-d.top+a.querySelector('path').getPointAtLength(0).y;
     svg.insertBefore(fibre(`M${ex+4} ${yu}Q${ox} ${yu} ${ox} ${yu+29}V${oy}`,col,3),svg.firstChild)},40)}
   if(k==='start-working'){f.append(h('div',{cls:'row9'},btn('Starting acme',null,'k idle')));setTimeout(()=>{if(K==='start-working')go('start-restart')},1800)}
   if(k==='start-restart')f.append(h('p',{cls:'cap',css:'margin-top:14px'},'Looking for Huddle every second.'),proto('Huddle is back',()=>go('start-done')),' ',proto('it did not come back',()=>go('start-fail')));
   if(k==='start-fail')f.append(h('div',{cls:'row9'},btn('Try again',()=>go('start-restart'),'k o'),lnk('Open the health check',()=>go('health-problems'))));
   dw.append(f)}
  if(join)joinField(k,dw,B,F,{W,y0,fx,ex,yd,col,narrow,second});
 }
 svg.append(...B,...F);
}

/* the first run after starting: each agent found here is a fibre that would join this computer's strand in acme.
   Not yet connected: a hair. Connected: ink, drawn in. Not finished (Codex): ink that stops short with an open ring.
   Left out: no fibre at all. The link waits on a hair that leaves your strand for someone new. */
function startDone(k,dw,svg,B,F,W,narrow,col){
 const done=k==='agents-done',code=k==='agents-code';
 const AG=[{n:'Claude Code',files:'~/.claude/settings.json and ~/.claude.json',on:1},{n:'Codex',files:'~/.codex/config.toml and hooks.json',on:1},{n:'Gemini CLI',files:'~/.gemini/settings.json',on:0}];
 const pitch=narrow?78:70,xj=narrow?W*.95:W*.44,xlW=narrow?W*.7:420;let yS=AG.length*pitch+(narrow?70:90);
 const lay=()=>{
  [...dw.children].forEach(c=>c!==svg&&c.remove());B.length=0;F.length=0;svg.replaceChildren();
  let yy=18;const later=[];
  AG.forEach((a,i)=>{
   const y=yy;
   const nb=h(done||code?'div':'button',{cls:'agp'+(a.on?'':' out'),css:`left:0;top:${y-16}px;width:${xlW}px`,'aria-pressed':done||code?null:String(!!a.on),on:done||code?null:()=>{a.on=!a.on;lay()}},
    h('b',{},a.n),h('span',{},a.on?(done&&a.n==='Codex'?'One step left: in Codex, type /hooks and trust Huddle\u2019s two entries.':done?'Connected. Restart its open sessions.':a.files):(done?'Left out. Connect it later from This computer.':code?'Left out.':'Left out. Press to include.')));
   if(done&&a.n==='Codex')nb.classList.add('w');
   dw.append(nb);yy+=Math.max(pitch,nb.offsetHeight+22);
   if(!a.on)return;
   later.push(()=>{
   const x0=nb.querySelector('b').offsetWidth+18,xl=narrow?W*.76:Math.max(x0+40,Math.min(xlW+20,xj-160));
   const d=`M${x0} ${y}H${xl}`+curve(xl,y,xj,yS,.6).replace(/^M[^C]*/,'');
   if(done&&a.n==='Codex'){const xe=xj-60,ye=yS-30,p=`M${x0} ${y}H${xl}C${xl+(xe-xl)*.6} ${y} ${xe-50} ${ye} ${xe} ${ye}`;B.push(halo(p,7,20),fibre(p,col,3));F.push(ring(xe+2,ye,col,5))}
   else if(done){const p=fibre(d,col,4);B.push(halo(d,8,20),p);drawIn(p)}
   else B.push(halo(d,5,20),fibre(d,code?col:'var(--bar)',code?1.6:1.4));
   });
  });
  /* connect: just above where the agents join (narrow: under the agents, left of their fibres) */
  const cz=h('div',{cls:'cz',css:narrow?`left:0;top:${yy}px;width:${W*.74}px`:`left:${xj+34}px;top:0;width:${Math.min(560,W-xj-40)}px`});dw.append(cz);
  const n=AG.filter(a=>a.on).map(a=>a.n);
  if(done)cz.append(h('div',{cls:'row9',css:'margin-top:0'},btn('Open the team',()=>go('team-first'),'k o'),lnk('Make a project',()=>go('proj-none'))));
  else if(code)cz.append(wcode('M4PN','It lists the same files. Nothing is written until you confirm there.',()=>go('start-done'),()=>go('agents-done')));
  else cz.append(h('div',{cls:'row9',css:'margin-top:0'},btn(n.length?'Connect '+n.join(' and '):'Connect nothing yet',()=>go('agents-code'))),h('p',{cls:'say m',css:'margin-top:12px'},'Huddle also starts in the background when you log in: ',pick('yes',['yes','no']),'.'));
  if(narrow)yS=yy+cz.offsetHeight+70;else cz.style.top=(yS-26-cz.offsetHeight)+'px';
  later.forEach(f=>f());
  /* this computer's strand, in acme since 14:18 */
  B.push(fibre(`M6 ${yS}H${W-4}`,col,6));F.push(sv('circle',{cx:6,cy:yS,r:5,style:`fill:${col}`}));
  dw.append(h('div',{cls:'pn',css:`left:0;top:${yS-22}px`},'acme ',h('span',{},'since 14:18, alice-laptop')));
  /* someone new: a hair from your strand, ending in an open ring where the next person comes in */
  const x1=narrow?W*.06:W*.06,xr=narrow?W*.16:W*.14,yN=yS+(narrow?70:96);
  const hp=`M${x1} ${yS}C${x1+40} ${yS} ${xr-50} ${yN} ${xr-6} ${yN}`;B.push(halo(hp,6,14),fibre(hp,'var(--dot)',1.5));F.push(ring(xr,yN,'var(--dot)'));
  const lk=h('div',{cls:'lk9',css:narrow?`left:${xr+16}px;top:${yN-15}px;width:${W-xr-16}px`:`left:${xr+22}px;top:${yN-15}px;width:${Math.min(760,W-xr-30)}px`});dw.append(lk);
  lk.append(h('b',{cls:'nmn'},'Someone new'));
  if(k==='start-words')lk.append(h('p',{cls:'code9b w',css:'margin:8px 0'},'plum-tiger-lake-orbit'),say('Give these to one person. They work once, within 24 hours, while this computer is online.','m'),h('div',{cls:'row9'},btn('Copy the words',e=>{e.target.textContent='Copied'},'k o'),lnk('The link instead',()=>go('start-done'))));
  else lk.append(h('p',{cls:'link9 one',title:LINK},shortL(LINK)),h('div',{cls:'row9'},btn('Copy the link',e=>{e.target.textContent='Copied'},done?'k':'k o'),lnk('Four words for one person instead',()=>go('start-words'))),say('Anyone with it can join acme, so send it privately.','m'));
  const Hh=Math.max(yN+lk.offsetHeight+30,yS+60);svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';
  svg.append(...B,...F);
 };
 lay();
}

/* in acme: what Huddle knows of a team the moment you are in it. Each computer is a fibre from the day it joined acme
   (who let whom in is signed, with a time); a person's fibres meet at the name. A computer that is offline ends in an
   open ring at the time it was last seen, then a grey hair. Your strand comes in now, touching the computer that let
   you in. Nothing about sessions: no project is shared yet. */
function joinIn(k,dw,svg,B,F,W,narrow,col,second){
 if(k==='join-joining')return joinGoing(k,dw,svg,B,F,W,narrow,col,second);
 const tiny=innerWidth<560,me=second?'alice':'eli';
 const nameW=tiny?110:narrow?190:Math.min(420,W*.3),nameX=W-nameW,nowX=nameX-(narrow?26:44),meetX=nameX-(narrow?10:16);
 const TW=tiny?60:narrow?100:150,tx0=nowX-TW,XD=d=>8+d/DAYS*(tx0-8-(narrow?12:22)),XT=t=>tx0+(mins(t)-8*60)/((mins(NOWT)-8*60))*TW;
 const ppl=PPL.filter(p=>second||p.n!=='eli').map(p=>({...p,pcs:p.pcs.map(q=>({...q}))}));
 const P=narrow?58:66,y0=narrow?100:104;const Y={};
 /* you: under the person whose computer let you in (alice) */
 const order=second?['alice','bob','carol','dana','eli']:['alice','eli','bob','carol','dana'];
 order.forEach((n,i)=>Y[n]=y0+i*P);
 const Hh=y0+(order.length-1)*P+(narrow?40:30);
 /* the clock: from the day acme started to now */
 const ax=h('div',{cls:'tm-axis'});dw.append(ax);
 const lab=(x,t,c='')=>ax.append(h('span',{cls:'tm-t '+c,css:`left:${x}px`},t));
 lab(XD(0),day(0),'st');const xa0=nowX-(narrow?110:200);for(const d of[14,28,42])if(XD(d)>70&&XD(d)<xa0-160)lab(XD(d),day(d));if(!tiny)lab(tx0,'Today','st');lab(nowX,NOWT,'now');B.push(sv('line',{x1:tx0-(narrow?6:11),x2:tx0-(narrow?6:11),y1:26,y2:0,class:'tm-gap'}));
 B.push(sv('line',{x1:nowX,x2:nowX,y1:26,y2:Hh,class:'tm-now'}),sv('line',{x1:tx0-(narrow?6:11),x2:tx0-(narrow?6:11),y1:26,y2:Hh,class:'tm-gap'}));
 const gM=sv('g',{}),gT=sv('g',{});
 for(const p of ppl){const y=Y[p.n],n=p.pcs.length,isMe=p.n===me;
  p.pcs.forEach((q,j)=>{const off=(j-(n-1)/2)*(narrow?5:6),yy=y+off,xs=XD(q.from);
   const xl=q.on?null:XT(q.since);const xe=xl??nowX;
   const dpath=`M${xs} ${yy}H${xe-(q.on?0:5)}`;gM.append(fibre(dpath,C(p.n),isMe||!second?2.6:2.2,{op:second&&!isMe?.45:null}));
   if(!q.on){gM.append(fibre(`M${xl+5} ${yy}H${nowX}`,'var(--life)',1.25));gT.append(ring(xl,yy,C(p.n),3.6))}
   gT.append(sv('circle',{cx:xs,cy:yy,r:2.6,style:`fill:${C(p.n)}`}));
   const m=`M${nowX} ${yy}C${nowX+(meetX-nowX)*.5} ${yy} ${nowX+(meetX-nowX)*.5} ${y} ${meetX} ${y}`;gM.append(fibre(m,q.on?C(p.n):'var(--life)',q.on?2.6:1.25,{op:second&&!isMe?.45:null}));
  });
 }
 /* you, now: from above, touching the computer that let you in, then settling on your row */
 const ya=Y.alice+(-(PPL[0].pcs.length-1)/2)*(narrow?5:6);
 const yr=second?Y.alice+((PPL[0].pcs.length)/2)*(narrow?5:6)+3:Y.eli,xt=nowX-(narrow?20:34),xa=tx0+(narrow?4:10);
 const d=`M${xa} ${y0-50}C${xa+70} ${y0-50} ${xt-40} ${ya} ${xt} ${ya}C${xt+14} ${ya} ${xt+8} ${yr} ${nowX} ${yr}C${nowX+(meetX-nowX)*.5} ${yr} ${nowX+(meetX-nowX)*.5} ${second?Y.alice:yr} ${meetX} ${second?Y.alice:yr}`;
 const pYou=fibre(d,col,3.4);gM.append(halo(d,8,30),pYou);drawIn(pYou);
 gT.append(sv('circle',{cx:xt,cy:ya,r:3.2,style:`fill:var(--bg);stroke:${col};stroke-width:2`}));
 B.push(gM,gT);
 gT.append(sv('circle',{cx:xa,cy:y0-50,r:3.2,style:`fill:${col}`}));
 dw.append(h('span',{cls:'jn-t',css:`left:${xa-12}px;top:${y0-60}px;transform:translateX(-100%)`},second?'alice-studio-2':'eli-laptop',narrow?null:h('span',{},' let in by alice-laptop at '+NOWT)));
 /* the names */
 const say={alice:second?['You','3 computers, 1 away']:['alice','2 computers, 1 away'],bob:['bob','2 computers, both here'],carol:['carol','here'],dana:['dana','away since 11:40'],eli:second?['eli','here']:['You','eli-laptop, in since '+NOWT]};
 if(tiny)Object.assign(say,{alice:[say.alice[0],second?'3 computers':'2 computers'],bob:['bob','2 computers'],eli:[say.eli[0],second?'here':'just now']});
 for(const n of order){const[a,b]=say[n];const off=/away since/.test(b);
  dw.append(h('div',{cls:'jn-r'+(n===me?' me':'')+(off?' off':''),css:`left:${nameX}px;top:${Y[n]}px;width:${nameW}px;--who:${C(n)}`},h('b',{},a),h('span',{},b)))}
 /* what comes next: under the drawing, from your row's side */
 const nz=h('div',{cls:'cz jn-next',css:`left:${narrow?0:nameX}px;top:${Hh+26}px;width:${narrow?W:nameW}px`});dw.append(nz);
 if(second){
  if(k==='second-agents')nz.append(wcode('J3WD','It connects Claude Code, found on this computer: ~/.claude/settings.json and ~/.claude.json.',()=>go('second-done'),()=>go('team')));
  else nz.append(h('p',{cls:'say'},'Claude Code was found here.'),h('div',{cls:'row9'},btn('Connect Claude Code',()=>go('second-agents')),lnk('Open the team',()=>go('team'))));
 }else if(k==='join-agents')nz.append(wcode('K2PD','It connects Claude Code, found on this computer: ~/.claude/settings.json and ~/.claude.json.',()=>go('join-done'),()=>go('join-done')));
 else if(k!=='join-compare')nz.append(h('div',{cls:'row9',css:'margin-top:0'},btn('Connect your agents',()=>go('join-agents')),btn('Compare words with alice',()=>go('join-compare'),'k o')),h('p',{cls:'say m',css:'margin-top:12px'},'Claude Code was found on this computer. Ask alice, bob or dana to add you to a project. ',lnk('Open the team',()=>go('team'))));
 /* the key, where the drawing leaves room: lower left */
 const key=h('p',{cls:'say m jn-key',css:`left:0;top:${Hh+26}px;width:${narrow?W:Math.min(560,nameX-60)}px`},'Each line is a computer, from the day it joined acme. Lines end at the name of the person they belong to. An open ring is the last time an offline computer was seen.');
 if(!narrow)dw.append(key);
 if(k==='join-compare'){
  const cw=h('div',{cls:'jn-cmp',css:`left:0;top:${Hh+26}px;width:${narrow?W:nameX-60}px`},h('p',{cls:'say',css:'font-weight:600'},'Compare words with alice, by voice or in person.'),h('div',{cls:'words'},WORDS.map((w,i)=>h('span',{},h('i',{},String(i+1)),w))),
   h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},'eli-laptop ',h('code',{},KEYS['eli-laptop']))),h('div',{},h('span',{},'alice\u2019s'),h('span',{},'alice-laptop ',h('code',{},KEYS['alice-laptop']),h('br'),'alice-studio ',h('code',{},KEYS['alice-studio'])))),
   h('div',{cls:'row9'},btn('They all match',e=>{e.target.parentNode.replaceWith(wcode('6NVA','The window shows the words and computers again.',()=>go('join-compare'),()=>go('join-done')))}),btn('They do not',e=>{e.target.parentNode.after(h('div',{cls:'sure'},h('p',{},'Then someone may be in acme as alice, or as you. Tell alice another way, and give no one access until you know.')))},'k o'),lnk('Later',()=>go('join-done'))));
  key.remove();dw.append(cw);cw.dataset.scrollto=1;
 }
 requestAnimationFrame(()=>{const bot=Math.max(...[...dw.children].filter(c=>c!==svg).map(c=>c.offsetTop+c.offsetHeight));svg.setAttribute('height',Hh+10);dw.style.minHeight=(bot+30)+'px'});
}
/* joining: your strand goes into the team, through the computer that let it in */
/* joining: the strand goes towards the computers the link names; who is in acme is not known yet */
function joinGoing(k,dw,svg,B,F,W,narrow,col,second){
 const joining=k==='join-joining';
 const bx=narrow?W*.36:W*.5,by=narrow?120:96,xm=bx+(W-bx)*(narrow?.2:.16),row=22;
 const team=joining?[null,'_',null,null]:second?['alice','_','bob','carol','dana','eli']:['alice','_','bob','carol','dana'];
 /* the team: alice at the top, because alice-laptop let you in; your slot just under it */
 team.forEach((p,i)=>{const y=by+i*row;if(p==='_')return;
  B.push(fibre(`M${bx} ${y}H${W-4}`,p?C(p):'var(--bar)',p===ME&&!second?5:p?4:3,{op:second&&p!==ME?.4:null}));
  if(p)dw.append(h('div',{cls:'pn',css:`right:${W-bx+12}px;top:${y}px`},p))});
 if(joining)dw.append(h('div',{cls:'pn',css:`left:${bx}px;top:${by-34}px`},'acme ',h('span',{},'3 computers on the link')));
 /* your strand, from above, touching the inviter's strand and running on beside it */
 const y0=by-64,ye=by+row,sx=narrow?W*.12:W*.3;
 const d=`M2 ${y0}H${sx}C${sx+(xm-sx)*.6} ${y0} ${xm-50} ${by} ${xm} ${by+3}C${xm+30} ${by+5} ${xm+30} ${ye} ${xm+70} ${ye}H${W-4}`;
 const p=fibre(d,col,second?4.5:5);B.push(halo(d,10,60),p);if(joining)drawIn(p);
 dw.append(h('div',{cls:'pn',css:`right:${W-bx+12}px;top:${ye}px`},second?'alice-studio-2':'eli ',second?null:h('span',{},'you')));
 if(joining){setTimeout(()=>{if(K==='join-joining')go('join-done')},2600);const Hh=by+5*row+40;svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';return}
 /* what comes next, on your strand */
 const nz=h('div',{cls:'cz',css:`left:${narrow?0:bx}px;top:${by+team.length*row+24}px;width:${narrow?W:Math.min(720,W-bx)}px`});dw.append(nz);
 if(second){
  if(k==='second-agents')nz.append(wcode('J3WD','It connects Claude Code, found on this computer: ~/.claude/settings.json and ~/.claude.json.',()=>go('second-done'),()=>go('team')));
  else nz.append(h('p',{cls:'say'},'Agents found here: Claude Code.'),h('div',{cls:'row9'},btn('Connect Claude Code',()=>go('second-agents')),lnk('Open the team',()=>go('team'))));
 }else if(k==='join-agents')nz.append(wcode('K2PD','It connects Claude Code, found on this computer: ~/.claude/settings.json and ~/.claude.json.',()=>go('join-done'),()=>go('join-done')));
 else if(k==='join-compare'){
  nz.append(h('p',{cls:'say',css:'font-weight:600'},'Compare words with alice, by voice or in person.'),h('div',{cls:'words'},WORDS.map((w,i)=>h('span',{},h('i',{},String(i+1)),w))),
   h('div',{cls:'keys9'},h('div',{},h('span',{},'Yours'),h('span',{},'eli-laptop ',h('code',{},KEYS['eli-laptop']))),h('div',{},h('span',{},'alice\u2019s'),h('span',{},'alice-laptop ',h('code',{},KEYS['alice-laptop']),h('br'),'alice-studio ',h('code',{},KEYS['alice-studio'])))),
   h('div',{cls:'row9'},btn('They all match',e=>{e.target.parentNode.replaceWith(wcode('6NVA','The window shows the words and computers again.',()=>go('join-compare'),()=>go('join-done')))}),btn('They do not',e=>{e.target.parentNode.after(h('div',{cls:'sure'},h('p',{},'Then someone may be in acme as alice, or as you. Tell alice another way, and give no one access until you know.')))},'k o'),lnk('Later',()=>go('join-done'))));
 }else nz.append(h('div',{cls:'row9',css:'margin-top:0'},btn('Connect your agents',()=>go('join-agents')),btn('Compare words with alice',()=>go('join-compare'),'k o'),lnk('Open the team',()=>go('team'))),h('p',{cls:'say m',css:'margin-top:12px'},'Claude Code was found on this computer. Ask alice, bob or dana to add you to a project.'));
 const Hh=by+team.length*row+(k==='join-compare'?360:140);svg.setAttribute('height',Hh);dw.style.minHeight=Hh+'px';
 if(k==='join-compare')nz.dataset.scrollto=1;
}

/* the field where the link is put, and what the link says before joining */
function joinField(k,dw,B,F,o){
 const{W,y0,fx,ex,yd,col,narrow,second}=o;
 const read=/^(join-read|join-taken|join-offline)/.test(k),off=k==='join-offline';
 const fieldTop=narrow?y0+44:yd+24,bx=narrow?56:W*.56,by=narrow?fieldTop+430:y0-40;
 if(narrow){B.push(fibre(`M2 ${y0}H${W*.62}`,col,8));F.push(ring(W*.62+8,y0,col,5.5))}else{B.push(fibre(`M${fx} ${y0}C${fx+60} ${y0} ${ex-70} ${yd} ${ex} ${yd}H${bx-70}`,col,8));F.push(ring(bx-62,yd,col,5.5))}
 if(read){/* only what the link holds: the team's name and up to three computers, unnamed */
  dw.append(h('div',{cls:'team9',css:`left:${narrow?0:bx}px;top:${by-(narrow?110:130)}px`},h('div',{cls:'nmb'},'acme'),h('small',{},off?'None of the three computers on the link answered.':'Three computers on the link. Their people show once you are in.')));
  [0,1,2].forEach(i=>{const y=by+i*22;B.push(fibre(`M${bx} ${y}H${W-(off?22:4)}`,off?'var(--life)':'var(--dot)',off?1.5:3));if(off)F.push(ring(W-14,y,'var(--dot)'))});
  if(!off){const y=by+3*22;B.push(fibre(`M${bx} ${y}H${W-4}`,col,1.5));dw.append(h('div',{cls:'pn',css:`right:${W-bx+12}px;top:${y}px`},h('span',{},'you?')))}
 }
 const f=h('div',{cls:'step9',css:`left:0;top:${fieldTop}px;width:min(630px,${narrow?W:bx-40}px);--mine:${col}`});dw.append(f);
 const val={'join-paste':'','join-bad':'https://acme.slack.com/archives/C04/p1766','join-old':LINK2,'join-used':'plum-tiger-lake-orbit',second:'maple-river-cloud-seven'}[k]??LINK;
 f.append(h('input',{cls:'f9 code','aria-label':'Team link or four words',placeholder:'hd1-\u2026 or four words',value:val}));
 const name=v=>h('div',{css:'margin-top:26px'},h('input',{cls:'f9 mid','aria-label':'Your name',value:v}),h('span',{cls:'cap',css:'margin-top:6px'},'Your name in acme.'));
 if(k==='join-paste')f.append(proto('paste a link',()=>go('join-read')));
 if(k==='join-read')f.append(h('p',{cls:'say',css:'margin-top:18px'},'You join as eli, with this computer, eli-laptop. Joining shows you to everyone in acme and them to you. Nothing else is shared until a project includes you.'),h('div',{cls:'row9'},btn('Join acme as eli',()=>go('join-joining')),lnk('Not now',()=>go('first')),proto('nobody answers',()=>go('join-offline')),proto('name taken',()=>go('join-taken'))));
 if(k==='join-bad')f.append(h('p',{cls:'bad'},'This looks like a chat link.'),say('Open the message it came from and copy the hd1- link inside it.','m'));
 if(k==='join-old')f.append(h('p',{cls:'bad'},'Ask the person who sent it for the new link.'));
 if(k==='join-used')f.append(h('p',{cls:'bad'},'These were used, or their 24 hours are over.'),say('Ask the person who gave them to you for new ones.','m'));
 if(k==='join-taken')f.append(say('If that eli is you on another computer, use four words from that computer instead of the link.','m'),name('eli-r'),h('div',{cls:'row9'},btn('Join acme as eli-r',()=>go('join-joining'))));
 if(k==='join-other')f.append(h('p',{cls:'bad'},'Leave northwind to join acme?'),say('Joining acme takes this computer out of northwind: northwind\u2019s people stop seeing it, and you leave its projects.','m'),h('div',{cls:'row9'},btn('Leave northwind and join acme',()=>go('join-joining')),btn('Stay in northwind',()=>go('first'),'k o')));
 if(k==='join-offline')f.append(say('Ask the person who sent the link to open Huddle on their computer, or for a new link made while they are online. Then try again.','m'),h('div',{cls:'row9'},btn('Try again',()=>go('join-joining'),'k o')),h('p',{cls:'cap',css:'margin-top:10px'},'Tried at 14:21.'));
 if(k==='second')f.append(h('p',{cls:'say',css:'margin-top:18px'},'They let this computer into acme as alice, as one more of your computers.'),h('div',{css:'margin-top:22px;--mine:'+col},h('input',{cls:'f9 mid','aria-label':'This computer\u2019s name',value:'alice-studio-2'}),h('span',{cls:'cap',css:'margin-top:6px'},'This computer\u2019s name in acme.')),h('div',{cls:'row9'},btn('Join as alice',()=>go('second-done'))));
 const need=Math.max(fieldTop+(narrow?380:320),by+120);dw.style.minHeight=need+'px';dw.querySelector('svg').setAttribute('height',need);
}
