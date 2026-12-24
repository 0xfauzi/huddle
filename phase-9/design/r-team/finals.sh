set -e
run(){ NODE_PATH=$(npm root -g) node shoot.js "$@" >/dev/null; }
run "idea1 idea2 idea3" 1440 final light 2
run "five two-new two-second two-deep alone twenty fifty away joined drive removed passed compared five:open=person~bob five:open=held five:open=compare~bob five:open=compare~bob:click=They~all~match compared:open=compare~bob:done=1 five:open=person~bob:click=Take~bob~out~of~acme five:open=invite away:open=person~dana twenty:find=gr" 1440 final light 2
run "five two-new two-second two-deep alone twenty fifty away five:open=person~bob" 720 final light 2
run "five two-new two-second two-deep alone twenty fifty away five:open=held five:open=person~bob" 400 final light 2
run "five two-new two-deep twenty fifty five:open=person~bob" 1440 final dark 2
run "five two-new two-deep twenty" 400 final dark 2
