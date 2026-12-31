/* Words as they are written (docs/page.md, "Words as they are written"). While the agent writes its answer, everyone in
   the session reads it appear: the host from its own Huddle, a guest from the host's, ten times a second. This page hears
   the words on its stream ({k:'piece', s, turn, block, from, text}: what it has not drawn yet; from 0 starts the
   message again) and keeps them only here, in memory, never anywhere else.
   - The Session view draws them in the running turn's column, the newest at the bottom, the oldest fading out at the
     top, in ink (prototype moment 2); the Turn view under the turn's prompt, as the finished words will stand.
   - They are drawn in place: the page is not drawn again for each piece. Only the first piece of a message draws it.
   - The Turn view follows the end of the words only while the reader is at the end: one who scrolled up to read
     stays where they are.
   - The finished message replaces them where they stood (page.js counts the finished messages of the turn: pieces of
     a message that has finished are no longer shown), and the turn's end leaves only what was kept.
   Text is text: control characters are taken out and the words go in as text, never as markup. */
'use strict';
{
const C=HUD.core;
const W=new Map;/* session -> {turn, block, text} */
const SAW=new Set;/* session:turn whose words this page drew as they were written: their finished form stands whole, as they stood */
const clean=t=>String(t||'').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g,'');
let later=0;
/* the reader of the Turn view was at the end of the words being written, by session: kept across the page being drawn
   again (which starts its scroll over), and once more for the finished words that replace them */
const FOLLOW=new Map;
/* the end of the words is in sight in the scrolling page (a little room under it), and bringing it there */
const atEnd=(sc,e)=>!sc||e.getBoundingClientRect().bottom<=sc.getBoundingClientRect().bottom+40;
const toEnd=(sc,e)=>{if(!sc||!e?.isConnected)return;const d=e.getBoundingClientRect().bottom-sc.getBoundingClientRect().bottom+24;if(d>0)sc.scrollTop+=d};

/* the stream: put the words on, then draw them where they stand, or draw the page once if they stand nowhere yet */
function got(m){if(!m.s)return;let w=W.get(m.s);
 if(!m.from||!w||w.turn!==m.turn||w.block!==m.block){w={turn:m.turn,block:m.block,text:''};W.set(m.s,w)}
 w.text+=clean(m.text);
 const els=[...document.querySelectorAll('[data-w9]')].filter(e=>e.dataset.w9===m.s&&+e.dataset.t===m.turn&&+e.dataset.b===m.block);
 if(!els.length){if(!later)later=setTimeout(()=>{later=0;C.redraw()},120);return}
 for(const e of els)fill(e)}

/* the words of turn t of session sid still being written (page.js model: the turn runs and has had `texts` finished
   messages); null once that message finished or the turn ended */
function of(sid,t,texts){const w=W.get(sid);if(!w||t.st!=='works'||t.lid==null||w.turn!==t.lid||w.block!==texts||!w.text.trim())return null;return w}

/* one element of the words being written: `open` the Turn view's (as the finished words will stand), else the Session
   view's column (the newest at the bottom) */
function el(sid,t,open){const w=W.get(sid);const e=C.h('div',{cls:open?'said full w9':'said live9 w9','aria-live':'off'});
 SAW.add(sid+':'+t.lid);e.dataset.w9=sid;e.dataset.t=t.lid;e.dataset.b=w?w.block:0;e._said=String(t.said||'');e._open=!!open;fill(e,true);return e}

function fill(e,first){const w=W.get(e.dataset.w9);if(!w)return;const all=(e._said?e._said+'\n\n':'')+w.text;
 const sc=e._open?document.getElementById('scroll'):null,end=first?FOLLOW.get(e.dataset.w9):atEnd(sc,e);if(e._open&&!first)FOLLOW.set(e.dataset.w9,end);
 if(e._open){e.replaceChildren(...C.md(all))}
 else{/* as the finished words will be drawn; the column shows the newest at its bottom */e.replaceChildren(...C.md(all));/* its end, the newest words, stays over the box to write in: the column is no higher than the room there is, where that is three lines or more */
  requestAnimationFrame(()=>{const s9=document.getElementById('scroll');if(!s9||!e.isConnected)return;const r=Math.floor((s9.getBoundingClientRect().bottom-e.getBoundingClientRect().top-s9.scrollTop-20)/19)*19;e.style.maxHeight=r>=57?Math.min(r,innerHeight>1000?380:285)+6+'px':''});
  /* the fade at the top only once the words reach past the column */requestAnimationFrame(()=>{/* (words past its top are above it: the column's own height does not count them) */let hg=0;for(const k of e.children)hg+=k.getBoundingClientRect().height+6;e.classList.toggle('all9',hg<=e.clientHeight+1)})}
 if(end&&sc){if(first)requestAnimationFrame(()=>toEnd(sc,e));else toEnd(sc,e)}}
/* the Turn view drew the finished words of a turn whose words it followed to the end: the end stays in sight while the page settles */
function keep(sid,t){const f=FOLLOW.get(sid);if(!f||!saw(sid,t))return;/* (for the few seconds in which the page is drawn again as the turn ends; then the reader's scroll is theirs) */if(f===true)FOLLOW.set(sid,Date.now());else if(Date.now()-f>3000){FOLLOW.delete(sid);return}const sc=document.getElementById('scroll');/* (once the page has stopped moving: its rows grow into place after it is drawn) */let n=0;const go=()=>{if(HUD.settled&&!HUD.settled()&&++n<40)return setTimeout(go,50);toEnd(sc,document.querySelector('.cell.open .said.full'))};requestAnimationFrame(go)}

/* the newest turn's whole reply once written, where its words stood while they were written: the same column, its end
   where the end was (the fade at the top once it reaches past it), only no longer in ink. Pressing the turn reads it
   from the start (the Turn view). */
/* (decided 27 Dec: the cap at the top is only for words still being written; a finished answer reads from its start, as drawn,
   up to about 340 px, so that what was run stays in sight under it, then "Show all of it") */
const OPENED=new Set;
function done(t){const k=String(t.lid??t.id),e=C.h('div',{cls:'said live9 done9'+(OPENED.has(k)?' open9':'')});e.replaceChildren(...C.md(String(t.said||'')));
 /* (page.js calls it before it measures the rows, or they would shut over the button and open again) */let ended=false;e._end=()=>{if(ended||OPENED.has(k)||!e.isConnected)return;ended=true;/* (page.js, clampWords, ended it on a whole word; its title then holds the whole) */if(e.title||e.scrollHeight>e.clientHeight+1){e.classList.add('cut9');e.after(C.h('button',{cls:'lnk more9a',on:ev=>{ev.stopPropagation();OPENED.add(k);e.classList.remove('cut9');e.classList.add('open9');e.removeAttribute('title');e.replaceChildren(...C.md(String(t.said||'')));ev.currentTarget.remove()}},'Show all of it'))}};requestAnimationFrame(()=>e._end());return e}

/* a live session gone from this page, or ended: nothing of it is held */
function drop(sid){W.delete(sid)}
const saw=(sid,t)=>t.lid!=null&&SAW.has(sid+':'+t.lid);
HUD.words9={got,of,el,done,drop,saw,keep};
}
