'use strict';
/* Pointing at a line, and following a person's view (docs/page.md, "Pointing" and "Following"; DESIGN of working
   together, moment 2; src/daemon/point.rs).
   - In a session one is in with others, a line of Claude's answer in the Turn or File view takes "Point here" under the
     pointer; pressed, the line is marked in one's colour and a field asks why ("Say why (bob sees it)"), then Point.
     The others see the line marked in the pointer's colour where they look at it, a thin stroke from the pointer's
     strand down to that turn ending in an open ring, and in the session's column, behind a rule of the pointer's
     colour: "alice points at retry.py, line 11, in Claude's answer", the line, the words, Put in my prompt, Open the
     turn. It fades when the next turn ends. Put in my prompt only fills the box: nothing reaches the agent unless a
     person sends it.
   - Follow: at a person's strand, on hover, "Follow". The page then goes where theirs goes (session, turn, file) until
     one scrolls or clicks oneself; "Stop" ends it. The person followed reads who follows them at their own strand.
   Words from teammates are text, never markup. An older Huddle: nothing of this is drawn. */
{
const C=HUD.core,A=HUD.api,h=(...a)=>C.h(...a),sv=(...a)=>C.sv(...a);
const me=()=>C.me();
/* (docs/look.md) an action is the kit's icon with its word, never an underlined word; one that goes to a place stays a link */
const ICON9=t=>/^Open |^and \d|^and [a-z]+ more/.test(t)?null:/^Take (it )?back|^Clear point|^Withdraw/.test(t)?'back':/^Not now|^Do not send|^Decline/.test(t)?'no':/^Stop/.test(t)?'stop':/^Follow/.test(t)?'see':/^Done/.test(t)?'ok':/^Hide/.test(t)?'off':/^End/.test(t)?'end':/^Copy/.test(t)?'copy':/^Let .*see/.test(t)?'see':/^Let /.test(t)?'hand':/join|^Join/.test(t)?'into':/^Host/.test(t)?'start':/^(?:Write|Edit) alone/.test(t)?'pen':/^(?:Write|Edit) together/.test(t)?'team':/^Write unseen/.test(t)?'off':/^(?:Show|Share)/.test(t)?'see':/^Cancel/.test(t)?'x':null;
const kl9=(pre,t,on,o={})=>{const i=typeof t==='string'?ICON9(t):null;if(!i)return null;const b=HUD.kit.act(i,t,on,{key:pre+':'+(o['aria-label']||t),label:o['aria-label'],more:o['aria-expanded']});for(const k of ['id','title'])if(o[k])b[k]=o[k];return b};
const lnk=(t,on,o={})=>kl9('pt',t,on,o)||h('button',{cls:'lnk',on,...o},t);
const btn=(t,on,c='k o s',o={})=>h('button',{cls:c,on,...o},t);
const say=(t,ink)=>h('p',{cls:'say9'+(ink?' ink':'')},t);
const Q=t=>'\u201c'+t+'\u201d';
const and=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
const P={sid:null,read:null,form:null,words:'',put:new Set,faded:null,follow:{following:null,where:null,followers:[]},note:null,busy:false,mine:null,here:'',navAt:0,gone:false};
HUD.point=P;
const get=session=>A.pointGet(session),post=b=>A.point(b);

/* ---- what Huddle says ---- */
async function read(sid){if(P.gone)return;try{const d=await get(sid||'');if(sid&&sid!==P.sid)return;
  const was=P.read?.points?.find(p=>p.who===me());const now=d.points?.find(p=>p.who===me());
  /* my point went, and not because I took it back: it faded with the turn */if(was&&!now&&P.mine===was.id)P.faded={line:was.line,file:was.file,at:Date.now(),host:d.host||P.read?.host};
  P.mine=now?.id||null;P.read=d;P.follow=d.follow||P.follow;C.redraw()}catch(e){if(e.why==='missing')P.gone=true}}
P.got=m=>{if(m.follow){if(m.where&&P.follow.following&&m.who===P.follow.following){P.follow.where=m.where;go(m.where)}read(P.sid);return}if(m.session&&m.session===P.sid)read(P.sid)};

/* ---- following: go where they are ---- */
function go(w){if(!w||!w.can){C.redraw();return}P.navAt=Date.now();const X=HUD.pointCtx;if(!X)return;
 if(w.session!==HUD.nav.shown()){HUD.nav.session(w.session,w.level!=='session'&&w.turn?w.turn:null);setTimeout(()=>{P.navAt=Date.now();X.go(w.level,w.turn,w.file)},400);return}
 X.go(w.level,w.turn,w.file)}
async function follow(who){P.note=null;try{const r=await post({op:'follow',who});if(!r.ok)P.note=r.words;else if(!who)P.note=r.words;P.follow.following=r.ok&&who?who:null;P.follow.where=null}catch(e){P.note='Huddle isn\u2019t responding.'}read(P.sid)}
/* one's own scroll, click or key ends following (not the page moving by itself) */
const mine9=e=>e.isTrusted&&P.follow.following&&Date.now()-P.navAt>600&&!e.target?.closest?.('.pf9');
for(const k of['wheel','pointerdown'])addEventListener(k,e=>{if(mine9(e))follow('')},{passive:true,capture:true});
addEventListener('keydown',e=>{if(mine9(e)&&/^(Arrow|Page|Home|End|Tab| )/.test(e.key))follow('')},{capture:true});
/* while someone follows this page, where it is goes to their computers (only what they may see is passed on, point.rs) */
function here(){if(!P.follow.followers?.length)return;const X=HUD.pointCtx;const w=X?X.here():{sid:null};const v=w.sid?{op:'here',session:w.sid,level:w.level,turn:w.ms||0,file:w.file||''}:{op:'here',session:''};const k=JSON.stringify(v);if(k===P.here)return;P.here=k;post(v).catch(()=>{P.here=''})}
setInterval(here,700);

/* ---- the lines of Claude's answer ---- */
const NUM=/^\s*(\d{1,7})(?:\t| {1,8}|:|\u2502)(.*)$/;
function fileOf(pre){/* the file the code shows: the last path-like name in code before it, in the same answer */let e=pre.previousElementSibling;while(e){const cs=[...e.querySelectorAll?.('code')||[]].reverse();for(const c of cs){const t=c.textContent.trim();if(/^[\w./-]{1,160}\.\w{1,8}$/.test(t))return t}e=e.previousElementSibling}return''}
function lines(pre){if(pre.dataset.pt)return[...pre.querySelectorAll(':scope>.pl9')];const raw=pre.textContent.replace(/\n$/,'').split('\n');if(raw.length>2000)return[];pre.dataset.pt='1';pre.textContent='';
 /* a listing with its own line numbers, one after the other: they stand back, as on File */const nums=raw.map(l=>+(l.match(/^\s*(\d+)/)||[])[1]),listed=raw.length>1&&nums.every((n,j)=>n===nums[0]+j);
 return raw.map((l,j)=>{const m=l.match(NUM),k=listed?l.match(/^\s*\d+/)[0]:'',e=h('span',{cls:'pl9'},...(k?[h('span',{cls:'ln9n'},k),l.slice(k.length)]:[l||'\u200b']));e.dataset.j=j;e.dataset.n=m?m[1]:String(j+1);e.dataset.t=m?m[2]:l;pre.append(e);return e})}
const turnOf=(S,el)=>{const c=el.closest('.c[data-t]');return c?S.turns.find(t=>String(t.id)===c.dataset.t):null};
const fileIn=(S,f)=>f&&(S.files||[]).find(x=>x===f||x.endsWith('/'+f));
const near=(t,ms)=>t&&ms&&Math.abs(t.ms-ms)<2000;
const others=S=>[...(S.people||[])].filter(p=>p!==me());
const sees=S=>{const o=others(S);return o.length?and(o):'the others'};
/* "bob sees it", "bob and carol see it" */
const seeIt=S=>`${sees(S)} ${others(S).length===1?'sees':'see'} it`;
let hovBtn=null;
function decorate(S){const map=document.querySelector('#map');if(!map||!S)return;const lv=map.classList.contains('turn')?'turn':map.classList.contains('file')?'file':'session';
 const pts=(P.read?.in&&P.read.points)||[],can=P.read?.in&&others(S).length>0&&(lv==='turn'||lv==='file');
 for(const pre of map.querySelectorAll('.c[data-t] .said pre.cb')){const t=turnOf(S,pre);if(!t)continue;const ls=lines(pre);if(!ls.length)continue;
  for(const p of pts.filter(p=>p.place==='answer'&&near(t,p.turn))){const e=ls.find(l=>l.dataset.t.trim()===p.text.trim()&&(l.dataset.n===String(p.line)))||ls.find(l=>l.dataset.t.trim()===p.text.trim());if(!e)continue;e.classList.add('pt9');e.style.setProperty('--who',C.col(p.who));
   if(p.who===me()&&(lv==='turn'||lv==='file'))e.after(h('span',{cls:'say9 pw9'},`Pointing at line ${p.line}: ${Q(p.words||p.text.trim())}. ${seeIt(S)}; fades when the next turn ends.`,' ',lnk('Clear point',unpoint)))}
  const f=P.form;if(f&&near(t,f.turn)&&f.sid===S.sid){const e=ls[f.j];if(e){e.classList.add('pt9');e.style.setProperty('--who',C.col(me()));const inp=h('input',{cls:'fl9 pi9',type:'text',maxlength:'200',placeholder:`Add a note (${seeIt(S)})`,'aria-label':`Why you\u2019re pointing at line ${f.n}`});inp.value=P.words;inp.oninput=()=>{P.words=inp.value;b.classList.toggle('idle',!inp.value.trim())};inp.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();point()}if(ev.key==='Escape'){P.form=null;P.words='';C.redraw()}};
    const b=btn('Point',point,'k s'+(P.words.trim()?'':' idle'));const w=h('span',{cls:'pwy9 pf9'},inp,b,lnk('Cancel',()=>{P.form=null;P.words='';C.redraw()}));w.style.setProperty('--who',C.col(me()));e.after(w);requestAnimationFrame(()=>{if(inp.isConnected&&document.activeElement!==inp)inp.focus({preventScroll:true})})}}
  if(can&&!pre.dataset.pw){pre.dataset.pw='1';pre.addEventListener('mouseover',ev=>{const l=ev.target.closest?.('.pl9');if(!l||P.form||l.classList.contains('pt9')||l.classList.contains('hov9'))return;hover(S,pre,l)});pre.addEventListener('mouseleave',()=>{P.hov=null;hovBtn?.remove();pre.querySelector('.hov9')?.classList.remove('hov9')})}
  /* a drawing again under the pointer keeps the line it is on */if(can&&P.hov&&!P.form&&near(t,P.hov.turn)&&ls[P.hov.j]&&!ls[P.hov.j].classList.contains('pt9'))hover(S,pre,ls[P.hov.j])}
 /* a point at a line of a file (/point retry.py:11): marked on File's rows of that file, by line number */
 if(lv==='file'){const fn=HUD.pointCtx?.here?.().file;for(const p of pts.filter(p=>p.place==='file'&&p.file&&fn&&(fn===p.file||fn.endsWith('/'+p.file))))for(const r of map.querySelectorAll('.ln:not(.gap):not(.del)')){if(r.querySelector(':scope>.n')?.textContent===String(p.line)){r.classList.add('pt9');r.style.setProperty('--who',C.col(p.who))}}}
 ends(S)}
