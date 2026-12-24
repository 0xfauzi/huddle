'use strict';
/* PROTOTYPE ONLY: the states, the header, the earlier days and the motion around the screen.
   index.html?s=STATE&theme=dark. In the page, day.js draws into #proj as project() does now. */
{
const C=HUD.core,D=HUD.draw,R=HUD.rday,S=HUD.sample,{h,sv}=C;
const q=new URLSearchParams(location.search),STATE=q.get('s')||'busy';
if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
D.LOOK={alice:{c:0,pat:0},bob:{c:1,pat:0},carol:{c:2,pat:0},dana:{c:3,pat:0},eli:{c:4,pat:0}};
C.setMe('alice');
C.agentName=(a,short)=>({'claude-code':['Claude Code','Claude'],codex:['Codex','Codex'],gemini:['Gemini CLI','Gemini']}[a]||[a,a])[short?1:0];

/* ---------- the states ---------- */
const ST={
 busy:{},focus:{focus:'r-retry'},
 'approve-code':{w:{'w-approval':'code'}},'approve-done':{resolved:{'w-approval':'yes'}},'refusing':{active:'w-approval',w:{'w-approval':'refusing'},note:'Wait for the release notes first, please.'},'refused':{resolved:{'w-approval':'no'}},
 'answer':{active:'w-question',w:{'w-question':'typing'},answer:'Only the words. Keep the code in the page title.'},'answered':{resolved:{'w-question':'yes','w-approval':'yes'}},
 'held-read':{w:{'w-held':'read'},resolved:{'w-approval':'yes','w-question':'yes'}},'held-passed':{resolved:{'w-approval':'yes','w-question':'yes','w-held':'yes'}},'held-refused':{resolved:{'w-approval':'yes','w-question':'yes','w-held':'no'}},
 'write':{write:{sid:'r-ci',text:'bob\u2019s deploy-fix changes ci.yml too. Leave the deploy job to bob, please.'}},'write-sent':{write:{sid:'r-ci',phase:'sent',text:'bob\u2019s deploy-fix changes ci.yml too. Leave the deploy job to bob, please.'}},'write-held':{write:{sid:'r-ci',phase:'sent',held:true,text:'bob\u2019s deploy-fix changes ci.yml too. Leave the deploy job to bob, please.'}},
 'stitch':{stitch:0},
 'new-folders':{newS:'folders'},'new-code':{newS:'code'},'new-started':{newS:'started'},
 ends:{ends:'r-ci'},joined:{joined:'eli'},
 quiet:{data:'quiet'},one:{data:'one'},none:{data:'none'},fresh:{data:'none',fresh:true},store:{data:'storefront',proj:1},crowd:{data:'crowd'},long:{data:'long'},
 ideaA:{idea:'A'},ideaB:{idea:'B'},ideaC:{idea:'C'},
};
const ui={...(ST[STATE]||{})};ui.resolved={...(ui.resolved||{})};ui.w={...(ui.w||{})};
let world=S[ui.data||'busy']();
const P=S.PROJECTS[ui.proj||0];
const M={...world,now:S.NOW,me:'alice',project:P,T:S.T};
/* the changes that happen while the page is open: a session ends, someone joins, a new session starts */
function live(){let ss=M.sessions;
 if(ui.ends)ss=ss.map(s=>s.id===ui.ends?{...s,end:S.NOW-MINUTE}:s);
 if(ui.joined)ss=ss.map(s=>s.id==='r-retry'?{...s,guests:{...s.guests,[ui.joined]:S.NOW-2*MINUTE},roles:{...s.roles,[ui.joined]:'watches since 14:18'}}:s);
 if(ui.newS==='started')ss=[...ss,{id:'r-new',label:'new session',intent:'Nothing asked yet.',person:'alice',agent:'claude-code',repo:'acme/payments',start:S.NOW-MINUTE,end:null,mine:true,fresh:true,beats:[],files:[]}];
 return ss}
const MINUTE=60000;
/* a resolved wait leaves the list of waits but keeps its mark */
function model(){const ss=live();return{...M,sessions:ss,allWaits:M.waits,waits:M.waits.filter(w=>!ui.resolved[w.id]&&ss.find(s=>s.id===w.session)?.end==null),overlaps:M.overlaps}}
/* the order of the rows is set when the page opens, from what waits then; it does not change by itself */
ui.order=R.order({...M,sessions:M.sessions}).map(s=>s.id);

/* ---------- the header, as the page draws it ---------- */
function header(){const hd=C.$('header');C.$('h1').hidden=true;C.$('#where').replaceChildren();
 C.$('#plist')?.remove();
 const waitsIn={'storefront':1};
 const nav=h('nav',{id:'plist','aria-label':'Projects'},S.PROJECTS.map((p,i)=>{const on=i===(ui.proj||0),n=on?0:(waitsIn[p.name]||0);
  return h('button',{'aria-pressed':String(on)},h('b',{},p.name),n?h('span',{cls:'dy-pw'},`${n} for you`):p.name==='infra-tools'?h('span',{},'quiet'):null)}),
  h('button',{cls:'lnk dy-np'},'New project'));
 C.$('#where').before(nav);
 for(const b of document.querySelectorAll('#zoom button'))b.setAttribute('aria-pressed',String(b.dataset.z==='project'));
 const on=C.$('#zoom button[aria-pressed=true]'),z=C.$('#zoom');requestAnimationFrame(()=>{const r=on.getBoundingClientRect(),qq=z.getBoundingClientRect();C.$('#zoom i').style.transform=`translateX(${r.left-qq.left}px) scaleX(${r.width/100})`})}

/* ---------- what earlier days came to: two small sums in the cover's words ---------- */
function earlier(Wd,wide){const E=S.EARLIER,box=h('section',{cls:'dy-earlier','aria-label':'Earlier days'});
 const col=(e,draw,open)=>h('div',{cls:'dy-ed'},h('p',{cls:'dy-edh'},h('b',{},e.label),', ',e.date),draw,h('p',{cls:'dy-eds'},e.say[0],h('span',{},e.say[1])),h('p',{cls:'dy-acts'},D.lnk(open,()=>{})));
 const w=wide?Math.floor((Wd-64)/2):Wd;
 /* yesterday: its sessions on a clock of 08:00 to 18:00, fine */
 const ys=D.svg(w,72);const X=t=>{const[hh,mm]=t.split(':').map(Number);return (hh+mm/60-8)/10*(w-4)+2};
 const lanes=[];for(const[p,a,b,big]of E.yesterday.sessions){let L=lanes.findIndex(e=>e<X(a)-6);if(L<0){lanes.push(0);L=lanes.length-1}lanes[L]=X(b);const yy=10+L*13;ys.append(D.fibre(`M${X(a)} ${yy}H${X(b)}`,D.col(p),big?5:3.4))}
 ys.setAttribute('height',10+lanes.length*13+4);
 /* last week: seven days, a bead for each person who worked that day */
 const wk=D.svg(w,72);const cw=(w-6*10)/7;E.week.days.forEach(([d,ps],i)=>{const x0=i*(cw+10);ps.forEach(([p,n],j)=>{const ww=Math.max(6,cw*Math.min(1,n/7));wk.append(D.fibre(`M${x0+2} ${8+j*11}H${x0+ww}`,D.col(p),4.2))})});
 const labs=h('div',{cls:'dy-wkd'});E.week.days.forEach(([d],i)=>{const s=h('span',{},d);s.style.left=(i*(cw+10))+'px';labs.append(s)});
 box.append(col(E.yesterday,ys,'What Monday came to'),col(E.week,h('div',{cls:'dy-wkw'},wk,labs),'What last week came to'));
 return box}

/* ---------- the screen ---------- */
let last=null;
/* motion: what moved goes from where it was to where it is, once, short; nothing when less motion is asked for */
function snap(){const m=new Map();for(const e of document.querySelectorAll('.dy-stage [data-s], .dy-stage [data-w]')){const k=(e.dataset.s||'')+'|'+(e.dataset.w||'')+'|'+e.tagName+'|'+(e.className.baseVal??e.className);m.set(k,e.getBoundingClientRect())}return m}
function flip(before){if(!before||C.still.matches)return;for(const e of document.querySelectorAll('.dy-stage [data-s], .dy-stage [data-w]')){const k=(e.dataset.s||'')+'|'+(e.dataset.w||'')+'|'+e.tagName+'|'+(e.className.baseVal??e.className);const a=before.get(k);if(!a||e.matches('.dy-st,.dy-msg,.dy-lead')){e.animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'});continue}const b=e.getBoundingClientRect();const dx=a.left-b.left,dy=a.top-b.top;if(Math.abs(dx)+Math.abs(dy)<1)continue;e.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:340,easing:'cubic-bezier(.2,.7,.2,1)'})}}
function render(){const before=snap();header();const root=C.$('#p9');root.hidden=false;const Wd=D.width()-(D.width()<900?32:56),wide=Wd>=1000;
 const M2=model();
 if(ui.idea==='B'){root.replaceChildren(...HUD.ideas.B(M2,Wd));return}
 if(ui.idea==='C'){root.replaceChildren(...HUD.ideas.C(M2,Wd));return}
 const run=R.order(M2),ended=M2.sessions.filter(s=>s.end!=null);
 const top=h('div',{cls:'dy-top'});
 top.append(R.dayLine(M2,act,{date:'22 December'}));
 let lede;
 if(!M2.sessions.length)lede=h('h2',{cls:'tm-lede dy-lede'},ui.fresh?'Nothing has run in payments-api yet.':'Nothing has run in payments-api today.',' ',h('span',{},ui.fresh?'Start an agent in one of its folders, here or on your computer, and its session shows here as it runs.':'Yesterday bob and you worked here; what it came to is below.'));
 else lede=R.lede(M2,run,ended);
 top.append(lede);
 const host=h('div',{cls:'dy-host'});root.replaceChildren(top,host);
 const out=R.draw(host,M2,ui,act);host.append(out.stage);
 root.append(earlier(Wd,wide));
 root.append(h('div',{cls:'sr',role:'status',id:'tell2'}));
 waitsChip(out);
 flip(before);
 last=out}
function waitsChip(out){const b=C.$('#waits');const n=model().waits.length;b.hidden=true;b.textContent=`${n} wait${n===1?'s':''} for you`}

/* ---------- what the person does ---------- */
function act(o,light){
 if('focus' in o){ui.focus=o.focus;const st=C.$('.dy-stage');if(!st)return;st.classList.toggle('focus',!!o.focus);for(const e of st.querySelectorAll('.on'))e.classList.remove('on');if(o.focus)for(const e of st.querySelectorAll(`[data-s~="${CSS.escape(o.focus)}"]`))e.classList.add('on');return}
 if(o.w){ui.w[o.w]=o.st;ui.active=o.st?o.w:null;render();return}
 if(o.resolve){ui.resolved[o.resolve]=o.how;C.say(o.how==='yes'?'Done.':'Refused.');render();return}
 if(o.end){ui.ends=o.end;render();return}
 if(o.join){ui.joined=o.join;render();return}
 if('write' in o){ui.write=o.write?{sid:o.write,text:o.ask?'Please ask whether I can join this session.':''}:null;render();C.$('.dy-ta')?.focus();return}
 if(o.send){ui.write={...ui.write,phase:'sent',text:C.$('.dy-ta')?.value||ui.write.text};render();return}
 if('newS' in o){ui.newS=o.newS;render();return}
 if(o.folder){ui.folder=o.folder;render();return}
 if(o.agent){ui.agent=o.agent;render();return}
 if('stitch' in o){ui.stitch=ui.stitch===o.stitch?null:o.stitch;render();return}
}
HUD.rdayApp={go:()=>{}};
/* Escape leaves a field being written and gives focus back to what opened it */
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(ui.write&&ui.write.phase!=='sent'){const sid=ui.write.sid;ui.write=null;render();C.$(`.dy-tn[data-s="${sid}"]`)?.focus();return}for(const k of Object.keys(ui.w))if(ui.w[k]){ui.w[k]=null;ui.active=null;render();return}});
document.fonts.ready.then(()=>{render();let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(render,80)})});
}
