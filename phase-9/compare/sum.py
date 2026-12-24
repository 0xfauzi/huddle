import json,collections
r=json.load(open('pairs/results.json'));C=collections.Counter();S=collections.defaultdict(collections.Counter)
for k,v in r.items():
    for l in v.get('lines',[]): C[l['kind']]+=1;S[l['kind']][k]+=1
print(len([1 for v in r.values() if 'lines' in v]),'screens measured')
for k in C: print('\n'+k,C[k],'on',len(S[k]),':',' '.join(f'{a}({n})' for a,n in sorted(S[k].items()))[:1100])
