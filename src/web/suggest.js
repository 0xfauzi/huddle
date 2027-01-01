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
const close=()=>{G.form=null;G.words='';X().redraw()};

/* the line to its author, under their words: an answer, or why it is set aside (a why may stay empty) */
function form(n,small){const aside=G.form.how==='aside',go=()=>{const v=G.words.trim();if(!aside&&!v){inp.focus();return}X().act(aside?{act:'dismiss',code:n.code,why:v||null}:{act:'reply',code:n.code,text:v},close)};
 const inp=h('input',{type:'text',id:'sg9',cls:'sg9i','data-k':'sg9:'+n.code,maxlength:240,'aria-label':aside?`Reason (shown to ${n.by})`:`Reply to ${n.by}`,placeholder:aside?`Reason (${n.by} sees it)`:`Reply to ${n.by}`});
 inp.value=G.words;inp.oninput=()=>{G.words=inp.value};inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();go()}else if(e.key==='Escape'){e.preventDefault();close()}};
 if(G.fresh){G.fresh=false;requestAnimationFrame(()=>inp.isConnected&&inp.focus({preventScroll:true}))}
 return[inp,h('div',{},btn(aside?'Decline':'Reply',go,'k s'+(G.busy?' o':'')),HUD.kit.ib('x','Cancel',close,{key:'sg9x:'+n.code,cls:'q'}))]}
const open=(code,how)=>{G.form={code,how};G.words='';G.fresh=true;X().redraw()};

/* what the host can do with it. `idle`: nothing of the host's own is in the box, so its Send is the filled one */
G.acts=(S,n)=>{if(G.form?.code===n.code)return form(n);
 const own=n.by===S.host,codex=S.agent==='codex';
 /* (docs/look.md) an icon with its word each, in one row; the whole name of each stays its label */
 const K=HUD.kit,k=x=>`sg:${n.code}:${x}`;
 return[K.dock(['pass','Send',()=>{const go=X().fly(n.id);X().act({act:'send',code:n.code,seen:S.info?.version||0},go)},{key:k('send'),label:`Send ${n.by}\u2019s suggestion to ${S.ag}`}],
   codex||own?null:['into','Add to prompt',()=>take(S,n),{key:k('take'),label:'Add to my prompt'}],
   ['msg','Reply',()=>open(n.code,'answer'),{key:k('answer'),label:`Reply to ${n.by}`}],
   ['no','Decline',()=>open(n.code,'aside'),{key:k('down'),label:`Decline ${n.by}\u2019s suggestion`}])]};

/* its words go into the box, after what is written there; the host changes them and sends */
function take(S,n){X().act({act:'adopt',code:n.code},()=>{const ta=C().$('#msg');G.taken.set(S.sid,{code:n.code,by:n.by});if(!ta)return;const was=ta.value.replace(/\s+$/,'');
  ta.value=(was?was+'\n':'')+n.text;ta.dispatchEvent(new Event('input',{bubbles:true}));requestAnimationFrame(()=>{const t=C().$('#msg');if(!t)return;t.focus({preventScroll:true});t.setSelectionRange(t.value.length,t.value.length)});X().redraw()})}

/* the box is being sent: made from a suggestion, it says so. An emptied box is made from nothing */
G.sending=(S,text)=>{const k=G.taken.get(S.sid);return k?{act:'send_from',code:k.code,text,seen:S.info?.version||0}:null};
G.sent=S=>G.taken.delete(S.sid);
G.typed=(sid,v)=>{if(!v.trim())G.taken.delete(sid)};

/* the author's line, for what is over: null when the words are shown with what became of them instead */
G.fate=(st,note,host)=>{const w=k=>note.split(k).slice(1).join(k).trim();
 return st==='released'?`${host} sent your suggestion as written.`:st==='changed'?`${host} edited and sent your suggestion: ${w(' changed: ')}`:st==='answered'?`${host} replied to your suggestion: ${w(' answered: ')}`:st==='taken'?`${host} pulled your suggestion into their prompt.`:st==='ignored'&&/ aside: /.test(note)?`${host} declined your suggestion: ${w(' aside: ')}`:null};
G.line=t=>h('p',{cls:'wh9'},t);

/* after a turn's time: whose suggestion its words came from */
/* (as the agreed drawing heads it: the driver's name and time, then "with alice's words"; changed, "from alice's suggestion, changed") */
G.from=(t,w=999)=>{if(!t.sug||t.sug===t.by)return'';const o=t.sug===C().me()?'your':t.sug+'\u2019s';return t.changed?(w<300?'':` from ${o} suggestion, changed`):w<200?'':` with ${o} words`};

/* the dots and strokes on the drawing: one dot where each suggestion was made, one stroke where a turn came of one */
G.braid=({S,Q,C:cols,yy,ww,tx,endOf,sv,col,lane,reach,swell9,DW,host,cross=[],stop})=>{if(!S.live)return;const seen=[];
 for(const s of S.sugg||[]){const e=endOf[s.p];if(!e||S.driver===s.p&&s.ms>Date.now()-1e3)continue;let x=Math.min(e[1]-8,/* (the lane beside it has room before now) */Math.max(e[0]+16,Math.min(tx(s.ms),stop-92)));/* the lane meets the band clear of where the driving changes hands: before it, or after it where there is no room */const k=cross.find(([a,z])=>x+80>a&&x+34<z);if(k){const b=k[0]-84,f=k[1]-30,free=x=>x>=e[0]+16&&!cross.some(([a,z])=>x+80>a&&x+34<z);if(free(b))x=b;else if(free(f)&&f<=Math.min(e[1]-8,stop-92))x=f}if(x<=e[0]+12||x>reach||seen.some(([p,q])=>p===s.p&&Math.abs(q-x)<11)||ww(s.p,x)>10/* they drive there: their band is no place for a dot */)continue;seen.push([s.p,x]);
  /* one round filled dot, a little wider than the strand, as drawn (moment 4) */
  Q.append(sv('circle',{class:'sg9',cx:x.toFixed(1),cy:yy(s.p,x).toFixed(1),r:5,style:`fill:${col(s.p)}`}));
  /* it waits: a lane of its author's colour leaves the dot and runs beside the band, a little short of it, as far as it has got; it goes in when it is sent */
  const xe=x+58,yh=yy(host,xe),y0=yy(s.p,x),dn=yh>y0?1:-1,ye=yh-dn*(ww(host,xe)/2+(s.got?6:16));if(xe+30<stop&&xe+20<=reach&&Math.abs(yh-y0)>DW&&!seen.some(([p,q])=>p!==s.p&&Math.abs(q-x)<70)){const d=`M${x.toFixed(1)} ${y0.toFixed(1)}C${(x+30).toFixed(1)} ${y0.toFixed(1)} ${(x+22).toFixed(1)} ${ye.toFixed(1)} ${xe.toFixed(1)} ${ye.toFixed(1)}h18`;
   const dot=Q.lastChild;if(Math.abs(yh-y0)>70)/* (over the strand between them) */Q.append(sv('path',{class:'sg9l',d,pathLength:100,style:'stroke:var(--bg);stroke-width:9;stroke-linecap:butt;stroke-dasharray:0 26 40 300'}));Q.append(sv('path',{class:'sg9l',d,style:`stroke:${col(s.p)}`}),swell9(d,col(s.p)),dot)}}
 /* once sent: no dot and no stroke (moment 3); the turn's heading says whose words */};
}
