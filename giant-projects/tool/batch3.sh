#!/bin/bash
# batch3.sh <mode: l|d|n> : one mode's pictures (l = 1440 light, d = 1440 dark, n = 720 light)
cd "$(dirname "$0")"; export NODE_PATH=$(npm root -g); O=../pictures3; m=$1
case $m in l) W=1440; export DARK=;; d) W=1440; export DARK=1;; n) W=720; export DARK=;; esac
S="HUD.nav.session(HUD.core.view().sessions.find(s=>s.label==='seer-content').id)"
T="[...document.querySelectorAll('#map button.ask')].find(b=>b.dataset.id==='10').click()"
F="HUD.parts.openFolder('acme/sentry','static/app/views/dashboards')"
run(){ timeout 55 node shot.js "$@"; }
run $O/$m-01-day-two.png "world=two" $W & run $O/$m-02-day-five.png "world=five" $W; wait
run $O/$m-03-day-twenty.png "world=twenty" $W & run $O/$m-04-day-lead.png "world=twenty&lead=1" $W; wait
run $O/$m-05-folder.png "world=twenty" $W "$F" & run $O/$m-06-find.png "world=twenty" $W "key:/;;type:inbox;;wait:500"; wait
run $O/$m-07-session-508.png "world=twenty" $W "$S" & run $O/$m-08-turn-431.png "world=twenty" $W "$S;;wait:900;;$T;;wait:600"; wait
run $O/$m-09-back-after-3-days.png "world=twenty&as=eli" $W & PAGE=today.html run $O/$m-10-today-page-twenty.png "world=twenty" $W; wait
