// Only run by --office-smoke with synthetic SQLite databases and an in-process Worker.
module.exports=async(store,win,connect)=>{
 const assert=require('node:assert/strict')
 const js=code=>win.webContents.executeJavaScript('(async()=>{'+code+'})()')
 const delay=ms=>new Promise(r=>setTimeout(r,ms))
 const worker=(await import('../mcp-server/worker.mjs')).default
 const db=new (require('node:sqlite').DatabaseSync)(':memory:')
 db.exec(require('node:fs').readFileSync(require('node:path').join(__dirname,'../mcp-server/schema.sql'),'utf8'))
 const env={MUSE_KEY:'fixture-muse',DEVICE_KEY:'fixture-device',DB:{prepare(sql){const stmt=db.prepare(sql);return {bind(...a){return {run:()=>({meta:stmt.run(...a)}),first:()=>stmt.get(...a)||null,all:()=>({results:stmt.all(...a)})}}}}}}
 const request=async(route,payload)=> (await worker.fetch(new Request('https://office.invalid'+route,{method:'POST',headers:{Authorization:'Bearer '+(route==='/mcp'?env.MUSE_KEY:env.DEVICE_KEY)},body:JSON.stringify(payload)}),env)).json()
 const tool=async(name,args={},fail=false)=>{
  const r=(await request('/mcp',{method:'tools/call',id:3,params:{name,arguments:args}})).result
  if(fail)return assert.ok(r.isError)
  if(r.isError)throw Error(r.content[0].text)
  return JSON.parse(r.content[0].text)
 }
 const start=Date.now()
 const stamp=s=>console.log(new Date().toISOString(),'+'+(Date.now()-start)+'ms',s)
 async function wait(expr){
  for(let n=0;n<160;n++){if(await js('return !!('+expr+')'))return;await delay(80)}
  throw Error('Timeout '+expr)
 }
 connect(request)
 await wait('board.linked')
 assert.ok(await js("await settings();let ok=!$('#pair')&&!$('#fingerprint')&&$('#connection').className==='online';modal.close();visit(5);return ok"))
 stamp('Local device check, automatic connected UI, no repeated setup PASS')
 const idle=await js("return deskStatus(5)==='idle'&&getComputedStyle(document.querySelector('.figure[data-agent=\"5\"] .leftArm')).animationName==='none'")
 assert.ok(idle)
 stamp('Idle without typing PASS')
 const sent=Date.now()
 await js("$('#message').focus()")
 await win.webContents.insertText('Synthetic input')
 const enter=modifiers=>{for(const type of ['keyDown','char','keyUp'])win.webContents.sendInputEvent({type,keyCode:'Enter',modifiers})}
 enter(['shift'])
 await delay(250)
 assert.ok(await js("return $('#message').value.includes('\\n')&&!$('#send').disabled"))
 await win.webContents.insertText('second')
 enter([])
 await wait("board.jobs.at(-1).remote==='sent'")
 stamp('Shift+Enter, Enter, upload PASS in '+(Date.now()-sent)+'ms')
 const task=await tool('claim_task'),args={task_id:task.id,agent_id:task.agent}
 assert.equal(task.agent,'Fixture 6')
 assert.match(task.instruction,/second/)
 stamp('Local test claim after '+(Date.now()-sent)+'ms from Enter test start')
 const ev=(status,extra={},fail=false)=>tool('post_agent_event',{...args,status,activity_label:'Fixture '+status,tool_name:'read',...extra},fail)
 const done={plan:'Check input',check:'Fixture text compared',output_path:'chat',rating:9,lesson:'Synthetic lesson'}
 await ev('done',done,true)
 await tool('read_memory',{task_id:task.id})
 await ev('thinking',{agent_id:'other'},true)
 await ev('blocked',{},true)
 await ev('done',{},true)
 await tool('post_reply',{task_id:task.id,status:'done',message:'premature'},true)
 stamp('Wrong agent, missing memory, blocker and output, premature reply rejected PASS')
 for(const [status,extra] of Object.entries({thinking:{},working:{tool_name:'file_edit'},streaming:{tool_name:'command'},blocked:{blocker:'Test block',next_action:'Test action'},waiting_permission:{blocker:'Permission',next_action:'Ask'},meeting:{minutes:'Fixture meeting',action_items:'Fixture action'},done})){
  await ev(status,extra)
  await wait("deskStatus(5)==='"+status+"'&&document.querySelector('.nameTag[data-agent=\"5\"] .eventLabel').textContent.length>0")
  if(status==='blocked')assert.ok(await js("return $('#activity').textContent.includes('Test action')"))
  if(status==='working'){
   assert.equal(await js("return getComputedStyle(document.querySelector('.figure[data-agent=\"5\"] .leftArm')).animationName"),'type')
   await tool('heartbeat',args)
   await wait("board.events.at(-1).kind==='heartbeat'")
   assert.ok(await js("let v=board.events.at(-1).v,t=v.heartbeat_at;v.heartbeat_at=new Date(Date.now()-91000).toISOString();refreshTeam();let ok=deskStatus(5)==='offline'&&getComputedStyle(document.querySelector('.figure[data-agent=\"5\"] .leftArm')).animationName==='none';v.heartbeat_at=t;return ok"))
   stamp('Heartbeat received, simulated 91s stale offline and typing stopped PASS')
  }
  stamp('Desk '+status+' PASS')
 }
 const reply=Date.now()
 await tool('post_reply',{task_id:task.id,status:'done',message:'Synthetic test result'})
 await wait("$('#log').textContent.includes('Synthetic test result')")
 stamp('Local reply visible '+(Date.now()-reply)+'ms after post_reply, '+(Date.now()-sent)+'ms total including simulated activity')
 const entry={id:task.id,salary:10,bonus:2,deduction:1,reason:'Fixture'}
 assert.throws(()=>store.events.pay(entry))
 await js("await openOutput(board.jobs.at(-1).n)")
 assert.ok(store.events.list().some(x=>x.kind==='opened'))
 store.events.pay(entry)
 assert.throws(()=>store.events.pay(entry))
 assert.ok(store.read().logs[-4].length)
 stamp('Output chat opened, consultation, duplicate and unopened pay blocked PASS')
 await js(`window.testCtx=new AudioContext();let dest=testCtx.createMediaStreamDestination(),tone=testCtx.createOscillator();tone.connect(dest);tone.start();await testCtx.resume();navigator.mediaDevices.getUserMedia=async()=>dest.stream;$('#record').click()`)
 await wait("call?.recording&&$('#elapsed')?.textContent==='1s'")
 await js("finishCapture(call)")
 await wait('call?.raw?.byteLength>0')
 await js("$('#speak').click()")
 await wait("board.jobs.at(-1).payload.type==='voice_note'&&board.jobs.at(-1).remote==='sent'")
 const voice=await tool('claim_task')
 const base=(await tool('get_reference',{task_id:voice.id})).media[0].base64
 assert.ok(base.length>100)
 await tool('read_memory',{task_id:voice.id})
 await ev('done',{...done,task_id:voice.id})
 await tool('post_reply',{task_id:voice.id,status:'done',message:'Audio fixture',voice_base64:base})
 await wait("$('#log').querySelectorAll('audio').length>=2")
 await js("await testCtx.close();let a=$('#log').querySelector('audio');a.muted=true;await a.play();a.pause()")
 stamp('MediaRecorder synthetic tone, timer, stop, send, returned WebM and chat player PASS. Physical mic NOT TESTED')
 await js("visit(-1);await talk(-1,'Fixture 7 team message');await saves")
 await wait("board.jobs.at(-1).payload.agent==='Fixture 7'&&board.jobs.at(-1).remote==='sent'")
 stamp('Team chat routing PASS')
 await js("await showQueue();if(!$('#queueRows').textContent.includes('Reply received'))throw Error('Queue status missing');modal.close();openRoom(5,true);refreshTeam();pay();modal.close()")
 stamp('Task queue, Inspector and salary view PASS')
 await js("visit(5)")
}
