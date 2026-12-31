const {createHash}=require('node:crypto')
const {promisify}=require('node:util')
const exec=promisify(require('node:child_process').execFile)
const {binary}=require('./media.cjs')
const sha=b=>createHash('sha256').update(b).digest('hex')
async function verifyClip(store,body){
 const clip=Buffer.from(body.clip_base64,'base64')
 if(clip.length>900000||clip.length<128||clip.toString('ascii',4,8)!=='ftyp')throw Error('Invalid MP4')
 const fingerprint=sha(clip)
 const rel='Community/Reviews/'+fingerprint+'.mp4'
 store.mkdir('Community/Reviews')
 store.write(rel,clip)
 const decode=async args=>(await exec(binary('ffmpeg'),['-nostdin','-v','error','-xerror','-threads','1','-protocol_whitelist','file','-f','mov','-i',store.file(rel),'-t','20',...args,'pipe:1'],{encoding:'buffer',maxBuffer:2000000,timeout:20000,windowsHide:true})).stdout
 let frames=await decode(['-map','0:v:0','-vf','fps=3,scale=64:36','-pix_fmt','gray','-f','rawvideo'])
 let samples=await decode(['-map','0:a:0','-ac','1','-ar','8000','-f','s16le'])
 let peak=0
 for(let i=0;i+1<samples.length;i+=2)peak=Math.max(peak,Math.abs(samples.readInt16LE(i)))
 if(frames.length<3*2304||samples.length<16000||peak<100)throw Error('Missing frames or audio')
 if(frames.subarray(2304).equals(frames.subarray(0,-2304)))throw Error('Static frames')
 const decoded=sha(Buffer.concat([frames,samples]))
 return {clip:fingerprint,decoded,rel,frameCount:frames.length/2304,audioSamples:samples.length/2}
}
function validate(e,request){
 if(e.candidate_id!==request.id||e.candidate_name!==request.name||!['pass','fail'].includes(e.verdict)||
 !Number.isFinite(e.rating)||e.rating<0||e.rating>10||e.frames_checked!==true||e.audio_checked!==true||
 !Number.isInteger(e.salary_gems)||e.salary_gems<0||e.salary_gems>999999999||!/^[a-f0-9]{64}$/.test(e.source_sha256)||
 !['source_name','frame_notes','audio_notes','script','weakness','role','clip_base64'].every(k=>typeof e[k]==='string'&&e[k].trim()))
 throw Error('Invalid assessment')
}
async function reviewCycle(store,send,notify){
 let changed=0,errors=[]
 const agents=store.read()?.agents||[]
 for(const [i,a] of agents.entries()){
  const c=a.application
  if(!c?.id||(!a.pending&&!c.remote?.unconfirmed))continue
  const req={id:c.id,name:a.name}
  try{
   let reply=await send({...req,state:c.remote?.state,revision:c.remote?.revision})
   if(reply.id!==c.id)throw Error('Candidate mismatch')
   if(reply.state!=='submitted'){
    if(c.remote?.unconfirmed&&reply.state===c.remote.state)store.ackReview(i,c.id,reply.revision)
    continue
   }
   if(!a.pending||!Number.isSafeInteger(reply.revision)||reply.revision<1||reply.revision<=(c.remote?.revision||0))continue
   let e=reply.evidence,proof
   try{
    validate(e,req)
    proof=await verifyClip(store,e)
    for(const other of store.read().agents){
     const saved=other.application?.remote
     if(other.application?.id!==c.id&&saved&&(saved.source===e.source_sha256||saved.decoded===proof.decoded||saved.clip===proof.clip))throw Error('Reused evidence')
    }
   }catch(err){
    if(err.code==='ENOENT'||err.code==='EACCES'||err.code==='ENOSPC')throw err
    store.applyReview(i,c.id,{revision:reply.revision,state:'rejected',reason:'Missing, invalid or reused evidence'})
    errors.push(a.name+' · evidence rejected');changed++;continue
   }
   const outcome=e.verdict==='pass'?'hired':'failed'
   const audit={...proof,revision:reply.revision,state:outcome,source:e.source_sha256,sourceName:e.source_name,
    rating:e.rating,weak:e.weakness,script:e.script,frames:e.frame_notes,audio:e.audio_notes,role:e.role,salary:e.salary_gems,received:e.received_at}
   store.applyReview(i,c.id,audit)
   changed++
   notify(a.name+' · '+outcome)
   const ack=await send({...req,state:outcome,revision:reply.revision})
   if(ack.state===outcome)store.ackReview(i,c.id,reply.revision)
  }catch(err){errors.push(a.name+' · '+String(err.message).slice(0,75))}
 }
 return {changed,errors}
}
module.exports={reviewCycle}