function hover(S,pre,l){pre.querySelector('.hov9')?.classList.remove('hov9');{const t=turnOf(S,pre);P.hov=t?{turn:t.ms,j:+l.dataset.j}:null}l.classList.add('hov9');hovBtn?.remove();
 hovBtn=h('button',{cls:'w lnk pf9',type:'button',on:ev=>{ev.stopPropagation();const t=turnOf(S,pre);if(!t)return;P.form={sid:S.sid,turn:t.ms,j:+l.dataset.j,n:+l.dataset.n,text:l.dataset.t,file:fileOf(pre)};P.words='';P.hov=null;hovBtn?.remove();/* this turn is the one chosen now: the next one does not take its place */HUD.pointCtx?.keep?.(t.ms);C.redraw()}},'Point here');l.append(hovBtn)}
async function point(){const f=P.form;if(!f||P.busy)return;if(!P.words.trim()){document.querySelector('.pi9')?.focus();return}P.busy=true;
 try{const r=await post({op:'point',session:f.sid,place:'answer',file:f.file,line:f.n,text:f.text,turn:f.turn,words:P.words.trim()});if(r.ok){P.form=null;P.words='';P.mine=r.id;P.faded=null;P.note=r.old?.length?`${and(r.old)}\u2019s Huddle version is too old to see points.`:null}else P.note=r.words}catch(e){P.note='Huddle isn\u2019t responding.'}
 P.busy=false;read(P.sid)}
