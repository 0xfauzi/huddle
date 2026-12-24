import json,sys
s=json.load(open(sys.argv[1])); r=s.get('result',s)
if isinstance(r,str): r=json.loads(r)
for g in r:
    c=g['check']; print('=====',g['group'],'closed',len(c['closed']))
    for o in c['open']: print('OPEN',o['point'],'\n  EV:',o['evidence'],'\n  FIX:',o['fix'])
    for b in c['broken_by_this']: print('BROKEN',b)
    print('not done',g['built']['not_done'])
