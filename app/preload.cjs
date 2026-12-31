const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('officeAPI',{
 init:()=>ipcRenderer.sendSync('init'),
 run:(action,payload)=>ipcRenderer.invoke('office',action,payload),
 changed:fn=>ipcRenderer.on('changed',(_,msg)=>fn(msg))
})
