import React,{useState,useEffect,useRef} from 'react'
import {ChevronLeft,ChevronRight,Pause,Play,RotateCcw,X} from 'lucide-react'
import {Tool,useAsset} from './scene.jsx'

const hold=d=>d.kind==='note'?Math.min(9000,2400+(d.prompt||'').length*110):3600
function Frame({data,on,calm,paused,round,onLive,onTick,onDone}){
 const src=useAsset(data),video=useRef(null),[live,setLive]=useState(false)
 // 停稳后才创建视频，创建后留到放映结束；反复创建和销毁视频会让 Edge 的页面进程崩溃
 useEffect(()=>{if(calm&&data.kind==='video'&&!live){setLive(true);onLive()}},[calm])
 useEffect(()=>{
  const v=video.current;let skip,alive=true;if(!v||!src)return
  if(!on){v.pause();return}
  if(paused){v.pause();return}
  // 浏览器不让带声音自动播放时，改成静音继续
  v.play().catch(e=>{if(!alive)return;if(e.name==='NotAllowedError'){v.muted=true;v.play().catch(()=>{})}else if(e.name!=='AbortError')skip=setTimeout(onDone,1800)})
  return()=>{alive=false;clearTimeout(skip)}
 },[on,paused,src,round,live])
 useEffect(()=>{if(on&&video.current)video.current.currentTime=0},[on])
 useEffect(()=>{const v=video.current;return()=>{if(v){v.pause();v.removeAttribute('src');v.load()}}},[live])
 return <div className={'frame'+(on?' on':'')} aria-hidden={!on}>
  {data.kind==='note'?<p className={data.tone?'tone-'+data.tone:undefined}>{data.prompt}</p>:data.kind==='video'?!live?data.poster&&<img src={data.poster} alt=""/>:<video ref={video} src={src} aria-label={data.title} poster={data.poster} playsInline preload="auto" onTimeUpdate={e=>on&&onTick(e.target.currentTime/(e.target.duration||1))} onEnded={()=>on&&onDone()}/>:<img src={src} alt={on?data.title:''} draggable="false"/>}
 </div>
}
export function Show({frames,start=0,close}){
 const [at,setAt]=useState(start),[paused,setPaused]=useState(false),[ended,setEnded]=useState(false),[part,setPart]=useState(0),[round,setRound]=useState(0),[rest,setRest]=useState(start)
 useEffect(()=>{const t=setTimeout(()=>setRest(at),280);return()=>clearTimeout(t)},[at])
 const ref=useRef(null),held=useRef(new Set()),d=frames[at].data,last=frames.length-1
 const go=i=>{if(i<0||i>last)return;setPart(0);setEnded(false);setRound(r=>r+1);setAt(i)}
 const done=()=>at<last?go(at+1):setEnded(true)
 const again=()=>{setPaused(false);go(0)}
 const toggle=()=>ended?again():setPaused(p=>!p)
 useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close()},[])
 useEffect(()=>{const hide=()=>document.hidden&&setPaused(true);document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide)},[])
 const key=e=>{
  if(e.key==='ArrowRight')go(at+1);else if(e.key==='ArrowLeft')go(at-1);else if(e.key===' ')toggle();else return
  e.preventDefault()
 }
 const tap=e=>{const x=e.clientX/innerWidth;x<.28?go(at-1):x>.72?go(at+1):toggle()}
 const still=paused||ended
 return <dialog ref={ref} className="show" aria-label="放映分镜" onCancel={close} onKeyDown={key}>
  <div className="stage" onClick={tap}>
   {frames.map((n,i)=>(i===at||i===at+1||held.current.has(i))&&<Frame key={n.id} data={n.data} on={i===at} calm={rest===at} paused={still} round={round} onLive={()=>held.current.add(i)} onTick={setPart} onDone={done}/>)}
  </div>
  <div className="reel" aria-hidden="true"><i key={round} className={d.kind==='video'?'':'run'} style={d.kind==='video'?{transform:`scaleX(${ended?1:part})`}:{'--hold':hold(d)+'ms',animationPlayState:still?'paused':'running'}} onAnimationEnd={done}/></div>
  <div className="showBar">
   <span aria-live="polite">{at+1} / {frames.length}</span><b>{d.kind==='note'?'':d.title}</b>
   <Tool label="上一个" disabled={at===0} onClick={()=>go(at-1)}><ChevronLeft/></Tool>
   <Tool label={ended?'重新放映':paused?'继续放映':'暂停放映'} onClick={toggle}>{ended?<RotateCcw/>:paused?<Play/>:<Pause/>}</Tool>
   <Tool label="下一个" disabled={at===last} onClick={()=>go(at+1)}><ChevronRight/></Tool>
   <Tool label="结束放映" onClick={close}><X/></Tool>
  </div>
 </dialog>
}
