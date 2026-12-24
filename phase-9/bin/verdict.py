import json,sys
s=json.load(open(sys.argv[1])); r=s.get('result',s) if isinstance(s,dict) else s
if isinstance(r,str): r=json.loads(r)
for g in r:
    b=g.get('built') or {}; v=g.get('verdict') or {}
    print('=====',g['group'],'pass',v.get('pass'),'fails',len(v.get('fails',[])))
    if '-b' in sys.argv:
        for k in ('still_different','not_done'):
            for x in b.get(k,[]): print('  ',k,':',x)
        print('  landed:',b.get('landed'))
    for f in v.get('fails',[]): print('-',f['state'],f['width'],'\n   PROTO:',f['prototype'],'\n   REAL:',f['real'],'\n   FIX:',f['fix'])
    json.dump(v.get('fails',[]),open('$SCRATCH/p9/par/wf/list-'+g['group'].replace(' ','-').replace(',','')+'.json','w'),indent=1,ensure_ascii=False)
