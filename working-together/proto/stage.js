'use strict';
/* The stage: the people's screens of one moment side by side, playing together from one shared start.
   ?m=1..10  &w=1440|400  &theme=light|dark  &at=seconds (hold)  &who=alice,bob (which screens, in order) */
{
const M0=()=>WORLD.moments[new URLSearchParams(location.search).get('m')||'2'];
const q=new URLSearchParams(location.search),m=q.get('m')||'2',w=+(M0().w||q.get('w')||1440),th=q.get('theme')||'light',at=q.get('at'),M=WORLD.moments[m];
const whos=(q.get('who')||Object.keys(M.people).join(',')).split(',');
const hgt=+(M.h||q.get('h')||900);
const t0=Date.now()+600;
document.documentElement.dataset.theme=th;
const bar=document.getElementById('bar'),st=document.getElementById('stage');
const tm=document.createElement('span');tm.id='clock';
bar.append(Object.assign(document.createElement('b'),{textContent:`${m}. ${M.title}`}),tm);
const links=document.createElement('span');links.className='mm';
for(const k of Object.keys(WORLD.moments)){const a=document.createElement('a');a.href=`?m=${k}&w=${w}&theme=${th}`;a.textContent=k;if(k===m)a.className='on';links.append(a)}
for(const[k,v]of[['1440','w=1440'],['400','w=400'],['light','theme=light'],['dark','theme=dark']]){const a=document.createElement('a');const p=new URLSearchParams(location.search);const[x,y]=v.split('=');p.set(x,y);p.delete('at');a.href='?'+p;a.textContent=k;if(String(w)===k||th===k)a.className='on';links.append(a)}
bar.append(links);
for(const who of whos){const box=document.createElement('div');box.className='scr';const cap=document.createElement('p');cap.className='cap';cap.textContent=M.people[who]||who;
 const f=document.createElement('iframe');f.width=w;f.height=hgt;f.title=M.people[who]||who;
 f.src=`${M.screen?.[who]||'screen.html'}?m=${m}&who=${who}&t0=${t0}&theme=${th}${at!=null?'&at='+at:''}`;box.append(cap,f);st.append(box);const base=cap.textContent;setInterval(()=>{try{const d=f.contentDocument;cap.textContent=base+'   ·   tab: '+d.title}catch(e){}},200)}
if(at==null)setInterval(()=>{const t=Math.max(0,(Date.now()-t0)/1000);tm.textContent=t.toFixed(1)+' s';if(t>(M.length||40)+3)location.reload()},100);else tm.textContent=at+' s (held)';
}
