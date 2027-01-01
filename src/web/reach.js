/* lane reach: before one writes to a session, when a message sent now is read there (at once, at its next step, only
   when asked, after its person passes it on, unknown for an older Huddle), in the words `huddle who` and list_team say
   (src/daemon/reach.rs, through the write box's check). Asked again after 8 s at most, so a session that falls back
   (its push fails, its person holds mail) is said as it is now. */
{
const API=HUD.api,C=HUD.core,R={},seen=new Map();HUD.reach=R;
R.of=(person,name,id)=>{const k=person+'/'+(name||id),c=seen.get(k);if(c&&(c.busy||Date.now()-c.at<8000))return c.v;
 seen.set(k,{at:c?.at||0,v:c?.v||null,busy:1});
 (async()=>{let v=null;try{const to=await API.writeTo(),L=to.sessions||[],s=id&&L.find(x=>x.activity===id)||name&&L.find(x=>x.person===person&&x.name===name);
  if(s){const r=await API.writeCheck([{kind:'session',session:s.session}]);v=r.recipients?.[0]||null}}catch(e){}
  const was=c?.v;seen.set(k,{at:Date.now(),v});if(JSON.stringify(was?.words)!==JSON.stringify(v?.words))C.redraw()})();
 return c?.v||null};
/* a session's exact address, what `huddle send` takes ("bob/api-claude"): its name there, which is not always its title,
   with its computer only where two sessions of one person have the same name. None where Huddle lists no such session */
let TO=null,toAt=0,toBusy=false;
R.addr=id=>{if(!toBusy&&Date.now()-toAt>30000){toBusy=true;API.writeTo().then(r=>{const was=addr(id);TO=r.sessions||[];if(addr(id)!==was)C.redraw()},()=>{}).finally(()=>{toBusy=false;toAt=Date.now()})}return addr(id)};
const addr=id=>{const s=(TO||[]).find(x=>x.activity===id);if(!s)return null;return TO.some(x=>x!==s&&x.person===s.person&&x.name===s.name)?s.session:`${s.person}/${s.name}`};
/* one press copies it: at the end of a session's head, and of the panel a teammate's row opens (page.js) */
let done=null;const OVER=new Map();
R.copy=(id,alone,over)=>{/* it ended: its address goes at once, and comes back only if the list, read again a little later, still has it (its agent goes on alone) */if(!over)OVER.delete(id);else if(!OVER.has(id)){OVER.set(id,Date.now());toAt=Date.now()-27000}
 const a=R.addr(id);if(a&&over&&toAt<OVER.get(id))return null;if(!a)return null;const ok=done===id,b=HUD.kit[alone?'ib':'act'](ok?'ok':'copy',ok?'Copied.':'Copy its address',()=>{if(done===id)return;const no=()=>C.say(`This browser did not let the page copy. The address is ${a}.`);if(!navigator.clipboard?.writeText)return no();navigator.clipboard.writeText(a).then(()=>{C.say('Copied.');done=id;C.redraw();setTimeout(()=>{if(done===id){done=null;C.redraw()}},3000)},no)},{key:'addr:'+id,cls:alone?'q':''});return b};
/* the sentence under a write box: what reading it there waits for */
R.words=(person,name,id)=>R.of(person,name,id)?.words||'';
}
