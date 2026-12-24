'use strict';
/* prototype only: ?s=STATE (default waits), ?idea=1|2|3, ?theme=dark */
{const q=new URLSearchParams(location.search);if(q.get('theme'))document.documentElement.dataset.theme=q.get('theme');
 HUD.redraw=()=>HUD.sess.render();
 document.fonts.ready.then(()=>{if(q.get('idea'))HUD.ideas.render(+q.get('idea'));else{HUD.sess.state=q.get('s')||'waits';HUD.sess.render()}});
 let t=0;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>q.get('idea')?HUD.ideas.render(+q.get('idea')):HUD.sess.render(),120)});}
