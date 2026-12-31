const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto')
const exec=require('node:util').promisify(require('node:child_process').execFile)
function binary(name){
 return process.resourcesPath&&require('electron').app?.isPackaged?path.join(process.resourcesPath,'tools',name+'.exe'):path.join(__dirname,'../node_modules/@'+name+'-installer/win32-x64/'+name+'.exe')
}
async function importMedia(store,src,caption){
 let id=randomUUID(),dir='Reference/'+id
 store.mkdir(dir)
 let info={id,caption:caption.slice(0,1000),dir}
 if(/^https:\/\//i.test(src))info.link=new URL(src).href
 else{
  let ext=path.extname(src).toLowerCase()
  if(!/^\.(mp4|mov|mkv|webm|png|jpg|jpeg)$/.test(ext))throw Error('Unsupported format')
  info.clip=dir+'/source'+ext
  let f=store.file(info.clip)
  await fs.promises.copyFile(src,f)
  let opt={windowsHide:true,timeout:120000,maxBuffer:4000000}
  const args=['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,png_pipe,jpeg_pipe']
  let {stdout}=await exec(binary('ffprobe'),['-v','error',...args,'-show_streams','-show_format','-of','json',f],opt)
  let meta=JSON.parse(stdout),video=meta.streams.find(s=>s.codec_type==='video')
  if(!video)throw Error('No video stream')
  info.duration=Number(meta.format.duration)||0
  info.size=video.width+' × '+video.height
  info.audio=meta.streams.some(s=>s.codec_type==='audio')
  info.image=/png|jpg|jpeg/.test(ext)
  store.write(dir+'/metadata.json',stdout)
  info.sheet=dir+'/contact.jpg'
  info.thumb=dir+'/thumb.jpg'
  async function frame(filter,out){
   await exec(binary('ffmpeg'),['-v','error',...args,'-i',f,'-vf',filter,'-frames:v','1',store.file(out)],opt)
   if(!fs.statSync(store.file(out)).size)throw Error('No preview')
  }
  await frame('scale=320:-2',info.thumb)
  if(info.duration>0)await frame('fps='+8/info.duration+',scale=240:-2,tile=4x2',info.sheet)
  else fs.copyFileSync(store.file(info.thumb),store.file(info.sheet))
 }
 store.write(dir+'/DETAILS.md','# '+caption+'\n\n'+JSON.stringify(info,null,2))
 return info
}
module.exports={importMedia,binary}
