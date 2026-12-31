// Called only in the isolated temporary smoke workspace.
module.exports=async (store,win,importMedia)=>{
 const state=store.read(),assert=require('node:assert/strict')
 state.candidate={agent:'Fixture 6',role:'Editor',salary:15,results:{}}
 store.save(state)
 store.write('Community/hire-records.json',JSON.stringify(Array.from({length:5},(_,i)=>({name:'Fixture '+(6+i)}))))
 const reload=async()=>{const done=require('node:events').once(win.webContents,'did-finish-load');win.reload();await done}
 const js=code=>win.webContents.executeJavaScript('(async()=>{'+code+'})()')
 await reload()
 await js(`await saves;hire(A[5].application.id)
 $('#candidate').elements.role.value='Animator'
 $('#candidate').dispatchEvent(new Event('input'))
 modal.close();await new Promise(r=>setTimeout(r,200));await saves`)
 assert.equal(store.read().agents[5].role,'Animator')
 assert.equal(store.read().agents[5].salary,15)
 await reload()
 assert.equal(await js("visit(5);return A.length===10&&floor===1&&A[5].pending&&A[5].role==='Animator'"),true)
 console.log('Draft close + reload, five reserved seats and second floor passed')
 const f=store.file('Editing/test.mp4')
 const ffmpeg=require('./media.cjs').binary('ffmpeg')
 require('node:child_process').execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=490','-t','3','-pix_fmt','yuv420p','-c:v','libx264','-c:a','aac',f],{windowsHide:true})
 const media=await importMedia(store,f,'Smoke')
 win.webContents.setAudioMuted(true)
 await js(`data.references.unshift(${JSON.stringify(media)})
 hire(A[5].application.id);$('#videoReview').click()
 for(let i=0;i<60&&!$('#importForm');i++)await new Promise(r=>setTimeout(r,100))
 if(!$('#importForm'))throw Error('No video library')
 review(0)
 $('#sheet').open=true
 const clip=$('#clip')
 await clip.play()
 await new Promise(r=>setTimeout(r,1200))
 if(!$('#sheet img').naturalWidth||clip.currentTime<=0)throw Error('Review failed to load')
 clip.pause()
 const form=$('#reviewForm')
 form.elements.frames.checked=form.elements.audio.checked=true
 form.elements.rating.value=8;form.elements.weak.value='Synthetic review'
 form.elements.pass.value='Pass';form.requestSubmit()
 for(let i=0;i<60&&!$('#candidate');i++)await new Promise(r=>setTimeout(r,100))
 await saves
 if(!$('#candidate')?.elements.review.value)throw Error('Review not linked')
 modal.close();await new Promise(r=>setTimeout(r,200));await saves`)
 assert.equal(store.read().agents[5].application.review.ref,media.id)
 console.log('Synthetic MP4 playback + contact sheet + review linking passed')
 await js(`hire(A[5].application.id);let f=$('#candidate');f.elements.cv.value='Fixture CV';f.elements.minutes.value='15'
 boot.stages.forEach((_,i)=>{f.elements['p'+i].value='Pass';f.elements['n'+i].value='Fixture evidence'})
 f.requestSubmit();for(let i=0;i<60&&A[5].pending;i++)await new Promise(r=>setTimeout(r,100));await saves`)
 assert.equal(store.read().agents[5].pending,false)
 assert.equal(store.read().agents.length,10)
 console.log('Reserved seat approval without duplicate passed')
}
