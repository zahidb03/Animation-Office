// Called only in the isolated temporary smoke workspace.
module.exports=async (store,win,connect)=>{
 const state=store.read(),assert=require('node:assert/strict')
 state.candidate={agent:'Fixture 6',role:'Editor',salary:15,results:{}}
 store.save(state)
 store.write('Community/hire-records.json',JSON.stringify(Array.from({length:5},(_,i)=>({name:'Fixture '+(6+i)}))))
 const reload=async()=>{const done=require('node:events').once(win.webContents,'did-finish-load');win.reload();await done}
 const js=code=>win.webContents.executeJavaScript('(async()=>{'+code+'})()')
 await reload()
 await js("await saves;visit(5);applicants()")
 const fs=require('node:fs'),{reviewCycle}=require('./reviews.cjs')
 const assertSeats=async n=>assert.equal(await js("return $('#online').textContent"),n+' hired · '+(10-n)+' pending · 20 open seats')
 await assertSeats(5)
 const replies=new Map(),seen=[]
 const send=async q=>{
  if(q.state){seen.push(q.state);return q}
  return {id:q.id,state:'submitted',revision:1,evidence:replies.get(q.id)}
 }
 const before=store.read()
 for(const [i,a] of before.agents.entries()){
  if(!a.pending)continue
  const f=store.file('Editing/test'+i+'.mp4')
  require('node:child_process').execFileSync(require('./media.cjs').binary('ffmpeg'),['-v','error','-f','lavfi','-i','testsrc=size=160x100:rate=12','-f','lavfi','-i','sine=frequency='+(450+i*70),'-t','2','-vf','hue=h='+i*30,'-pix_fmt','yuv420p','-c:v','libx264','-c:a','aac',f],{windowsHide:true})
  let b=fs.readFileSync(f)
  replies.set(a.application.id,{candidate_id:a.application.id,candidate_name:a.name,role:'Editor',salary_gems:i*10,source_sha256:require('node:crypto').createHash('sha256').update(b).digest('hex'),source_name:'fixture.mp4',clip_base64:b.toString('base64'),script:'Test pattern',frame_notes:'Bars',audio_notes:'Sine',weakness:'Fixture only',rating:8,frames_checked:true,audio_checked:true,verdict:'pass'})
 }
 const result=await reviewCycle(store,send,()=>{})
 assert.deepEqual(result,{changed:5,errors:[]})
 assert.equal(seen.length,5)
 await js("await poll();modal.close();visit(5);await saves")
 await assertSeats(10)
 store.save(before)
 assert.equal((await reviewCycle(store,send,()=>{})).changed,0)
 await reload()
 await js("await saves;visit(5);assessment(5);let v=document.querySelector('#assessment video');v.muted=true;await v.play();v.pause();modal.close()")
 await assertSeats(10)
 let after=store.read()
 assert.equal(after.agents.length,10)
 for(let i=5;i<10;i++){
  let a=after.agents[i]
  assert.equal(a.pending,false)
  assert.equal(a.salary,i===5?15:i*10)
  assert.equal(a.desk.floor,2)
  assert.equal(a.desk.number,i-4)
  assert.ok(Array.isArray(after.logs[i])&&a.application.remote.frameCount>=3&&a.application.remote.audioSamples>=8000)
 }
 console.log('Synthetic transport + 5 MP4/AAC fixtures, FFmpeg evidence checks, salaries, desks, chat records, playback, live counts, stale save and restart PASS')
 await require('./live-smoke.cjs')(store,win,connect)
 if(process.env.AO_TEST_CAPTURE==='1'){
  await js(`document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;bottom:12px;left:26%;background:#151618;color:white;z-index:9999;padding:12px;font-weight:bold">SYNTHETIC TEST ONLY · 5 fixture hires · No live Muse evidence</div>');await new Promise(r=>setTimeout(r,1100))`)
  await js("document.querySelector('.brand').textContent='Local fixture test';document.querySelector('#log').scrollTop=999999;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
  win.webContents.invalidate()
  await new Promise(r=>setTimeout(r,1400))
  fs.writeFileSync(require('node:path').join(process.cwd(),'fixture-proof.png'),(await win.webContents.capturePage()).toPNG())
 }
}
