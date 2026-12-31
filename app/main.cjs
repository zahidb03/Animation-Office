const {app,BrowserWindow,dialog,ipcMain,Menu,Tray,Notification,session,protocol,net,nativeImage,safeStorage}=require('electron')
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {office,stages,eligible}=require('./store.cjs'),{importMedia}=require('./media.cjs')
const smoke=process.argv.includes('--office-smoke')
const root=smoke?fs.mkdtempSync(path.join(require('os').tmpdir(),'OfficeSmoke-')):'F:\\Animation Office'
if(smoke)app.setPath('userData',root)
protocol.registerSchemesAsPrivileged([{scheme:'studio',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}])
let store,win,tray,quitting=false,config,syncing=false,updates={},status='NOT TESTED',micUntil=0
const index=path.join(__dirname,'office.html')
const allowed=e=>e.sender===win.webContents&&e.senderFrame.url===pathToFileURL(index).href
const cfg=()=>path.join(app.getPath('userData'),'bridge.json')
const origin='https://animation-office.zahidsabir03.workers.dev'
const crypto=require('node:crypto')
const pairPath=()=>path.join(app.getPath('userData'),'pair-v1.bin')
function pairing(){
 if(!safeStorage.isEncryptionAvailable())throw Error('Windows encryption unavailable')
 if(!fs.existsSync(pairPath()))fs.writeFileSync(pairPath(),safeStorage.encryptString(crypto.randomBytes(32).toString('hex')),{flag:'wx'})
 const encrypted=fs.readFileSync(pairPath())
 const digest=crypto.createHash('sha256').update(safeStorage.decryptString(encrypted)).digest('hex')
 return {digest,encrypted}
}
function loadOffice(){
 const state=store.read()
 const list=store.file('Community/hire-records.json')
 const rows=fs.existsSync(list)?JSON.parse(fs.readFileSync(list,'utf8').replace(/^\uFEFF/,'')):[]
 if(state&&(state.candidate||rows.length)&&!state.reservationsVersion){
  store.write('Agents/before-onboarding-'+Date.now()+'.json',JSON.stringify(state))
  state.reservationsVersion=1
 }
 return state?require('./onboarding.cjs').migrate(state,rows):null
}
function notify(message){
 if(!win||win.isDestroyed())return
 win.webContents.send('changed',message)
 if(!win.isVisible()&&Notification.isSupported()&&!smoke)new Notification({title:'Animation Office',body:message}).show()
}
function files(rel){
 if(/^Community\/Reviews\/[a-f0-9]{64}\.mp4$/.test(rel))return store.file(rel)
 if(!/^(Reference\/[a-f0-9-]{36}\/(source\.(mov|mp4|mkv|webm|png|jpg|jpeg)|contact.jpg|thumb.jpg)|Community\/Tasks\/[a-f0-9-]{36}\/(note|reply)\.webm)$/.test(rel))throw Error('Unknown media')
 return store.file(rel)
}
async function sync(){
 if(!config||syncing)return
 syncing=true
 const active=config
 let reviewErrors=[]
 try{
  const result=await require('./reviews.cjs').reviewCycle(store,async payload=>{
   if(config!==active||active.url!==origin)throw Error('Verify device connection')
   const res=await fetch(origin+'/reviews',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+safeStorage.decryptString(Buffer.from(active.secret,'base64')),'Content-Type':'application/json'},body:JSON.stringify(payload)})
   if(!res.ok)throw Error('Review endpoint HTTP '+res.status)
   if(config!==active)throw Error('Disconnected')
   return res.json()
  },notify)
  reviewErrors=result.errors
  if(!reviewErrors.length&&store.read()?.agents.some(a=>a.application))status='Review sync complete'
  if(result.changed)notify('Reviews updated')
  for(let j of store.jobs()){
   if(j.reply||j.payload.after&&!store.jobs().find(a=>a.id===j.payload.after)?.reply)continue
   const p=j.payload
   let job
   if(j.remote==='pending'){
    let media=p.input_files.map(rel=>{
     const f=files(rel)
     if(fs.statSync(f).size>1050000)throw Error('Attachment exceeds 1 MB. Use file bridge.')
     return {rel,base64:fs.readFileSync(f,'base64')}
    })
    job={...p,media,chat:(store.read().logs[p.room]||[]).slice(-6).map(m=>({i:m.i,text:m.text.slice(0,500)})),memory:store.memory(p.desk).text.slice(-2000)}
   }
   const res=await fetch(config.url+'/sync',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+safeStorage.decryptString(Buffer.from(config.secret,'base64')),'Content-Type':'application/json'},body:JSON.stringify({id:j.id,job})})
   if(!res.ok)throw Error('HTTP '+res.status)
   let result=await res.json()
   if(result.id!==j.id||!Array.isArray(result.updates))throw Error('Wrong sync response')
   store.mark(j.id,result.claimed?'claimed':'sent')
   status=result.claimed?'Muse claimed task':'Server saved · Muse pending'
   if(result.updates.length){
    updates[j.id]=result.updates
    store.write('Community/Tasks/'+j.id+'/updates.json',JSON.stringify(result.updates))
   }
   if(result.reply&&result.reply.task_id===j.id&&store.accept(result.reply))status='Connected · reply received'
  }
 }catch(e){status='Sync failed · '+e.message}
 finally{syncing=false;if(reviewErrors.length)status=reviewErrors[0];notify(status)}
}
async function handle(e,action,x){
 if(!allowed(e))throw Error('Unknown window')
 switch(action){
 case 'save':return store.save(x)
 case 'draft':return store.save(x,true)
 case 'mic':micUntil=Date.now()+10000;return true
 case 'getMemory':return store.memory(x)
 case 'memory':return store.memory(x.i,x.text,x.expected)
 case 'hire':return eligible(x)
 case 'send':{const r=store.enqueue(x);notify('Pending · #'+r.n);return r}
 case 'poll':return {status,linked:!!config,updates,reviews:(store.read()?.agents||[]).filter(a=>a.application?.remote),jobs:store.jobs().map(j=>({...j,audio:fs.existsSync(files('Community/Tasks/'+j.id+'/reply.webm'))}))}
 case 'retry':store.reconcile();await sync();return status
 case 'pair-id':return {origin,fingerprint:pairing().digest}
 case 'pair':{
  const {encrypted}=pairing()
  const res=await fetch(origin+'/device/check',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+safeStorage.decryptString(encrypted)},body:'{}'})
  if(!res.ok||!(await res.json()).authorized)throw Error('Device not approved. Update Worker and verify DEVICE_FINGERPRINT.')
  const result=await dialog.showMessageBox(win,{message:'Sync candidate names and IDs, tasks, recent messages, memory summaries, sheets and voice notes with '+origin+'? Verified Muse passes will activate desks automatically.',buttons:['Cancel','Enable sync'],cancelId:0,defaultId:0})
  if(result.response!==1)return 'Cancelled'
  let next={url:origin,secret:encrypted.toString('base64')}
  fs.writeFileSync(cfg(),JSON.stringify(next))
  config=next;status='Device verified · Muse pending';await sync();return status
 }
 case 'connect':{
  if(!x){config=null;fs.rmSync(cfg(),{force:true});status='NOT TESTED';return}
  throw Error('Use device pairing')
 }
 case 'media':{
  let src=x.link
  if(src&&!/^https:\/\//i.test(src))throw Error('Use HTTPS')
  if(!src){
   let pick=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Video or image',extensions:['mp4','mov','webm','mkv','png','jpeg','jpg']}]})
   if(pick.canceled)return
   src=pick.filePaths[0]
  }
  return importMedia(store,src,x.caption)
 }
 default:throw Error('Invalid action')
 }
}
if(!app.requestSingleInstanceLock())app.quit()
app.on('second-instance',()=>win?.show())
app.on('before-quit',()=>{quitting=true})
app.on('will-quit',()=>store?.close())
app.whenReady().then(async()=>{
 if(!smoke&&(await dialog.showMessageBox({message:'Open F:\\Animation Office and create missing workspace folders?',buttons:['Open office','Cancel'],cancelId:1})).response!==0)return app.quit()
 if(!fs.existsSync(path.parse(root).root))throw Error('Connect drive F: and restart.')
 store=office(root,notify)
 if(fs.existsSync(cfg()))config=JSON.parse(fs.readFileSync(cfg(),'utf8'))
 for(let j of store.jobs()){
  let f=store.file('Community/Tasks/'+j.id+'/updates.json')
  if(fs.existsSync(f))try{let rows=JSON.parse(fs.readFileSync(f));if(Array.isArray(rows))updates[j.id]=rows}catch{}
 }
 protocol.handle('studio',req=>{
  try{return net.fetch(pathToFileURL(files(new URL(req.url).pathname.slice(1))).href,{headers:req.headers})}
  catch{return new Response(null,{status:404})}
 })
 session.defaultSession.setPermissionRequestHandler((wc,type,cb,d)=>{
  if(wc!==win?.webContents||type!=='media'||Date.now()>micUntil||!d.mediaTypes?.includes('audio')||d.mediaTypes.includes('video'))return cb(false)
  micUntil=0
  cb(dialog.showMessageBoxSync(win,{message:'Allow microphone for this voice note session?',buttons:['Deny','Allow'],cancelId:0})===1)
 })
 ipcMain.on('init',e=>{e.returnValue=allowed(e)?{state:loadOffice(),stages}:null})
 ipcMain.handle('office',handle)
 win=new BrowserWindow({show:!smoke,width:1460,height:920,minWidth:1060,minHeight:720,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}})
 win.on('minimize',()=>win.hide())
 win.on('hide',()=>win.webContents.send('changed','HIDE'))
 const icon=nativeImage.createFromPath(process.execPath)
 tray=new Tray(icon.isEmpty()?await app.getFileIcon(process.execPath):icon)
 tray.setToolTip('Animation Office')
 const open=()=>{win.restore();win.show();win.focus()}
 tray.on('click',open)
 tray.setContextMenu(Menu.buildFromTemplate([{label:'Open office',click:open},{label:'Sync now',click:sync},{label:'Quit',click:()=>app.quit()}]))
 setInterval(()=>{store.reconcile();sync()},300000)
 await win.loadFile(index)
 if(smoke){
  const result=await win.webContents.executeJavaScript(`(async()=>{
   await saves
   await profile(0)
   document.querySelector('[name="memory"]').value='Fixture memory'
   document.querySelector('#profileForm').requestSubmit()
   await new Promise(r=>setTimeout(r,350))
   modal.close()
   await talk(0,'Fixture message')
   return {count:document.querySelectorAll('.person').length,bridge:!!window.officeAPI}
  })()`)
  if(store.memory(0).text!=='Fixture memory'||!store.read().logs[0].length)throw Error('UI save failed')
  const task=store.jobs()[0]
  store.write('Community/Tasks/'+task.id+'/reply.json',JSON.stringify({task_id:task.id,agent:task.payload.agent,status:'done',message:'Synthetic smoke fixture'}))
  for(let i=0;i<40&&store.read().logs[0].length<2;i++)await new Promise(r=>setTimeout(r,150))
  if(store.read().logs[0].length!==2||tray.isDestroyed()||win.isVisible())throw Error('Background watcher failed')
  console.log('Hidden window + tray: reply file imported once')
  console.log(JSON.stringify({result,tray:!tray.isDestroyed()}))
  if(result.count!==5||!result.bridge)throw Error('UI failed')
  await require('./smoke.cjs')(store,win,importMedia)
  if(app.isPackaged){
   for(const name of ['ffmpeg','ffprobe']){
    require('node:child_process').execFileSync(path.join(process.resourcesPath,'tools',name+'.exe'),['-version'],{windowsHide:true})
   }
   console.log('PACKAGED_SMOKE_OK')
  }
  app.quit()
 }else sync()
}).catch(e=>{if(!smoke)dialog.showErrorBox('Office failed',e.message);console.error(e);app.exit(1)})
