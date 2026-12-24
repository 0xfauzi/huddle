'use strict';
/* Sample data for the prototype, as the two daemons would answer at each moment of one afternoon (Tuesday 22 December).
   alice opens Huddle on alice-laptop at 14:16 and starts acme; bob opens it on bob-desktop at 14:20 and joins with the
   link at 14:21; they compare words at 14:22, make billing at 14:24 and are in one session at 14:26.
   Every name, time, key, code and word here is sample data. Nothing in this file is part of the design. */
{
const D0=new Date(2026,11,22),t=(m,s=0,hh=14)=>new Date(D0.getFullYear(),D0.getMonth(),D0.getDate(),hh,m,s).getTime();
const LINK='hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj';
const WORDS=['blank','april','slush','civil','rover','fifth','gloss','ride','lady','sweet','lift','chair'];
const MISSING=['Command Code','Grok CLI','Cursor','opencode','ZCode Desktop','Antigravity','Copilot CLI','pi','DeepSeek Harness','Reason','Hermes'];
/* what becomes true, and when */
const EV={
 aOpened:t(16,5),aNamed:t(16,50),since:t(17,20),aConnected:t(18,10),copied:t(18,34),
 bOpened:t(20,20),bJoined:t(21,5),compared:t(22,40),bConnected:t(23,30),project:t(24,10),session:t(25,30),bIn:t(26,10)};
const AGENTS={alice:[{id:'claude-code',name:'Claude Code',short:'Claude',state:'connected',files:'~/.claude/settings.json and ~/.claude.json'},
  {id:'codex',name:'Codex',short:'Codex',state:'unfinished',files:'~/.codex/config.toml and hooks.json'},
  {id:'gemini',name:'Gemini CLI',short:'Gemini',state:'out',files:'~/.gemini/settings.json'}],
 bob:[{id:'claude-code',name:'Claude Code',short:'Claude',state:'connected',files:'~/.claude/settings.json and ~/.claude.json'}]};
const S=(k,who,now,ui={})=>({k,who,now,ui});
const STATES=[
 /* alice starts */
 S('first','alice',t(16,20)),
 S('name-empty','alice',t(16,30),{name:'',teamName:''}),
 S('name','alice',t(16,40),{teamName:'acme'}),
 S('name-bad','alice',t(16,45),{teamName:'acme team!',bad:true}),
 S('relay','alice',t(17,0)),
 S('relay-here','alice',t(17,5),{relay:'here'}),
 S('relay-own','alice',t(17,5),{relay:'own',url:'relay.acme.dev'}),
 S('relay-own-testing','alice',t(17,6),{relay:'own',url:'relay.acme.dev',test:'testing'}),
 S('relay-own-ok','alice',t(17,8),{relay:'own',url:'relay.acme.dev',test:'ok'}),
 S('relay-own-key','alice',t(17,8),{relay:'own',url:'relay.acme.dev',test:'key'}),
 S('relay-own-bad','alice',t(17,8),{relay:'own',url:'relay.acme.dev',test:'bad'}),
 S('relay-none','alice',t(17,5),{relay:'none'}),
 S('working','alice',t(17,15)),
 S('restart','alice',t(17,25)),
 S('fail','alice',t(18,40)),
 S('started','alice',t(17,50)),
 S('agents-out','alice',t(17,55),{out:['codex','gemini']}),
 S('agents-code','alice',t(18,0),{code:'K7QM'}),
 S('agents-cancelled','alice',t(18,20),{cancelled:true}),
 S('agents-limit','alice',t(19,0),{limit:t(27,0)}),
 S('agents-nowin','alice',t(17,50),{nowin:true}),
 S('agents-none','alice',t(17,50),{none:true}),
 S('link','alice',t(18,20)),
 S('link-words','alice',t(18,25),{words:'maple-orbit-quiet-lantern'}),
 S('waiting','alice',t(19,30)),
 S('waiting-later','alice',t(30,0,16)),
 S('link-new','alice',t(52,10,15),{renewed:t(52,0,15)}),
 S('arrived','alice',t(21,30)),
 S('compare','alice',t(22,10)),
 S('compare-code','alice',t(22,30),{code:'4R2X'}),
 S('compare-not','alice',t(22,30),{not:true}),
 S('compared','alice',t(22,50)),
 S('project-name','alice',t(23,40),{proj:'billing'}),
 S('project-code','alice',t(24,0),{proj:'billing',code:'P6JR'}),
 S('project-made','alice',t(24,20)),
 S('session-code','alice',t(25,20),{code:'Q5NA'}),
 S('session-live','alice',t(25,50)),
 S('together','alice',t(29,0)),
 S('left','alice',t(40,0),{left:'acme'}),
 S('taken-out','alice',t(40,0),{left:'acme',out:true}),
 /* bob joins */
 S('b-first','bob',t(20,25)),
 S('b-paste','bob',t(20,35)),
 S('b-not-link','bob',t(20,40),{text:'https://chat.example/msg/1234'}),
 S('b-read','bob',t(20,50)),
 S('b-words','bob',t(20,50),{words:'maple-orbit-quiet-lantern'}),
 S('b-joining','bob',t(20,58)),
 S('b-restart','bob',t(21,2)),
 S('b-taken','bob',t(20,59),{taken:'bob'}),
 S('b-old','bob',t(20,59),{refused:'old'}),
 S('b-used','bob',t(20,59),{refused:'used',words:'maple-orbit-quiet-lantern'}),
 S('b-unanswered','bob',t(20,59),{refused:'unanswered',words:'maple-orbit-quiet-lantern'}),
 S('b-offline','bob',t(21,0),{offline:t(20,59)}),
 S('b-other','bob',t(20,59),{other:'northwind',with:['mia','theo']}),
 S('b-joined','bob',t(21,30)),
 S('b-compare','bob',t(22,10)),
 S('b-compared','bob',t(22,50)),
 S('b-agents-code','bob',t(23,20),{code:'H3TW'}),
 S('b-added','bob',t(24,50)),
 S('b-session','bob',t(25,50)),
 S('b-together','bob',t(29,0))];
/* the story's next state after the one filled button, so that the prototype can be walked */
const NEXT={first:'name',name:'relay',relay:'relay-here','relay-here':'working',working:'restart',restart:'started',started:'agents-code','agents-code':'link',link:'waiting',waiting:'arrived',arrived:'compare',compare:'compare-code','compare-code':'compared',compared:'project-name','project-name':'project-code','project-code':'project-made','project-made':'session-code','session-code':'session-live','session-live':'together',
 'relay-own':'relay-own-testing','relay-own-testing':'relay-own-ok','relay-own-ok':'working','relay-none':'working','relay-own-bad':'relay-own-testing','agents-cancelled':'agents-code','name-empty':'name',
 'b-first':'b-paste','b-paste':'b-read','b-read':'b-joining','b-joining':'b-restart','b-restart':'b-joined','b-joined':'b-compare','b-compare':'b-compared','b-compared':'b-agents-code','b-agents-code':'b-added','b-added':'b-session','b-session':'b-together','b-not-link':'b-read','b-taken':'b-joining','b-offline':'b-joining'};
HUD.data={t,EV,LINK,WORDS,MISSING,AGENTS,STATES,NEXT,KEYS:{'alice-laptop':'4F2A 91C0','bob-desktop':'7B1E 33D9'}};
}
