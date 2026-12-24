'use strict';
/* the boot data Huddle writes into its page (web.rs /claim): here from the prototype's fake */
{const b=document.createElement('script');b.type='application/json';b.id='boot';b.textContent=JSON.stringify({token:'proto',me:PROTO.as,machine:PROTO.as+'-laptop',join:null});document.body.append(b)}
