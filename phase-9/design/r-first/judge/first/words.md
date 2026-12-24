#### first (alice)
- Headline: Nobody else is here yet.
- Line: Huddle lets your team’s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [way: Start a teamand send the link to the people you work with] [way: Join a teamwith a link someone sent you, or four words] [field: Your name = alice]
- Drawing words: 14:16
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:16.

#### name (alice)
- Headline: Name the team.
- Line: Teammates see the name. This computer is the first in it.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [field: Team name = acme] [filled: Next] [link: Join a team instead]
- Drawing words: 14:16 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:16.

#### name-empty (alice)
- Headline: Name the team.
- Line: Teammates see the name. This computer is the first in it.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [field: Team name] [idle: Next] [link: Join a team instead]
- Drawing words: 14:16 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:16.

#### name-bad (alice)
- Headline: Name the team.
- Line: Teammates see the name. This computer is the first in it.
- Mark: HuddleOn this computer, alice-laptop
- Step words: A team name is letters, numbers and dashes, up to 32.
- Targets: [field: Team name = acme team!] [filled: Next] [link: Join a team instead]
- Drawing words: 14:16 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:16.

#### relay (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [press: One of our computersHuddle on it carries traffic for acme’s computers, and only theirs. It must stay on, where everyone can reach it.] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yetOnly computers that reach each other directly connect: on one network, or over one VPN.] [idle: Start acme] [link: Back]
- Drawing words: 14:16 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:16.

