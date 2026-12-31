function channel({store,post,notify,files,configured}){
 const fs=require('node:fs'),active=new Set(),due=new Map(),errors={}
 let linked=false,status='Connecting…',last=0,checking=false,reviewing=false,version=0
 const snapshot=()=>({linked,status:configured()?status:'Device setup required',configured:configured(),errors,version})
 function update(ok,reason){
  const changed=linked!==ok||status!==reason
  linked=ok;status=reason;last=Date.now()
  if(changed)notify('REFRESH')
 }
 function failure(e){
  update(false,e.message.includes('401')?'Device ki ijazat nahi mili. Worker ki pairing check karein.':e.message.includes('decrypt')?'Is Windows account par device key nahi khuli.':'Server se rabta nahi hua. Internet aur Worker check karein. '+e.message.slice(0,70))
 }
 async function check(){
  if(checking||!configured())return
  checking=true
  try{
   if(!(await post('/device/check',{})).authorized)throw Error('401')
   update(true,'Connected')
   pump(true)
  }catch(e){failure(e)}finally{checking=false}
 }
 async function one(j){
  const id=j.id,p=j.payload
  active.add(id)
  let delay=2000
  try{
   let job
   if(j.remote==='pending'){
    const media=p.input_files.map(rel=>{
     const f=files(rel)
     if(fs.statSync(f).size>1050000)throw Error('File 1 MB se bari hai')
     return {rel,base64:fs.readFileSync(f,'base64')}
    })
    const state=store.read()
    job={...p,...store.events.context(p,state.agents[p.desk]),media,chat:(state.logs[p.room]||[]).slice(-8).map(m=>({i:m.i,text:m.text.slice(0,600)})),memory:store.memory(p.desk).text.slice(-3000)}
   }
   const result=await post('/sync',{id,job,cursor:store.events.cursor(id)})
   if(result.id!==id||!Array.isArray(result.updates))throw Error('Unexpected response')
   version=result.events_version||3
   update(true,'Connected')
   const remote=result.claimed?'claimed':'sent'
   if(remote!==j.remote){
    store.mark(id,remote)
    store.events.log(id,'Worker',remote,{claimed:result.claimed})
   }
   if(result.updates.length){
    store.events.ingest(j,result.updates)
    const rows=store.events.list().filter(x=>x.task===id&&x.remote_id)
    store.mkdir('Community/Tasks/'+id)
    store.write('Community/Tasks/'+id+'/updates.json',JSON.stringify(rows))
   }
   const changed=errors[id]||result.updates.length||remote!==j.remote
   delete errors[id]
   if(result.reply&&result.reply.task_id===id&&store.accept(result.reply,'Muse MCP')){
    store.mark(id,'answered')
    setImmediate(()=>pump(false))
   }
   if(changed||result.reply)notify('REFRESH')
   if(Date.now()-Date.parse(p.created_at)>600000&&!result.claimed)delay=10000
  }catch(e){
   delay=15000
   if(!errors[id]||errors[id]!==e.message){
    errors[id]=e.message;store.events.log(id,'Desktop','error',{reason:e.message});notify('REFRESH')
   }
   if(/401|fetch|timeout|decrypt/i.test(e.message))failure(e)
  }finally{active.delete(id);due.set(id,Date.now()+delay)}
 }
 function pump(force=false){
  if(!configured()||!linked)return
  const jobs=store.jobs()
  for(const j of jobs.sort((a,b)=>(due.get(a.id)||0)-(due.get(b.id)||0)||b.n-a.n)){
   if(j.reply||active.has(j.id)||!force&&due.get(j.id)>Date.now()||j.payload.after&&!jobs.find(a=>a.id===j.payload.after)?.reply)continue
   if(active.size>=5)break
   one(j)
  }
 }
 async function reviews(){
  if(!linked||reviewing)return
  reviewing=true
  try{
   const r=await require('./reviews.cjs').reviewCycle(store,x=>post('/reviews',x),notify)
   if(r.changed)notify('Reviews updated')
   if(r.errors.length)notify('Review failed · '+r.errors[0])
  }finally{reviewing=false}
 }
 function start(){
  check().then(reviews)
  setInterval(()=>{if(Date.now()-last>(linked?60000:15000))check();else pump()},500).unref()
  setInterval(reviews,300000).unref()
 }
 return {snapshot,start,check,pump,reviews}
}
module.exports={channel}
