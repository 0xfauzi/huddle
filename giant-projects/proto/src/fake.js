'use strict';
/* The prototype's stand-in for Huddle on this computer. The product's own stub (stubb.js) answers every route the page
   calls, here in the browser instead of over HTTP, so the real page (page.js and the rest, copied) runs from static
   files. The clock: the world's day, at its own time, running on from there (held still when ?hold=1). */
const PROTO=(()=>{
const q=new URLSearchParams(location.search);
const world=q.get('world')||'five',as=q.get('as')||null,ver=q.get('v')||'a';
document.documentElement.dataset.theme=q.get('theme')||'light';
document.documentElement.dataset.v=ver;
/* the world's "now" in this browser's own day: worlds are written in minutes from their day's midnight */
const W0=WORLDS[world];
const mid=new Date();mid.setHours(0,0,0,0);
const NOW=mid.getTime()+((W0&&(W0.data?W0.data.now:W0.now))||14*60+20)*60000;
const RD=Date,start=RD.now(),hold=q.get('hold')==='1',OFF=NOW-start;
const now=()=>hold?NOW:RD.now()+OFF;
class FD extends RD{constructor(...a){if(!a.length)super(now());else super(...a)}static now(){return now()}}
window.Date=FD;
const PORT=1,S=STUB,I=S.inner;
if(W0&&W0.build)W0.build(S,PORT,as);else S.scenario('proto8',[PORT,2],{});
const c=()=>I.W().comps[PORT];
const enc=new TextEncoder();
const head={'content-security-policy':"default-src 'none'; script-src 'none'; frame-ancestors 'none'",'content-type':'application/json'};
const json=(o,st=200)=>new Response(st===200?JSON.stringify(o):null,{status:st,headers:head});
const realFetch=window.fetch.bind(window);
window.fetch=async(url,o={})=>{const u=new URL(url,'http://127.0.0.1/'),path=u.pathname;
 if(!/^\/(api|events|resume)/.test(path))return realFetch(url,o);
 await new Promise(f=>setTimeout(f,8));
 if(path==='/resume')return json(null,403);
 if(path==='/events'){let ctl;const st={write:l=>{try{ctl.enqueue(enc.encode(l))}catch(e){}},end:()=>{try{ctl.close()}catch(e){}}};
  const body=new ReadableStream({start(k){ctl=k;st.write(JSON.stringify({k:'hello'})+'\n');c().streams.add(st);for(const s of I.W().sessions){const m=I.liveMsg(c(),s);if(m)st.write(JSON.stringify(m)+'\n')}},cancel(){c().streams.delete(st)}});
  return new Response(body,{status:200,headers:{'content-type':'application/x-ndjson'}})}
 const qq=Object.fromEntries(u.searchParams);let r;
 try{if((o.method||'GET')==='POST'){const b=JSON.parse(o.body||'{}');r=path.startsWith('/api/team/')&&path!=='/api/team/days'?I.teamPost(c(),path.slice(10),b):I.post(c(),path,b)}else r=D9.get(c(),path,qq,I)}catch(e){console.error(e);return json(null,500)}
 if(r==null)return json(null,404);return json(r)};
const me=c().person;
return{world,as:me,ver,now:NOW,W0,hold,first:q.get('first')==='1',held:null,q};
})();
