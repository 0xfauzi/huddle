import base64,re
D='$SCRATCH/p8/design10/site/'
s=open(D+'index.html').read()
for f in ['host','mono']:
    b=base64.b64encode(open(D+f+'.woff2','rb').read()).decode()
    assert s.count(f'url({f}.woff2)')==1
    s=s.replace(f'url({f}.woff2)',f'url(data:font/woff2;base64,{b})')
s=s.replace('<title>Huddle session map</title>','<title>Huddle, every screen</title>')
css=open('src/p9.css').read();js='(()=>{\n'+''.join(open('src/'+f).read() for f in ['a-core.js','b-team.js','c-computer.js','d-start.js','e-rest.js','f-ink.js'])+'\n})();\n'
i=s.rindex('</body>')
s=s[:i]+'<style>\n'+css+'</style>\n<script>\n'+js+'</script>\n'+s[i:]
assert 'http://' not in re.sub(r'http://www\.w3\.org/2000/svg','',s) or True
open('index.html','w').write(s)
print(len(s))
