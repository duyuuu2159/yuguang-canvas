// An illustrated moon jelly. The bell, gills and oral arms are parametric
// surfaces, rendered back to front with additive light.
const {sin,cos,PI,max,min,pow,sqrt}=Math, TAU=PI*2
const themes=[
  ['#010817','#073451','#06acd5','#5be4ff','#e0ffff','#ff8062','#ffdda2'],
  ['#120917','#482039','#db6244','#ff8647','#ffebbd','#87dcff','#b4ffff'],
  ['#060720','#282057','#7236cc','#ad7bff','#ffeaff','#51ded4','#c5fff1']
]
function random(seed) {
  return ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
export function ocean(canvas) {
  const c=canvas.getContext('2d',{alpha:false})
  let theme,W,H,U,t,air,jelly,pearl,fire,sun,ink,blue
  const glow=(x,y,r,col,a)=>{
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,col);g.addColorStop(.32,col+'73');g.addColorStop(1,col+'00')
    c.globalAlpha=a;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
  }
  const dot=(x,y,r,col,a)=>{
    c.globalAlpha=a;c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=col;c.fill()
  }
  const stroke=(color,width,opacity)=>{
    c.strokeStyle=color;c.lineWidth=width;c.globalAlpha=opacity;c.stroke()
  }
  const path=(size,p)=>{
    c.beginPath()
    for(let i=0;i<=size;i++){
      const [x,y]=p(i/size)
      c.lineTo(x,y)
    }
  }
  function base(){
    c.globalCompositeOperation='source-over'
    c.fillStyle=ink;c.globalAlpha=1;c.fillRect(0,0,W,H)
    c.globalCompositeOperation='lighter'
    glow(W*.58,-H*.19,H*1.18,blue,.95)
    glow(W*.72,-H*.07,H*.59,air,.48)
    glow(W*.32,H*.6,H*.62,blue,.24)
    glow(W*.81,H*.86,H*.4,air,.075)
    const r=random(300)
    const g=c.createLinearGradient(0,0,0,H*.82)
    g.addColorStop(0,jelly);g.addColorStop(1,jelly+'00')
    c.fillStyle=g
    for(let i=0;i<80;i++){
      const x=W*.72+(r()-.5)*H*.68
      const dest=x-H*(.35+(W*.72-x)/H*.8+.12*sin(t*.23+i))
      const width=H*pow(r(),2)*.075
      c.globalAlpha=.005+.025*r()
      c.beginPath()
      c.moveTo(x,0);c.lineTo(x+width,0);c.lineTo(dest+width*2,.82*H);c.lineTo(dest,.82*H);c.fill()
    }
  }
  // Project a fluted dome and an undulating veil in one coordinate frame.
  function drawJelly(cx,cy,r,angle,time,fade,hero){
    c.save()
    c.translate(cx,cy)
    c.rotate(angle+sin(time*.68)*.058)
    c.scale(r/200,r/200)
    const rng=random(61)
    const pulse=sin(time*1.6)
    const radial=1+.071*pulse
    const surface=(a,s)=>{
      const b=s*1.63
      const flute=sin(a*12+s*3+time)*3+sin(a*6+time)*6
      const R=sin(b)*(198+flute*s**3)*radial
      return [R*sin(a)+sin(time)*s*4,
        -cos(b)*(173-8*pulse)+R*cos(a)*.235+s**4*(4*sin(a*24+time)+flute*.9)]
    }
    const current=(s,k)=>s*(34*sin(s*7-time*.9+k)+23*sin(s*14-time+k*.2))+s*s*51
    glow(0,-58,425,air,.16*fade)
    glow(-18,-56,225,air,.26*fade)
    glow(-20,44,126,fire,.35*fade)
    // Long fine tentacles drift behind the denser central arms.
    const hairs=hero?62:16
    for(let i=0;i<hairs;i++){
      const a=rng()*TAU,[x,y]=surface(a,.95)
      const length=(266+400*rng())*(1-Math.abs(x)/520)
      const k=rng()*5,amp=rng()*30
      const wave=s=>[x*(1-.21*s)+current(s,k)*1.6+amp*sin(s*14-time+k)*sin(PI*s),
        y+s*length+10*s*sin(s*14-time*1.2+a)]
      path(hero?76:28,wave)
      const color=i%5===0?fire:i%3===0?pearl:jelly
      const grad=c.createLinearGradient(0,y,0,y+length)
      grad.addColorStop(0,color);grad.addColorStop(1,color+'00')
      stroke(grad,.5+rng()*1.9,(.26+.56*rng())*fade)
      if(hero)for(let n=0;n<5;n++){
        const s=rng()
        dot(...wave(s),.4+rng(),pearl,.62*fade*(1-s))
      }
    }
    for(let i=0;i<7;i++){
      const x=(i-3)*21,k=i*.82,L=(i%2?319:231)+47*cos(i*5)
      const curl=(s,z)=>{
        const w=1-s
        return [x*(1+.36*sin(4*s))+current(s,k)*.86+sin(13*s-time*1.2+k)*20+
          z*w*(19+15*sin(s*49+time+k)+11*sin(s*95+k)),
          -22+L*s+w*z*14*cos(46*s+k-time)]
      }
      const n=hero?13:4
      for(let j=0;j<=n;j++){
        path(hero?122:37,s=>curl(s,2*j/n-1))
        stroke(i%2===0?jelly:fire,j===n?2.3:1.6,(j===n?.38:.085)*fade)
      }
      for(let j=0;j<(hero?78:9);j++){
        const s=rng()
        dot(...curl(s,rng()*2-1),.65+rng()*2.2,i%2?sun:pearl,.61*(1-s)*fade)
      }
    }
    // Bell tissue, inner rings and a luminous oral disc.
    path(80,z=>surface(PI*(z*2-1),1))
    c.fillStyle=air;c.globalAlpha=.12*fade;c.fill()
    for(let n=0;n<4;n++){
      const a=TAU*n/4+time*.07
      const x=cos(a)*52,y=sin(a)*26-42
      glow(x,y,51,fire,.35*fade)
      c.beginPath();c.ellipse(x,y,37,14,a*.22,0,TAU)
      stroke(fire,9,.17*fade)
      stroke(sun,2,.62*fade)
    }
    const count=hero?144:48
    for(let i=0;i<count;i++){
      const a=TAU*i/count
      path(hero?34:12,s=>surface(a,s))
      stroke(i%4?jelly:pearl,1.15,(.085+.21*pow(cos(6*a),8))*fade)
      if(i%12===0){
        stroke(air,10,.09*fade)
        stroke(pearl,2,.28*fade)
      }
    }
    for(let i=0;i<(hero?32:12);i++){
      const s=1-i*.0064
      path(hero?196:88,z=>surface(TAU*z,s))
      stroke(i%3?jelly:pearl,i===0?2:1,(i===0?.82:.13)*fade)
    }
    // Iridescent crown, bright rim and speckled membrane.
    for(const side of [-1,1]){
      path(52,z=>surface(side*1.77,z))
      stroke(jelly,15,.13*fade)
      stroke(pearl,2,.79*fade)
      stroke(air,6,.22*fade)
    }
    for(let i=0;i<(hero?1340:155);i++){
      const a=rng()*TAU,s=i%3?pow(rng(),.72):.97-rng()*.075
      const [x,y]=surface(a,s)
      const radius=(.48+pow(rng(),4)*2.2)
      const color=i%6?pearl:sun
      dot(x,y,radius,color,(.24+.2*sin(i+time)+rng()*.5)*fade)
      if(i%38===0)glow(x,y,12,jelly,.36*fade)
    }
    c.restore()
  }
  function plankton(p){
    const r=random(903)
    for(let i=0;i<1150;i++){
      const depth=r()**3
      let x=((r()*W+t*(depth+.16)*U*.008)%W)+sin(i+t*.5)*U*.014
      let y=H-((r()*H+t*(depth+.19)*U*.011)%H)
      const dx=x-p.x*W,dy=y-p.y*H
      const dist=sqrt(dx*dx+dy*dy)/U
      if(p.power>0&&dist<.35){
        const k=pow(1-dist/.35,3)*p.power
        x+=k*(dx-.92*dy);y+=k*(dy+.92*dx)
      }
      const b=(.36+.29*sin(t*.75+i*6.1))*(.48+.5*depth)
      const size=U*(.00055+.0023*depth)
      if(i%8===0){
        glow(x,y,size*6,i%3?jelly:fire,b*.8)
      }
      dot(x,y,size,i%7?pearl:sun,b)
    }
  }
  return (time,scheme,p)=>{
    W=canvas.width;H=canvas.height;U=min(W*1.39,H);t=time
    theme=themes[scheme];[ink,blue,air,jelly,pearl,fire,sun]=theme
    base()
    const phone=W/H<.82
    const spread=(x,k)=>x*W+U*.022*sin(t*.39+k)
    const rise=(y,k)=>y*H+U*.026*cos(t*.51+k)
    if(!phone){
      drawJelly(spread(.31,1),rise(.15,5),U*.037,-.4,t+6,.33,false)
      drawJelly(spread(.89,7),rise(.35,0),U*.029,.3,t+1,.28,false)
    }
    drawJelly(spread(phone?.14:.18,3),rise(.57,2),U*.071,.3,t+2,.66,false)
    drawJelly(spread(phone?.88:.81,0),rise(phone?.64:.63,3),U*.093,-.43,t+4,.69,false)
    const shift=p.power*.095
    drawJelly(spread(phone?.57:.55,0)+shift*W*(p.x-.5),
      rise(phone?.35:.385,1)+shift*H*(p.y-.5),
      U*(phone?.235:.209),phone?.3:.46,t,1,true)
    plankton(p)
    for(const f of p.trail){
      const age=(t-f.start)/1.7
      if(age>=1)continue
      const a=1-age
      glow(f.x*W,f.y*H,U*.085,jelly,.09*a)
      for(let i=0;i<14;i++){
        const ang=i*2.31+age*2.2
        const d=U*(.015+age*.13)*sin(i*1.3)
        dot(f.x*W+d*cos(ang),f.y*H+d*sin(ang),a*U*.002,jelly,.85*a)
      }
    }
  }
}