async function unpoint(){P.mine=null;try{await post({op:'unpoint',session:P.sid})}catch(e){}read(P.sid)}

/* ---- at each person's strand: Follow, and who follows whom ---- */
/* only someone who is in the session now: not one who left, is not reached or was taken out */
const inIt=(S,p)=>S.info?.people?S.info.people.some(x=>x.name===p&&x.connected!==false):!!S.people?.includes(p);
function ends(S){const F=P.follow,fo=F.following,fs=F.followers||[];if(!P.read)return;
 for(const e of document.querySelectorAll('#ends .end[data-p]')){const p=e.dataset.p;e.querySelector('.pfw9')?.remove();
  /* a phrase that starts with a comma goes inside the row's last word, so the row's gap does not part it from the comma */
  const at=x=>{const w=[...e.querySelectorAll(':scope>span:not(.pfw9)')].pop()||e.querySelector(':scope>b');w?w.append(x):e.append(x)};
  /* writing together: the row has one line under the name for what one does now, and the eye beside the name follows and stops */
  if(e.classList.contains('wt9')){const sp=e.querySelector(':scope>b+span');if(p===me()){if(fs.length&&sp)sp.textContent=[sp.textContent,`${and(fs)} follow${fs.length>1?'':'s'} you`].filter(Boolean).join(', ');continue}
   if(!inIt(S,p))continue;const on=fo===p,b=HUD.kit.act('see',on?'Following':'Follow',()=>follow(on?'':p),{key:'follow:'+p,label:on?`Stop following ${p}`:`Follow ${p}: your view goes where theirs goes`});b.setAttribute('aria-pressed',String(on));const w=h('span',{cls:'pfw9 pf9'+(on?' on':'')},b);w.style.setProperty('--who',C.col(p));sp.after(w);continue}
  if(p===me()){if(fs.length)at(h('span',{cls:'pfw9'},`, ${and(fs)} follow${fs.length>1?'':'s'} you`));continue}
  if(!inIt(S,p))continue;
  fo===p?at(h('span',{cls:'pfw9 pf9 on'},', following ',lnk('Stop',()=>follow('')))):(x=>{/* a row with a band: beside the name, so it takes no line of its own */const k=e.querySelector(':scope>.kn9');k?k.before(x):e.append(x)})(h('span',{cls:'pfw9 pf9'},lnk('Follow',()=>follow(p),{'aria-label':`Follow ${p}\u2019s view`})))}}

