/* A suggestion in a live session, and what becomes of it (docs/page.md, "Suggesting"; DESIGN of working together,
   moment 4). The host reads who suggests what beside the box and sends it as written, takes it into their own prompt
   and sends that, answers its author, or sets it aside with why; one button says Send, never two filled at once. Its
   author reads what became of it in the same place. On the drawing a suggestion is a dot on its author's strand, and
   the turn it became hangs from that strand by a stroke.
   What was taken into the prompt is kept here only until it is sent: a page opened anew sends the box as any prompt. */
'use strict';
{
const G={taken:new Map()/* session -> the suggestion whose words are in the host's box: {code, by} */,form:null/* {code, how}: the line being written to its author */,words:''};HUD.suggest=G;
const C=()=>HUD.core,X=()=>HUD.wheelCtx;
const h=(...a)=>C().h(...a);
const btn=(t,on,cls,o={})=>h('button',{cls,on,...o},t);
const lnk=(t,on,o={})=>h('button',{cls:'lnk',on,...o},t);
const close=()=>{G.form=null;G.words='';X().redraw()};

/* the line to its author, under their words: an answer, or why it is set aside (a why may stay empty) */
function form(n,small){const aside=G.form.how==='aside',go=()=>{const v=G.words.trim();if(!aside&&!v){inp.focus();return}X().act(aside?{act:'dismiss',code:n.code,why:v||null}:{act:'reply',code:n.code,text:v},close)};
 const inp=h('input',{type:'text',id:'sg9',cls:'sg9i','data-k':'sg9:'+n.code,maxlength:240,'aria-label':aside?`Why, ${n.by} sees it`:`Your answer to ${n.by}`,placeholder:aside?`Why (${n.by} sees it)`:`Your answer to ${n.by}`});
 inp.value=G.words;inp.oninput=()=>{G.words=inp.value};inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();go()}else if(e.key==='Escape'){e.preventDefault();close()}};
 if(G.fresh){G.fresh=false;requestAnimationFrame(()=>inp.isConnected&&inp.focus({preventScroll:true}))}
 return[inp,h('div',{},btn(aside?'Set aside':'Answer',go,'k s'+(G.busy?' o':'')),lnk('Leave it',close))]}
const open=(code,how)=>{G.form={code,how};G.words='';G.fresh=true;X().redraw()};

/* what the host can do with it. `idle`: nothing of the host's own is in the box, so its Send is the filled one */
G.acts=(S,n)=>{if(G.form?.code===n.code)return form(n);
 const own=n.by===S.host,codex=S.agent==='codex';
 return[h('div',{},btn(`Send ${n.by}\u2019s to ${S.ag}`,()=>X().act({act:'send',code:n.code,seen:S.info?.version||0},()=>X().fly(n.id)),'k s'+(S.req?' o':'')),
   codex||own?null:btn('Take into my prompt',()=>take(S,n),'k o s')),
  h('div',{cls:'sg9l'},lnk(`Answer ${n.by}`,()=>open(n.code,'answer')),lnk('Not now',()=>open(n.code,'aside'),{'aria-label':`Not now: ${n.by}\u2019s suggestion`}))]};

/* its words go into the box, after what is written there; the host changes them and sends */
function take(S,n){X().act({act:'adopt',code:n.code},()=>{const ta=C().$('#msg');G.taken.set(S.sid,{code:n.code,by:n.by});if(!ta)return;const was=ta.value.replace(/\s+$/,'');
  ta.value=(was?was+'\n':'')+n.text;ta.dispatchEvent(new Event('input',{bubbles:true}));requestAnimationFrame(()=>{const t=C().$('#msg');if(!t)return;t.focus({preventScroll:true});t.setSelectionRange(t.value.length,t.value.length)});X().redraw()})}

/* the box is being sent: made from a suggestion, it says so. An emptied box is made from nothing */
G.sending=(S,text)=>{const k=G.taken.get(S.sid);return k?{act:'send_from',code:k.code,text,seen:S.info?.version||0}:null};
G.sent=S=>G.taken.delete(S.sid);
G.typed=(sid,v)=>{if(!v.trim())G.taken.delete(sid)};

/* the author's line, for what is over: null when the words are shown with what became of them instead */
G.fate=(st,note,host)=>{const w=k=>note.split(k).slice(1).join(k).trim();
 return st==='released'?`${host} sent it, with your words.`:st==='changed'?`${host} sent your suggestion, changed: ${w(' changed: ')}`:st==='answered'?`${host} answered your suggestion: ${w(' answered: ')}`:st==='taken'?`${host} took your suggestion into their prompt.`:st==='ignored'&&/ aside: /.test(note)?`${host} set your suggestion aside: ${w(' aside: ')}`:null};
G.line=t=>h('p',{cls:'wh9'},t);

/* after a turn's time: whose suggestion its words came from */
/* (as the agreed drawing heads it: the driver's name and time, then "with alice's words"; changed, "from alice's suggestion, changed") */
G.from=(t,w=999)=>{if(!t.sug||t.sug===t.by)return'';const o=t.sug===C().me()?'your':t.sug+'\u2019s';return t.changed?(w<300?'':` from ${o} suggestion, changed`):w<200?'':` with ${o} words`};

/* the dots and strokes on the drawing: one dot where each suggestion was made, one stroke where a turn came of one */
G.braid=({S,Q,C:cols,yy,ww,tx,endOf,sv,col,lane,reach})=>{const seen=[];
 for(const s of S.sugg||[]){const e=endOf[s.p];if(!e||S.driver===s.p&&s.ms>Date.now()-1e3)continue;const x=Math.min(e[1]-8,Math.max(e[0]+16,tx(s.ms)));if(x<=e[0]+12||x>reach||seen.some(([p,q])=>p===s.p&&Math.abs(q-x)<11)||ww(s.p,x)>10/* they drive there: their band is no place for a dot */)continue;seen.push([s.p,x]);
  /* a soft swell on their strand, as drawn (moment 4): a bell above and below the line, level where it meets the strand; never a round dot */
  const y=yy(s.p,x),f=v=>v.toFixed(1);Q.append(sv('path',{d:`M${f(x-8)} ${f(y)}C${f(x-4)} ${f(y)} ${f(x-3)} ${f(y-7)} ${f(x)} ${f(y-7)}C${f(x+3)} ${f(y-7)} ${f(x+4)} ${f(y)} ${f(x+8)} ${f(y)}C${f(x+4)} ${f(y)} ${f(x+3)} ${f(y+7)} ${f(x)} ${f(y+7)}C${f(x-3)} ${f(y+7)} ${f(x-4)} ${f(y)} ${f(x-8)} ${f(y)}Z`,style:`fill:${col(s.p)}`}))}
 S.turns.forEach((t,i)=>{const p=t.sug;if(!p||p===t.drv||!endOf[p])return;const[a,b]=cols[i];if(b-a<34)return;let x=a+Math.min(92,(b-a)*.42);if(x<endOf[p][0]+8||x>reach)return;
  const y0=lane(t.drv,t.drv),y1=yy(p,x),g=Math.sign(y1-y0)||1;if(Math.abs(y1-y0)<14)return;
  Q.prepend(sv('path',{d:`M${x.toFixed(1)} ${(y0+g*(ww(t.drv,x)/2-1)).toFixed(1)}V${y1.toFixed(1)}`,style:`stroke:${col(p)};fill:none`,'stroke-width':2.2}))})};
}
