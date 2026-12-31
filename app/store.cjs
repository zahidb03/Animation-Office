const fs=require('node:fs'), path=require('node:path'),{DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const folders=['Reference','Editing','Banayi Videos','Agents','Memories','Skills','Community','Community/Tasks']
const stages=['CV','Interview','Training','Test 1','Test 2','Test 3','Video test','Zahid approval']
function eligible(c){
 return !!(c.cv?.trim()&&c.minutes>0&&stages.every(s=>c.results?.[s]?.pass===true&&c.results[s].note?.trim())&&c.review?.frames&&c.review?.audio&&c.review?.pass&&Number.isFinite(c.review.rating)&&c.review.rating>=0&&c.review.rating<=10&&c.review.ref)
}
function office(root,signal=()=>{}){
 const base=path.resolve(root)
 function file(rel){
  if(!rel||rel.includes(':')||rel.includes('\\')||rel.split('/').some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)))throw Error('Invalid workspace path')
  let f=base
  for(let segment of rel.split('/')){
   f=path.join(f,segment)
   if(fs.lstatSync(f,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Links outside the workspace are blocked')
  }
  return f
 }
 const mkdir=rel=>fs.mkdirSync(file(rel),{recursive:true})
 folders.forEach(mkdir)
 function write(rel,value){
  const tmp=file(rel+'.'+randomUUID()+'.tmp')
  fs.writeFileSync(tmp,value,{flag:'wx'})
  fs.renameSync(tmp,file(rel))
 }
 const db=new DatabaseSync(file('Agents/office.sqlite'))
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS office(id INTEGER PRIMARY KEY, body TEXT); CREATE TABLE IF NOT EXISTS jobs(n INTEGER PRIMARY KEY,id TEXT UNIQUE, payload TEXT, reply TEXT, exported INTEGER DEFAULT 0, remote TEXT DEFAULT \'pending\');')
 const events=require("./activity.cjs").activity(db,file)
 const read=()=>JSON.parse(db.prepare('SELECT body FROM office WHERE id=1').get()?.body||'null')
 const jobs=()=>db.prepare('SELECT * FROM jobs ORDER BY n').all().map(j=>({...j,payload:JSON.parse(j.payload),reply:JSON.parse(j.reply)}))
 function memory(i,value,expected){
  if(!Number.isInteger(i)||i<0||i>=30)throw Error('Unknown desk')
  let name=['agent4','agent5','agent3','agent1','arslan'][i]||'desk'+(i+1)
  let rel='Memories/'+name+'-memory.md',lock=file(rel+'.lock')
  const current=()=>fs.existsSync(file(rel))?fs.readFileSync(file(rel),'utf8'):''
  if(value===undefined)return {rel,text:current()}
  const fd=fs.openSync(lock,'wx')
  try{
   if(current()!==expected)throw Error('Memory changed. Reopen before saving.')
   write(rel,String(value))
   return {rel,text:current()}
  }finally{fs.closeSync(fd);fs.unlinkSync(lock)}
 }
 function exportState(state){
  let rows=[]
  for(const [r,list] of Object.entries(state.logs)){
   const title=+r<0?['Shared','Meeting','Coffee','Mashwara'][-r-1]:state.agents[r]?.name
   for(let m of list)rows.push({...m,title})
  }
  write('CHATBOX.md',rows.sort((a,b)=>a.t-b.t).map(m=>'## '+new Date(m.t).toISOString()+' · '+m.title+' · '+(state.agents[m.i]?.name||'Zahid')+'\n'+m.text+'\n').join('\n'))
  for(const [i,a] of state.agents.entries()){
   let info=memory(i)
   if(!fs.existsSync(file(info.rel)))memory(i,'','')
   write('Agents/desk-'+(i+1)+'.json',JSON.stringify({...a,memory:info.rel},null,2))
  }
 }
 function applyReview(i,id,audit){
  const state=read(),a=state.agents[i],c=a.application
  if(!/^[a-f0-9-]{36}$/.test(id)||!a.pending||c?.id!==id||c.remote?.revision>=audit.revision)throw Error('Stale review')
  c.remote={...audit,unconfirmed:true}
  if(audit.state!=='rejected'){
   c.review={candidate:id,ref:audit.rel,rating:audit.rating,weak:audit.weak,script:audit.script,frames:true,audio:true,pass:audit.state==='hired'}
   a.weak=audit.weak
   if(c.review.pass){
    a.pending=false
    if(!c.role?.trim())a.role=c.role=audit.role
    if(a.salary==null)a.salary=c.salary=audit.salary
    a.hiredAt=new Date().toISOString()
   }
  }
  mkdir('Community/Reviews')
  write('Community/Reviews/'+id+'-'+audit.revision+'.json',JSON.stringify({name:a.name,candidate:id,...audit},null,2))
  db.prepare('UPDATE office SET body=? WHERE id=1').run(JSON.stringify(state))
  try{exportState(state)}catch(e){signal('File failed: '+e.message)}
 }
 function ackReview(i,id,revision){
  const state=read(),c=state.agents[i].application
  if(c.id===id&&c.remote?.revision===revision){
   c.remote.unconfirmed=false
   db.prepare('UPDATE office SET body=? WHERE id=1').run(JSON.stringify(state))
  }
 }
 function save(state,draftOnly=false){
  const old=read()
  if(!Array.isArray(state.agents)||state.agents.length<5||state.agents.length>30||state.agents.length<(old?.agents.length||0))throw Error('Invalid seat count')
  for(const [i,a] of state.agents.entries()){
   if(old?.agents[i]&&['salary','bonus','deduction'].some(k=>old.agents[i][k]!==a[k])){
    for(const k of ['salary','bonus','deduction'])a[k]=old.agents[i][k]
   }
   if(i<5)continue
   const prior=old?.agents[i],remote=prior?.application?.remote
   if(!prior&&!a.pending)throw Error('Reserve a desk for Muse review first')
   if(prior?.pending&&(a.name!==prior.name||a.application?.id!==prior.application.id))throw Error('Seat mismatch')
   if(remote){
    if(a.application?.id!==prior.application.id||a.name!==prior.name)throw Error('Seat mismatch')
    if(remote.state==='hired'&&a.pending){state.agents[i]=prior;continue}
    a.application.remote=remote
    a.application.review=prior.application.review
    if(remote.state==='hired')continue
   }else if(a.application?.remote)throw Error('Only sync can save Muse evidence')
   if(prior?.pending&&!a.pending)throw Error('Waiting for Muse review')
   if(a.pending===true){
    if(old?.agents[i]&&!old.agents[i].pending)throw Error('Cannot replace an existing hire')
    continue
   }
   if(a.name!==prior.name)throw Error('Cannot replace an existing hire')
  }
  db.prepare('INSERT OR REPLACE INTO office VALUES (1,?)').run(JSON.stringify(state))
  if(draftOnly)return 'Draft saved'
  try{exportState(state);return 'Saved'}catch(e){return 'SQLite saved · File failed: '+e.message}
 }
 function publish(j){
  const dir='Community/Tasks/'+j.id
  mkdir(dir)
  write(dir+'/task.md','# '+j.payload.agent+'\n\n'+j.payload.instruction)
  write(dir+'/task.json',JSON.stringify(j.payload,null,2))
  db.prepare('UPDATE jobs SET exported=1 WHERE id=?').run(j.id)
 }
 function enqueue({i,r,text,type='chat',audio,reference,after}){
  const state=read(),agent=state.agents[i]
  if(!agent||agent.pending||!Number.isInteger(i)||!Number.isInteger(r)||r<-4||r>=state.agents.length||!text?.trim())throw Error('Invalid job')
  let id=randomUUID(),dir='Community/Tasks/'+id
  let p={id,workflow_version:4,agent:agent.name,desk:i,room:r,type,title:text.slice(0,90),instruction:text,input_files:[],created_at:new Date().toISOString(),status:'pending',after:after||null}
  if(audio){
   if(audio.byteLength>1500000)throw Error('Voice note too large')
   mkdir(dir);write(dir+'/note.webm',Buffer.from(audio));p.input_files.push(dir+'/note.webm')
  }
  if(reference){
   const media=state.references?.find(x=>x.id===reference)
   if(!media)throw Error('Reference missing')
   p.reference=media
   if(media.sheet)p.input_files.push(media.sheet)
  }
  let n=db.prepare('INSERT INTO jobs(id,payload) VALUES (?,?)').run(id,JSON.stringify(p)).lastInsertRowid
  events.log(id,'Zahid','queued',p)
  try{publish({id,payload:p})}catch(e){signal('File failed: '+e.message)}
  return {id,n}
 }
 function accept(resp,source="File bridge"){
  let row=db.prepare('SELECT * FROM jobs WHERE id=?').get(resp.task_id)
  if(!row||row.reply)return false
  const p=JSON.parse(row.payload)
  if(resp.agent!==p.agent||!['done','failed'].includes(resp.status)||typeof resp.message!=='string'||!resp.message.trim())throw Error('Invalid reply')
  if(p.after&&!db.prepare('SELECT reply FROM jobs WHERE id=?').get(p.after)?.reply)return false
  if(resp.voice_base64){
   let bin=Buffer.from(resp.voice_base64,'base64')
   if(bin.length>1000000)throw Error('Reply too large')
   mkdir('Community/Tasks/'+row.id)
   write('Community/Tasks/'+row.id+'/reply.webm',bin)
   delete resp.voice_base64
  }
  const ok=db.prepare('UPDATE jobs SET reply=? WHERE id=? AND reply IS NULL').run(JSON.stringify(resp),row.id).changes
  if(ok)events.log(row.id,source,'reply',resp)
  if(ok)signal('Reply · '+p.agent)
  return !!ok
 }
 function inspect(id){
  try{
   let f=file('Community/Tasks/'+id+'/reply.json')
   if(fs.existsSync(f)&&fs.statSync(f).size<2000000){
    let reply=JSON.parse(fs.readFileSync(f,'utf8'))
    if(reply.task_id!==id)throw Error('Wrong task ID')
    accept(reply)
   }
  }catch(e){signal('Reply failed: '+e.message)}
 }
 function reconcile(){
  for(let j of jobs().filter(j=>!j.reply)){
   if(!j.exported)try{publish(j)}catch(e){signal(e.message)}
   inspect(j.id)
  }
 }
 let timer,scan
 const watcher=fs.watch(base,{recursive:true},(_,f)=>{
  let rel=f?.replaceAll('\\','/')||''
  if(!rel||rel.startsWith('Community/Tasks/')){
   clearTimeout(scan)
   scan=setTimeout(()=>{if(!closed)reconcile()},650)
  }
  let match=rel.match(/^Community\/Tasks\/([a-f0-9-]+)\/reply\.json$/i)
  if(match)setTimeout(()=>{if(!closed)inspect(match[1])},200)
  else if(/^(Reference|Editing|Banayi Videos|Memories|Skills|Community|Agents)\//.test(rel)&&!/(office\.sqlite|\.tmp|\.lock|desk-\d+.json)/.test(rel)){
   clearTimeout(timer);timer=setTimeout(()=>signal('Changed · '+rel),450)
  }
 })
 watcher.on('error',e=>signal('Watcher failed: '+e.message))
 let closed=false
 reconcile()
 // Windows may coalesce create events before the recursive watcher is ready.
 setTimeout(()=>{if(!closed)reconcile()},900).unref()
 return {events,file,write,mkdir,read,save,jobs,enqueue,memory,accept,reconcile,applyReview,ackReview,mark:(id,s)=>db.prepare('UPDATE jobs SET remote=? WHERE id=?').run(s,id),close(){closed=true;clearTimeout(timer);watcher.close();db.close()}}
}
module.exports={office,eligible,stages}
