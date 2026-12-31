const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {office,eligible,stages}=require('../app/store.cjs')
const {importMedia,binary}=require('../app/media.cjs')
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'Animation-test-'))
 let state={agents:['Agent 4','Agent 5','Agent 3','Agent 1','Arslan'].map(name=>({name})),logs:{'-1':[{i:-1,text:'Pehla shot',t:Date.now()}]}}
 let s=office(root)
 t.after(()=>{try{s.close()}catch{}})
 assert.equal(s.save(state),'Saved')
 return {s,state,root}
}
test('memory conflict, chat export and SQLite restart',t=>{
 let {s,root}=setup(t)
 s.memory(0,'Neela rang','')
 assert.throws(()=>s.memory(0,'Overwrite',''))
 assert.match(fs.readFileSync(s.file('CHATBOX.md'),'utf8'),/Pehla shot/)
 assert.throws(()=>s.file('../secret'))
 s.close()
 const next=office(root)
 assert.equal(next.memory(0).text,'Neela rang')
 assert.equal(next.read().logs[-1][0].text,'Pehla shot')
 next.close()
})
test('Generate and import audio/video, reject incomplete tests, approve one hire',async t=>{
 let {s,state}=setup(t)
 let src=s.file('Editing/fixture.mp4')
 require('node:child_process').execFileSync(binary('ffmpeg'),['-v','error','-f','lavfi','-i','testsrc=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=490','-t','3','-pix_fmt','yuv420p','-c:v','libx264','-c:a','aac',src],{windowsHide:true})
 let x=await importMedia(s,src,'Test video')
 assert.ok(x.audio&&x.duration>2)
 for(let item of [x.thumb,x.sheet,x.clip,x.dir+'/DETAILS.md'])assert.ok(fs.statSync(s.file(item)).size>0)
 let c={cv:'fixture',minutes:25,results:Object.fromEntries(stages.map(k=>[k,{pass:true,note:'test'}])),review:{ref:x.id,frames:true,audio:false,pass:true,rating:8}}
 assert.equal(eligible(c),false)
 state.agents.push({name:'Fixture',application:c,desk:{floor:2,number:1},salary:60})
 assert.throws(()=>s.save(state))
 c.review.audio=true;c.id='sample';c.review.candidate=c.id
 state.references=[{id:x.id,review:c.review}]
 assert.equal(s.save(state),'Saved')
 assert.equal(s.read().agents[5].salary,60)
})
test('background watcher accepts a correlated reply only once',async t=>{
 const {s}=setup(t)
 let {id}=s.enqueue({i:0,r:-1,text:'Test'})
 let job=s.jobs()[0]
 let r={agent:'Agent 4',task_id:id,status:'done',message:'Test fixture'}
 assert.throws(()=>s.accept({...r,agent:'Wrong'}))
 assert.equal(job.exported,1)
 fs.writeFileSync(s.file('Community/Tasks/'+id+'/reply.json'),JSON.stringify(r))
 for(let n=0;n<50&&!s.jobs()[0].reply;n++)await new Promise(done=>setTimeout(done,100))
 assert.equal(s.jobs()[0].reply.message,r.message)
 assert.equal(s.accept(r),false)
})
test('Device fingerprint approves one device, not another device or an MCP session',async()=>{
 const worker=(await import('../mcp-server/worker.mjs')).default
 const {randomBytes,createHash}=require('node:crypto')
 const device=randomBytes(32).toString('hex')
 const env={DEVICE_FINGERPRINT:createHash('sha256').update(device).digest('hex'),MUSE_KEY:'test-only'}
 const send=(token,route='/device/check')=>worker.fetch(new Request('https://office.invalid'+route,{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'}),env)
 assert.equal((await send(device)).status,200)
 assert.equal((await send(device,'/mcp')).status,401)
 assert.equal((await send(env.DEVICE_FINGERPRINT)).status,401)
 assert.equal((await send(randomBytes(32).toString('hex'))).status,401)
 delete env.DEVICE_FINGERPRINT
 assert.equal((await send(device)).status,401)
})
test('Legacy applicant keeps evidence and each seat is reserved only once',()=>{
 const {migrate}=require('../app/onboarding.cjs')
 const state={agents:Array.from({length:5},(_,i)=>({name:'Test'+i})),candidate:{agent:'Example',salary:'42',results:{CV:{pass:true}}},logs:{}}
 const list=[{name:'Example'},{name:'Applicant'}]
 migrate(state,list);migrate(state,list)
 assert.equal(state.agents.length,7)
 assert.equal(state.agents[5].salary,42)
 assert.equal(state.agents[5].application.results.CV.pass,true)
 assert.equal(state.agents[6].salary,null)
 assert.equal(state.agents[6].pending,true)
 assert.equal(eligible(state.agents[5].application),false)
})
test('MCP initialize, access boundaries, claim and reply with a local SQLite adapter',async()=>{
 let worker=(await import('../mcp-server/worker.mjs')).default
 const db=new (require('node:sqlite').DatabaseSync)(':memory:')
 db.exec(fs.readFileSync(path.join(__dirname,'../mcp-server/schema.sql'),'utf8'))
 const env={MUSE_KEY:'fixture-muse',DEVICE_KEY:'fixture-device',DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {run:()=>({meta:stmt.run(...args)}),first:()=>stmt.get(...args)||null,all:()=>({results:stmt.all(...args)})}}}}}}
 async function post(route,body,key=route==='sync'?env.DEVICE_KEY:env.MUSE_KEY){
 return (await worker.fetch(new Request('https://test.invalid/'+route,{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(body)}),env)).json()
 }
 let id=crypto.randomUUID()
 assert.equal((await post('mcp',{},env.DEVICE_KEY)).error,'Unauthorized')
 assert.equal((await post('mcp',{id:1,method:'initialize'})).result.serverInfo.name,'animation-office')
 const call=(name,args={})=>post('mcp',{method:'tools/call',id:3,params:{name,arguments:args}})
 await post('sync',{id,job:{id,agent:'Agent 5'}})
 assert.ok((await call('claim_task')).result.content[0].text.includes(id))
 await call('post_reply',{task_id:id,status:'done',message:'fixture result'})
 assert.equal((await post('sync',{id})).reply.message,'fixture result')
 db.close()
})