/* ---- the session's column ---- */
P.column=(S,todo)=>{if(!S||P.gone)return;if(S.sid!==P.sid){P.sid=S.sid;P.read=null;P.form=null;P.faded=null;read(S.sid);return}const d=P.read;if(!d)return;const out=[];
 const at=HUD.pointCtx?.here?.(),openAt=p=>at?.level==='turn'&&near({ms:at.ms},p.turn);
 for(const p of (d.in?d.points:[]).filter(p=>p.who!==me())){const t=S.turns.find(t=>near(t,p.turn)),put=P.put.has(p.id),where=p.file?`${p.file}, line ${p.line}`:`line ${p.line}`;
  const e=h('div',{cls:'q pq9'},h('small',{},put?`${p.who}\u2019s point, added to your prompt`:`${p.who} points at ${where}${p.place==='answer'?', in Claude\u2019s reply':''}`),p.text?h('pre',{cls:'code9q mono'},`${p.line}  ${p.text}`):null,p.words?h('p',{},p.words):null,
   put?h('small',{cls:'s2'},'Stays until the next turn ends.'):h('div',{},btn('Add to prompt',()=>putIn(p))),!put&&t&&!openAt(p)?h('div',{cls:'lk9'},lnk('Open turn',()=>{HUD.pointCtx?.go('turn',t.ms,null)})):!put&&p.place==='file'&&fileIn(S,p.file)?h('div',{cls:'lk9'},lnk('Open file',()=>{const n=fileIn(S,p.file),tt=[...S.turns].reverse().find(x=>x.n?.[S.files.indexOf(n)]);HUD.pointCtx?.go('file',tt?.ms||S.turns.at(-1)?.ms||0,n)})):null);
  e.style.setProperty('--who',C.col(p.who));out.push(e)}
 const mine=(d.in?d.points:[]).find(p=>p.who===me());
 /* where the open turn shows the line, it is said there */if(mine&&!(mine.place==='answer'&&openAt(mine)))out.push(h('div',{cls:'pn9'},say(`Pointing at ${mine.file?mine.file+', line '+mine.line:'line '+mine.line}. ${seeIt(S)}; fades when the next turn ends.`),h('p',{cls:'say9'},lnk('Clear point',unpoint))));
 if(P.faded&&Date.now()-P.faded.at<120000&&!mine)out.push(say(`Your point at line ${P.faded.line} faded when the next turn ended.`));/* (whose turn that was is not known here: the one who drove it, not always the host) */
 if(d.in&&d.old?.length&&(mine||P.form))out.push(say(`${and(d.old)}\u2019s Huddle version is too old to see points.`));
 const F=P.follow;if(F.following&&F.where&&!F.where.can){const w=F.where;out.push(h('div',{cls:'pn9 pf9'},say(`Following ${F.following}\u2019s view.`,true),say(`${F.following} is viewing something you don\u2019t have access to; your view stays here.`),h('p',{cls:'say9'},lnk('Stop',()=>follow('')))))}
 if(P.note)out.push(say(P.note));
 todo.append(...out)};