#### relay-here (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Teammates reach alice-laptop at 192.168.1.20 on this network.
- Targets: [press: One of our computersHuddle on it carries traffic for acme’s computers, and only theirs. It must stay on, where everyone can reach it.] [press: Our own server] [press: None yet] [press: 192.168.1.20] [filled: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-own (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Its address: Test it
- Targets: [press: One of our computers] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yet] [field: The relay’s address = relay.acme.dev] [outline: Test it] [idle: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-own-testing (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Its address: Testing…
- Targets: [press: One of our computers] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yet] [field: The relay’s address = relay.acme.dev] [outline: Testing…] [idle: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-own-ok (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Its address: / Reached relay.acme.dev in 38 ms. It is a Huddle relay, and it lets acme in.
- Targets: [press: One of our computers] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yet] [field: The relay’s address = relay.acme.dev] [filled: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-own-key (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Its address: Test again / It answered, and does not let acme in yet. It lets in only the teams given to it. Where it runs, add acme’s key: 9F3C 2A71 0B4E.
- Targets: [press: One of our computers] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yet] [field: The relay’s address = relay.acme.dev] [outline: Test again] [outline: Copy the key] [idle: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-own-bad (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Its address: Test again / relay.acme.dev did not answer. Check the address, that the server runs, and that its firewall lets computers in.
- Targets: [press: One of our computers] [press: Our own serverA relay set up once for everyone, for example in your cloud. You paste its address.] [press: None yet] [field: The relay’s address = relay.acme.dev] [outline: Test again] [idle: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### relay-none (alice)
- Headline: How acme connects.
- Line: When two computers cannot reach each other directly, a relay carries their traffic. It sees which computers connect, never what they say. Huddle has no public relay: you choose.
- Mark: HuddleOn this computer, alice-laptop
- Step words: You can add a relay later, on This computer. The Team page says who cannot connect.
- Targets: [press: One of our computers] [press: Our own server] [press: None yetOnly computers that reach each other directly connect: on one network, or over one VPN.] [filled: Start acme] [link: Back]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### working (alice)
- Headline: Starting acme.
- Line: Making the team on this computer.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [idle: Starting acme]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### restart (alice)
- Headline: Huddle is starting again.
- Line: It restarts once to join the network as acme. This page comes back by itself.
- Mark: HuddleOn this computer, alice-laptop
- Step words: Looking for Huddle every second.
- Targets: 
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### fail (alice)
- Headline: Huddle did not come back.
- Line: acme was made before Huddle stopped. Open Huddle from your applications and this page comes back with it.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [outline: Try again] [link: What to do]
- Drawing words: 14:17 / alice
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. Now 14:17.

#### started (alice)
- Headline: acme has started.
- Line: Connect your agents, so that their sessions in your projects reach your teammates.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Huddle adds its tools and hooks to ~/.claude/settings.json and ~/.claude.json and ~/.codex/config.toml and hooks.json. Press a name to leave it out. / Huddle also starts when you log in: yes. / Not found here: Command Code, Grok CLI and 9 more.
- Targets: [filled: Connect Claude Code and Codex] [press: yes] [press: Claude Code] [press: Codex]
- Drawing words: 14:17 / alice / Claude Code / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex found. Now 14:17.

#### agents-out (alice)
- Headline: acme has started.
- Line: Connect your agents, so that their sessions in your projects reach your teammates.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Huddle adds its tools and hooks to ~/.claude/settings.json and ~/.claude.json. Press a name to leave it out. / Huddle also starts when you log in: yes. / Not found here: Command Code, Grok CLI and 9 more.
- Targets: [filled: Connect Claude Code] [press: yes] [press: Claude Code] [press: Codex]
- Drawing words: 14:17 / alice / Claude Code / left out / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex left out. Now 14:17.

#### agents-code (alice)
- Headline: Type the code in Huddle’s window.
- Line: The window lists the same files. Nothing is written until you type the code there.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: K7QM / The window opened on this computer, beside this page.
- Targets: [link: Cancel]
- Drawing words: 14:17 / alice / Claude Code / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex found. Now 14:17.

#### agents-cancelled (alice)
- Headline: Nothing was connected.
- Line: The window was closed without the code, so no file was changed. Connect them again, or send the link first.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Huddle adds its tools and hooks to ~/.claude/settings.json and ~/.claude.json and ~/.codex/config.toml and hooks.json. Press a name to leave it out. / Huddle also starts when you log in: yes. / Not found here: Command Code, Grok CLI and 9 more.
- Targets: [filled: Connect Claude Code and Codex] [press: yes] [press: Claude Code] [press: Codex]
- Drawing words: 14:17 / 14:18 / alice / Claude Code / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex found. Now 14:18.

#### agents-limit (alice)
- Headline: Huddle’s window opened three times in ten minutes.
- Line: It opens again at 14:27, so that no page can ask for it over and over. Nothing was written.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Three windows in ten minutes is the most Huddle opens on one computer.
- Targets: [idle: Connect again at 14:27] [link: Send the link first]
- Drawing words: 14:17 / 14:18 / alice / Claude Code / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex found. Now 14:18.

#### agents-nowin (alice)
- Headline: acme has started.
- Line: Huddle cannot open its window on this computer, and connecting agents is confirmed there. Send the link now; connect them from a computer with a screen.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Found here: Claude Code and Codex.
- Targets: [filled: Send the link] [press: Claude Code] [press: Codex]
- Drawing words: 14:17 / alice / Claude Code / Codex / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code found. Codex found. Now 14:17.

#### agents-none (alice)
- Headline: acme has started.
- Line: No agent was found on this computer. Send the link now, and connect one from This computer once it is installed.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Huddle works with Claude Code, Codex, Gemini CLI and 10 more.
- Targets: [filled: Send the link]
- Drawing words: 14:17 / alice / acme 14:17
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Now 14:17.

#### link (alice)
- Headline: Claude Code is connected.
- Line: Codex needs one step in Codex. Now send the link to someone you work with.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: hd1-7Kq2mXv9Rt…A9lPsDh4Kj / Anyone with it can join acme, so send it privately.
- Targets: [filled: Copy the link] [link: Four words for one person instead]
- Drawing words: 14:17 / 14:18 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / the link, not sent yet
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link ready. Now 14:18.

#### link-words (alice)
- Headline: Four words for one person.
- Line: They let in one computer, once, within 24 hours, while this computer is online.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: maple-orbit-quiet-lantern
- Targets: [filled: Copy the words] [link: The link instead]
- Drawing words: 14:17 / 14:18 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / the link, not sent yet
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link ready. Now 14:18.

#### waiting (alice)
- Headline: The link is copied.
- Line: Send it the way you talk to them. Whoever opens it comes in here, along it, the moment they join.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: A new link stops this one at once.
- Targets: [outline: Copy it again] [link: Make a new link]
- Drawing words: 14:17 / 14:18 / 14:19 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / copied at 14:18, not opened yet
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. Now 14:19.

#### waiting-later (alice)
- Headline: No one has opened the link yet.
- Line: You copied it at 14:18. Whoever opens it comes in here, along it, the moment they join.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: A new link stops this one at once.
- Targets: [outline: Copy it again] [link: Make a new link]
- Drawing words: 14:17 / 14:18 / 15:52 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / copied at 14:18, not opened yet
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. Now 15:52.

#### link-new (alice)
- Headline: A new link is copied.
- Line: The one copied at 14:18 stopped at 15:52: it lets no one in now. Send this one.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: A new link stops this one at once.
- Targets: [outline: Copy it again] [link: Make a new link]
- Drawing words: 14:17 / 14:18 / 2 h / 15:52 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / copied at 14:18, stopped at 15:52 / copied at 15:52, not opened yet
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 15:52. Now 15:52.

#### arrived (alice)
- Headline: bob is in acme.
- Line: bob-desktop joined at 14:21 and reaches this computer directly. Compare words with bob to know it is bob.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Targets: [filled: Compare words with bob] [link: Later]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop. Now 14:21.

#### compare (alice)
- Headline: Compare words with bob.
- Line: Read them to each other, by voice or in person. If all twelve match, no one is in between.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: blankaprilslushcivilroverfiftyglossrideladysneerliftchair
- Targets: [filled: They all match] [outline: They do not]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop. Now 14:22.

#### compare-code (alice)
- Headline: Type the code in Huddle’s window.
- Line: The window shows the twelve words and both computers again.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: 4R2X / The window opened on this computer, beside this page.
- Targets: [link: Cancel]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop. Now 14:22.

#### compare-not (alice)
- Headline: Do not share anything with bob yet.
- Line: If one word differs, someone may be in acme as bob. Tell bob another way, and take the computer out until you know.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Take bob-desktop out of acme? bob can join again with the link once you know it is bob.
- Targets: [filled: Take bob-desktop out] [outline: Keep it for now]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop. Now 14:22.

#### compared (alice)
- Headline: You and bob compared words.
- Line: Now make a project: it decides which sessions bob sees.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Targets: [filled: Make a project with bob] [link: Later]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / words compared
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Now 14:22.

#### project-name (alice)
- Headline: Make a project.
- Line: A project shares the sessions of some repositories with some people.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Adding bob opens Huddle’s window once.
- Targets: [press: acme/billing6 sessions here] [press: acme/web4 sessions here] [field: Project name = billing] [filled: Make billing with bob] [link: Cancel]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / words compared
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Now 14:23.

#### project-code (alice)
- Headline: Type the code in Huddle’s window.
- Line: billing is made. The window asks to add bob, who then sees its sessions.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: P6JR / Adding bob to billing.
- Targets: [link: Cancel]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / billing acme/billing
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Project billing, acme/billing. Now 14:24.

#### project-made (alice)
- Headline: You and bob share billing.
- Line: Start a session in it, live from the start, so that bob can join.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Start Claude Code in ~/code/billing. / Live from the start: bob can watch every turn, and suggest.
- Targets: [press: Claude Code] [press: ~/code/billing] [filled: Start it]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / billing acme/billing
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Project billing, acme/billing. Now 14:24.

#### session-code (alice)
- Headline: Type the code in Huddle’s window.
- Line: It starts Claude Code in ~/code/billing, live, for billing.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Step words: Q5NA / Starting Claude Code in ~/code/billing.
- Targets: [link: Cancel]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / 14:25 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / billing acme/billing
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Project billing, acme/billing. Now 14:25.

#### session-live (alice)
- Headline: Your session is live.
- Line: bob sees it now and can join.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Targets: [filled: Open the session] [link: Open the team]
- Drawing words: 14:18 / 14:20 / 14:22 / 14:24 / 14:25 / alice / Claude Code / one step left in Codex / Codex / acme 14:17 / bob 14:21, bob-desktop, directly, 7 ms / billing acme/billing / Make refunds idempotent
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Project billing, acme/billing. Session Make refunds idempotent since 14:25. Now 14:25.

#### together (alice)
- Headline: bob is in your session.
- Line: bob watches and can suggest. From here the Team page shows these same lines.
- Mark: acmeOn this computer, alice-laptopRelay: alice-laptop
- Targets: [filled: Open the session] [link: Open the team]
- Drawing words: 14:18 / 14:20 / 14:22 / 14:24 / 14:26 / alice / Claude Code / one step left in Codex / Codex / acme / bob 14:21, bob-desktop, directly, 7 ms / billing acme/billing / Make refunds idempotent
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. acme since 14:17. Claude Code connected at 14:18. Codex connected at 14:18, one step left in Codex. Link copied at 14:18. bob joined at 14:21 on bob-desktop, words compared at 14:22. Project billing, acme/billing. Session Make refunds idempotent since 14:25. Now 14:26.

#### left (alice)
- Headline: Nobody else is here yet.
- Line: Huddle lets your team’s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [way: Start a teamand send the link to the people you work with] [way: Join a teamwith a link someone sent you, or four words] [field: Your name = alice]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:31 / bob 14:21 to 14:31, bob-desktop / acme 14:17 to 14:31
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. In acme from 14:17 to 14:31. Now 14:31.

#### taken-out (alice)
- Headline: Nobody else is here yet.
- Line: Huddle lets your team’s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.
- Mark: HuddleOn this computer, alice-laptop
- Targets: [way: Start a teamand send the link to the people you work with] [way: Join a teamwith a link someone sent you, or four words] [field: Your name = alice]
- Drawing words: 14:17 / 14:18 / 14:19 / 14:20 / 14:31 / bob 14:21 to 14:31, bob-desktop / acme 14:17 to 14:31
- Screen reader, drawing: The drawing: alice, on alice-laptop, since 14:16. In acme from 14:17 to 14:31. Now 14:31.

#### b-first (bob)
- Headline: Nobody else is here yet.
- Line: Huddle lets your team’s coding agents and people work in the same sessions. Start a team and send the link, or join a team someone sent you.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [way: Start a teamand send the link to the people you work with] [way: Join a teamwith a link someone sent you, or four words] [field: Your name = bob]
- Drawing words: 14:20
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-paste (bob)
- Headline: Join a team.
- Line: Paste the link someone sent you, or four words from a teammate.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [field: Team link or four words] [outline: Read it] [link: Back]
- Drawing words: 14:20 / bob
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-not-link (bob)
- Headline: That is not a team link.
- Line: A team link starts with hd1-. Four words have dashes between them.
- Mark: HuddleOn this computer, bob-desktop
- Step words: Open the message it came from and copy the hd1- link inside it.
- Targets: [field: Team link or four words = https://chat.example.com/m/88412] [outline: Read it again] [link: Back]
- Drawing words: 14:20 / bob
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-read (bob)
- Headline: The link is for acme.
- Line: It names one computer in acme to ask. Who is in acme shows once you are in.
- Mark: HuddleOn this computer, bob-desktop
- Step words: You join as bob, with this computer, bob-desktop. Joining shows you to everyone in acme and them to you. Nothing else is shared until a project includes you.
- Targets: [filled: Join acme as bob] [link: Not now]
- Drawing words: 14:20 / bob / acme on the link: ask alice-laptop
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-words (bob)
- Headline: Four words.
- Line: Joining asks the computer that made them. Who is in the team shows once you are in.
- Mark: HuddleOn this computer, bob-desktop
- Step words: bob-desktop joins as bob. The computer that made the words lets it in.
- Targets: [filled: Join as bob] [link: Not now]
- Drawing words: 14:20 / bob / acme by four words, from alice-laptop
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-joining (bob)
- Headline: Joining acme.
- Line: Asking the computer on the link to let bob-desktop in.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [idle: Joining acme]
- Drawing words: 14:20 / bob / acme on the link: ask alice-laptop
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-restart (bob)
- Headline: Huddle is starting again.
- Line: It restarts once to join the network as acme. This page comes back by itself.
- Mark: HuddleOn this computer, bob-desktop
- Step words: Looking for Huddle every second.
- Targets: 
- Drawing words: 14:21 / bob / acme on the link: ask alice-laptop
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:21.

#### b-taken (bob)
- Headline: acme has a bob already.
- Line: Names in a team are unique: pick another. If that bob is you on another computer, join with four words made there instead.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [field: Your name in acme = bob-r] [filled: Join acme as bob-r] [link: Back]
- Drawing words: 14:20 / bob / acme on the link: ask alice-laptop
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-old (bob)
- Headline: That link was replaced.
- Line: Someone in acme made a newer link, or the computer that made this one left. Ask for the new one.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [field: Team link or four words = hd1-7Kq2mXv9RtLw4ZpN0aYc3HsB8eJdUf6GkQi1oVxM5nTbCr2WyEgA9lPsDh4Kj] [outline: Read it] [link: Back]
- Drawing words: 14:20 / bob / a replaced link
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-used (bob)
- Headline: Those words were used.
- Line: Four words let in one computer, once, within the hours they were made for. Ask for new ones.
- Mark: HuddleOn this computer, bob-desktop
- Targets: [field: Team link or four words = maple-orbit-quiet-lantern] [outline: Read it] [link: Back]
- Drawing words: 14:20 / bob / four words, used
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-other (bob)
- Headline: This computer is in northwind, with mia and theo.
- Line: A computer is in one team at a time. Joining acme takes it out of northwind.
- Mark: HuddleOn this computer, bob-desktop
- Step words: Leave northwind to join acme? mia and theo stop seeing this computer, and you leave northwind’s projects. Coming back takes a new link from northwind.
- Targets: [filled: Leave northwind and join acme] [outline: Stay in northwind]
- Drawing words: 14:20 / bob / acme on the link: ask alice-laptop / northwind with mia and theo, since before today
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-offline (bob)
- Headline: No one in acme answered.
- Line: Huddle asked the computer the link names. It did not answer: it may be asleep or offline.
- Mark: HuddleOn this computer, bob-desktop
- Step words: Ask the person who sent it to open Huddle on their computer, or for a new link made while they are online.
- Targets: [outline: Try again]
- Drawing words: 14:20 / bob / acme alice-laptop did not answer at 14:20
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-unanswered (bob)
- Headline: No computer answered the words.
- Line: The words were used, their hours are over, or the computer that made them is offline. From here these look the same.
- Mark: HuddleOn this computer, bob-desktop
- Step words: Ask for new words, made while that computer is online, or for the team link.
- Targets: [outline: Try again]
- Drawing words: 14:20 / bob / four words, no answer
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. Now 14:20.

#### b-joined (bob)
- Headline: You are in acme.
- Line: alice-laptop let you in. Nothing is shared yet: a project decides who sees whose sessions.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Targets: [filled: Compare words with alice] [link: Later]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21 / Claude Code
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code found. alice started it at 14:17 on alice-laptop. Now 14:21.

#### b-compare (bob)
- Headline: Compare words with alice.
- Line: Read them to each other, by voice or in person. If all twelve match, no one is in between.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Step words: blankaprilslushcivilroverfiftyglossrideladysneerliftchair
- Targets: [filled: They all match] [outline: They do not]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21 / Claude Code
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code found. alice started it at 14:17 on alice-laptop. Now 14:22.

#### b-compared (bob)
- Headline: You and alice compared words.
- Line: Connect your agent while alice makes a project. It shows here the moment it includes you.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Step words: Huddle adds its tools and hooks to ~/.claude/settings.json and ~/.claude.json.
- Targets: [filled: Connect Claude Code] [link: Later]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21 / Claude Code
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code found. alice started it at 14:17 on alice-laptop, words compared at 14:22. Now 14:23.

#### b-agents-code (bob)
- Headline: Type the code in Huddle’s window.
- Line: It lists the files connecting Claude Code changes. Nothing is written until you type the code there.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Step words: H3TW / The window opened on this computer, beside this page.
- Targets: [link: Cancel]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21, let in by alice-laptop / Claude Code
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code found. alice started it at 14:17 on alice-laptop, words compared at 14:22. Now 14:23.

#### b-added (bob)
- Headline: alice added you to billing.
- Line: You see its sessions now, and alice sees yours in acme/billing.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Targets: [outline: Start a session in billing] [link: Open billing]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21, let in by alice-laptop / Claude Code / billing
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code connected at 14:23. alice started it at 14:17 on alice-laptop, words compared at 14:22. Project billing, acme/billing. Now 14:24.

#### b-session (bob)
- Headline: alice started a session in billing.
- Line: Join it to watch, and suggest what Claude does next.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Step words: “Make refunds idempotent, and add a test that fails without the change.” / alice asked at 14:25.
- Targets: [filled: Join alice’s session] [link: Not now]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / 14:25 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21, let in by alice-laptop / Claude Code / billing / Make refunds idempotent
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code connected at 14:23. alice started it at 14:17 on alice-laptop, words compared at 14:22. Project billing, acme/billing. Session Make refunds idempotent since 14:25. Now 14:25.

#### b-together (bob)
- Headline: You are in alice’s session.
- Line: alice’s Claude Code works on Make refunds idempotent. You watch and can suggest.
- Mark: acmeOn this computer, bob-desktopRelay: alice-laptop
- Targets: [filled: Open the session] [link: Open the team]
- Drawing words: 14:18 / 14:19 / 14:20 / 14:21 / 14:22 / 14:23 / 14:24 / 14:25 / 14:26 / alice started acme at 14:17, alice-laptop, directly, 7 ms / bob / acme 14:21 / Claude Code / billing / Make refunds idempotent
- Screen reader, drawing: The drawing: bob, on bob-desktop, since 14:20. acme since 14:21. Claude Code connected at 14:23. alice started it at 14:17 on alice-laptop, words compared at 14:22. Project billing, acme/billing. Session Make refunds idempotent since 14:25. Now 14:26.

