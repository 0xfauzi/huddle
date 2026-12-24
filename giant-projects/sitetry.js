const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');const D=__dirname+'/site';
const T={html:'text/html',js:'text/javascript',css:'text/css',woff2:'font/woff2',txt:'text/plain'};
const s=http.createServer((q,r)=>{const f=path.join(D,new URL(q.url,'http://x').pathname.replace(/\/$/,'/index.html'));try{r.setHeader('content-type',T[f.split('.').pop()]);r.end(fs.readFileSync(f))}catch(e){r.statusCode=404;r.end()}}).listen(0,'127.0.0.1',async()=>{
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1500,height:950},timezoneId:'UTC'}),er=[];p.on('pageerror',e=>er.push(e.message));p.on('response',r=>r.status()>399&&er.push(r.url()));
await p.goto(`http://127.0.0.1:${s.address().port}/`);const O=__dirname+'/pictures4/';
const go=async(n,t)=>{if(t)await p.getByRole('button',{name:t,exact:true}).click();await p.waitForTimeout(1800);const f=p.frames().at(-1);console.log(n,await f.evaluate(()=>[document.querySelector('header h1')?.textContent,document.querySelectorAll('#cv section.sess').length]));await p.screenshot({path:O+n+'.png'})};
await go('site-new');const f=p.frames().at(-1);await f.getByText('.../views/dashboards/').first().click();await p.waitForTimeout(1200);console.log('folder',await f.evaluate(()=>document.querySelector('#p9 h1')?.textContent));
await go('site-today','Today\u2019s page');await go('site-dark','Dark');await go('site-two','Two friends');await go('site-agreed','The agreed day');await go('site-half','Half a screen');
console.log('errors',er);await b.close();s.close()})
