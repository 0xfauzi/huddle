'use strict';
/* prototype only: ?s=STATE, ?theme=dark, ?alt=next (the second placement of what waits, for the comparison) */
{const q=new URLSearchParams(location.search);if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
 HUD.redraw=()=>HUD.sess.render();HUD.sess.alt=q.get('alt')||'';
 document.fonts.ready.then(()=>{HUD.sess.state=q.get('s')||'waits';HUD.sess.render()});
 let t=0,w0=innerWidth;addEventListener('resize',()=>{if(innerWidth===w0)return;w0=innerWidth;clearTimeout(t);t=setTimeout(()=>HUD.sess.render(),120)});}