function putIn(p){const ta=document.querySelector('#msg');if(!ta)return;const lead=`${p.file?p.file+' ':''}line ${p.line}${p.text?` (${p.text.trim()})`:''}: `;ta.focus();ta.setSelectionRange(0,ta.value.length);document.execCommand('insertText',false,lead+(ta.value.startsWith(lead)?ta.value.slice(lead.length):ta.value));ta.setSelectionRange(9e9,9e9);P.put.add(p.id);C.redraw()}

/* ---- on the strands: a thin stroke from the pointer's strand down to the turn, ending in an open ring ---- */
P.braid=({Q,yy,C:cols,S,endOf})=>{const d=P.read;if(!d?.in||!S||!cols)return;
 for(const p of d.points){const i=S.turns.findIndex(t=>near(t,p.turn));if(i<0||!cols[i]||!S.people?.includes(p.who))continue;const t=S.turns[i],to=t.drv||S.host;if(to===p.who)continue;
  /* where both strands are drawn: in the turn's column, and on the pointer's strand (one who joined later starts later) */const[a0,b]=cols[i],e=endOf?.[p.who],a=Math.max(a0,e?e[0]+14:a0),hi=Math.min(b,e?e[1]-8:b);if(hi<=a)continue;const x=a+(hi-a)*(a>a0?.5:.45),y0=yy(p.who,x),y1=yy(to,x);if(!isFinite(y0)||!isFinite(y1))continue;const dir=Math.sign(y1-y0)||1,r=4.2;
  const l=sv('line',{x1:x,y1:y0,x2:x,y2:y1-dir*r,'stroke-width':2,'stroke-linecap':'round',class:'pst9'});l.style.stroke=C.col(p.who);Q.append(l);Q.append(HUD.draw.ring(x,y1,p.who,{r,sw:2.2}))}};

/* after each drawing of the session: the lines, the strands' ends */
P.after=S=>{decorate(S)};
}
