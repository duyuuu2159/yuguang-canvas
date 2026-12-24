import {ocean} from './ocean.js'
const $=s=>document.querySelector(s)
const main=$('#scene'), base=document.createElement('canvas'), draw=ocean(base)
main.append(base)
let frame=base, post, time=0, last=0, mode=0, timer, pending=false
let paused=matchMedia('(prefers-reduced-motion: reduce)').matches
const touch={x:.5,y:.5,power:0,trail:[],down:false}
function paint(){
  draw(time,mode,touch)
  post?.render(time,touch)
}
function viewport(){
  const w=main.clientWidth||innerWidth,h=main.clientHeight||innerHeight
  const scale=Math.min(devicePixelRatio||1,2.5,Math.sqrt(2300000/(w*h)))
  base.width=Math.floor(w*scale)
  base.height=Math.floor(h*scale)
  post?.resize(base.width,base.height)
  paint()
}
viewport()
addEventListener('resize',viewport)
const glcanvas=document.createElement('canvas')
const webgl=glcanvas.getContext('webgl2',{preserveDrawingBuffer:true,alpha:false,antialias:false})
if(webgl){
  import('./refraction.js').then(({refraction})=>{
    post=refraction(base,webgl)
    viewport()
    main.replaceChildren(frame=glcanvas)
    frame.addEventListener('webglcontextlost',()=>{
      post=null
      main.replaceChildren(frame=base)
      paint()
    })
  }).catch(()=>{post=null;frame=base;main.replaceChildren(base)})
}
function loop(now){
  if(!paused&&!document.hidden&&now-last>=1000/32){
    const step=Math.min(.09,(now-last)/1000)
    time+=step
    touch.power+=((touch.down?1:0)-touch.power)*Math.min(1,step*5)
    touch.trail=touch.trail.filter(p=>time-p.start<=1.7)
    paint()
    last=now
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
function track(e){
  if(!touch.down)return
  touch.x=e.clientX/innerWidth
  touch.y=e.clientY/innerHeight
  if(touch.trail.length>=32)touch.trail.shift()
  touch.trail.push({x:touch.x,y:touch.y,start:time})
  if(paused){touch.power=1;paint()}
}
main.addEventListener('pointerdown',e=>{
  main.setPointerCapture(e.pointerId);touch.down=true
  $('#hint').style.opacity='0'
  track(e)
})
main.addEventListener('pointermove',track)
main.addEventListener('lostpointercapture',()=>touch.down=false)
const pause=$('#pause')
function updatePause(){
  pause.classList.toggle('stopped',paused)
  pause.setAttribute('aria-label',paused?'继续':'暂停')
  pause.title=pause.getAttribute('aria-label')+' (空格)'
}
pause.onclick=()=>{paused=!paused;updatePause()}
updatePause()
addEventListener('keydown',e=>{
  if(e.code==='Space'&&e.target===document.body){e.preventDefault();pause.click()}
})
const colors=[...document.querySelectorAll('.tints button')]
colors.forEach((btn,i)=>btn.onclick=()=>{
  colors[mode].setAttribute('aria-pressed','false')
  mode=i
  btn.setAttribute('aria-pressed','true')
  $('#tint').textContent=btn.getAttribute('aria-label')
  paint()
})
function notify(text){
  clearTimeout(timer)
  $('aside').textContent=text
  timer=setTimeout(()=>$('aside').textContent='',3600)
}
const capture=()=>new Promise((resolve,reject)=>{
  frame.toBlob(blob=>blob?resolve(blob):reject(Error('capture')),'image/jpeg',.96)
})
$('#save').onclick=async()=>{
  try{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(await capture())
    a.download='潮汐暗房-'+$('#tint').textContent+'-'+Date.now()+'.jpg'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),45000)
  }catch{notify('暂时无法保存，请重试')}
}
function send(blob){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('dy-r151-tide',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('frames')
    req.onerror=req.onblocked=reject
    req.onsuccess=()=>{
      const db=req.result
      try{
        const tx=db.transaction('frames','readwrite')
        tx.oncomplete=resolve
        tx.onabort=tx.onerror=reject
        tx.objectStore('frames').put(blob,'latest')
      }catch(error){reject(error)}
      finally{db.close()}
    }
  })
}
$('#send').onclick=async()=>{
  if(pending)return
  $('#send').disabled=pending=true
  try{
    const still=await capture()
    await send(still)
    location.assign('../canvas/index.html?tide=1')
  }catch{notify('本机存储不可用，请保存图片后导入画布')}
  finally{$('#send').disabled=pending=false}
}
