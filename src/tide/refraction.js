import {WebGLRenderer,CanvasTexture,LinearFilter,OrthographicCamera,PlaneGeometry,Mesh,Scene,ShaderMaterial,Vector2} from 'three'
export function refraction(base,context){
  const renderer=new WebGLRenderer({canvas:context.canvas,context,preserveDrawingBuffer:true})
  const lens=new OrthographicCamera(-1,1,1,-1,0,1), scene=new Scene()
  const ocean=new CanvasTexture(base)
  ocean.generateMipmaps=false
  ocean.minFilter=LinearFilter
  const uniforms={
    frame:{value:ocean},uTime:{value:0},aspect:{value:1},
    cursor:{value:new Vector2()},intensity:{value:0}
  }
  const glass=new ShaderMaterial({
    uniforms,
    depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D frame;
      uniform float uTime, aspect, intensity;
      uniform vec2 cursor;
      varying vec2 vUv;
      float grain(vec2 p){
        vec3 s=fract(vec3(p.xyx)*.1031);
        s+=dot(s,s.yzx+33.33);
        return fract((s.x+s.y)*s.z);
      }
      void main(){
        vec2 px=vec2(aspect,1.);
        vec2 d=(vUv-cursor)*px;
        float r=length(d);
        float ripple=intensity*exp(-10.*r);
        vec2 refractUv=vUv+vec2(
          sin(vUv.y*20.+uTime*.6+cos(vUv.x*11.))*.0014,
          sin(vUv.x*13.-uTime*.7+cos(vUv.y*12.))*.001);
        refractUv+=ripple*(d.yx*vec2(1.,-1.)*.58+d/max(r,.00001)*sin(r*88.-uTime*6.)*.022)/px;
        vec3 light=texture2D(frame,refractUv).rgb;
        vec2 q=vec2(.002,0.)/px;
        vec2 h=vec2(0.,.002);
        vec3 bloom=texture2D(frame,refractUv+q).rgb+texture2D(frame,refractUv-q).rgb
          +texture2D(frame,refractUv+h).rgb+texture2D(frame,refractUv-h).rgb;
        light+=bloom*bloom*.017;
        light+=vec3(.16,.5,.6)*ripple;
        light*=1.-.76*pow(length(vUv-.5),2.);
        light+=(grain(gl_FragCoord.xy)-.5)*.024;
        gl_FragColor=vec4(light,1.);
      }`
  })
  scene.add(new Mesh(new PlaneGeometry(2,2),glass))
  return {
    render(t,p){
      uniforms.uTime.value=t
      uniforms.cursor.value.set(p.x,1-p.y)
      uniforms.intensity.value=p.power
      ocean.needsUpdate=true
      renderer.render(scene,lens)
    },
    resize(w,h){
      uniforms.aspect.value=w/h
      renderer.setSize(w,h,false)
    }
  }
}
