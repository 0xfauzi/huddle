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
/* the sentence under a write box: what reading it there waits for */
R.words=(person,name,id)=>R.of(person,name,id)?.words||'';
}
