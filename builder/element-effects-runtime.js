// Okestre element effects v1. Shared by preview and exported projects.
export const FX_ATTRIBUTE = 'data-okestre-effects';
export const defaults = {version:1,enabled:true,magnet:0,tilt:0,press:1,drag:'none',limit:80,inertia:true,stiffness:220,damping:24,mass:1,surface:'none',intensity:.35,color:'#8b5cf6'};
export function normalizeEffects(raw) {
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return null;}}
  if(!raw||raw.version!==1)return null;
  const c={...defaults};
  for(const [key,min,max] of [['magnet',0,40],['tilt',0,20],['press',.8,1],['limit',0,300],['stiffness',20,600],['damping',4,80],['mass',.2,5],['intensity',0,1]]){
    const value=Number(raw[key]);if(Number.isFinite(value))c[key]=Math.min(max,Math.max(min,value));
  }
  c.enabled=raw.enabled!==false;c.inertia=raw.inertia!==false;
  if(['none','x','y','both'].includes(raw.drag))c.drag=raw.drag;
  if(['none','glow','glass','waves'].includes(raw.surface))c.surface=raw.surface;
  if(/^#[0-9a-f]{6}$/i.test(raw.color))c.color=raw.color;
  return c;
}
export function springStep(value,velocity,target,dt,c){
  // Substeps keep the spring stable on slow frames and high stiffness presets.
  const steps=Math.ceil(dt/.008),step=dt/Math.max(1,steps);
  for(let i=0;i<steps;i++){velocity+=(-c.stiffness*(value-target)-c.damping*velocity)/c.mass*step;value+=velocity*step;}
  return [value,velocity];
}
export function startElementEffects(doc=document) {
  const win=doc.defaultView;if(!win||win.__okestreElementEffects)return ()=>{};
  // Canvas authoring owns selection and dragging. Preview/export run the effects.
  if(doc.getElementById('sandbox-root')&&!doc.getElementById('preview-root'))return ()=>{};
  const registry=new Map(),media=win.matchMedia('(prefers-reduced-motion: reduce)');
  let scanQueued=false,stopped=false;
  function attach(el,config){
    if(!(el instanceof win.HTMLElement))return ()=>{};
    const c=config,original={},owned=new Set();
    const set=(key,value)=>{if(!owned.has(key)){original[key]=[el.style.getPropertyValue(key),el.style.getPropertyPriority(key)];owned.add(key);}el.style.setProperty(key,value);};
    let frame=0,last=0,disposed=false,visible=true,dragging=false,moved=false,pointer=null,start=null;
    let target=[0,0,0,1],values=[0,0,0,1],speed=[0,0,0,0],mx=.5,my=.5,overlay=null,gl=null,program=null,buffer=null;
    const reduced=()=>media.matches;
    const active=()=>!disposed&&!reduced()&&visible&&!doc.hidden;
    const wake=()=>{if(active()&&!frame){last=performance.now();frame=win.requestAnimationFrame(tick);}};
    const baseRect=()=>{const r=el.getBoundingClientRect();return {left:r.left-values[0],top:r.top-values[1],width:r.width,height:r.height};};
    if(c.surface!=='none'&&!/^(INPUT|IMG|TEXTAREA|SELECT|VIDEO|IFRAME|CANVAS|SVG|BR|HR)$/.test(el.tagName)){
      if(win.getComputedStyle(el).position==='static')set('position','relative');
      overlay=doc.createElement('canvas');overlay.setAttribute('aria-hidden','true');overlay.setAttribute('data-okestre-fx-layer','');
      overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;opacity:'+c.intensity+';';el.appendChild(overlay);
      if(c.surface==='glass'){overlay.style.backdropFilter='blur(8px)';overlay.style.background='linear-gradient(135deg, #ffffff40, #ffffff05)';}
      if(c.surface==='waves'){
        try{
          gl=overlay.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false});if(!gl)throw Error();
          const shader=(kind,src)=>{const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error();return sh;};
          const vs=shader(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 uv;void main(){uv=(p+1.)*.5;gl_Position=vec4(p,0.,1.);}');
          const fs=shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 uv;uniform float t;uniform vec2 cursor;uniform vec3 color;void main(){float d=distance(uv,cursor);float wave=.5+.5*sin(d*28.-t*2.);float a=wave*.3+pow(max(0.,1.-d),3.)*.4;gl_FragColor=vec4(color,a);}');
          program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error();gl.useProgram(program);
          buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
          const location=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,0,0);
          gl.uniform3f(gl.getUniformLocation(program,'color'),...c.color.slice(1).match(/../g).map(x=>parseInt(x,16)/255));
        }catch{gl=null;overlay.style.background='radial-gradient(circle at center, '+c.color+'80, transparent 70%)';}
      }
    }
    function paint(time){
      if(c.magnet||c.drag!=='none')set('translate',values[0]+'px '+values[1]+'px');
      if(c.tilt)set('rotate',(-((my-.5)*2))+' '+((mx-.5)*2)+' 0 '+values[2]+'deg');
      if(c.press<1)set('scale',String(values[3]));
      if(overlay&&c.surface==='glow')overlay.style.background='radial-gradient(circle at '+mx*100+'% '+my*100+'%, '+c.color+'aa, transparent 70%)';
      if(gl){const dpr=Math.min(win.devicePixelRatio||1,1.5),w=Math.min(1024,Math.max(1,Math.round(el.clientWidth*dpr))),h=Math.min(1024,Math.max(1,Math.round(el.clientHeight*dpr)));if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;gl.viewport(0,0,w,h);}gl.uniform1f(gl.getUniformLocation(program,'t'),time/1000);gl.uniform2f(gl.getUniformLocation(program,'cursor'),mx,1-my);gl.drawArrays(gl.TRIANGLES,0,6);}
    }
    function tick(time){frame=0;if(!active())return;const dt=Math.min(.04,Math.max(.001,(time-last)/1000));last=time;
      let moving=false;for(let i=0;i<4;i++){if(dragging&&i<2)continue;[values[i],speed[i]]=springStep(values[i],speed[i],target[i],dt,c);if(i<2&&c.drag!=='none'&&Math.abs(values[i])>c.limit){values[i]=Math.sign(values[i])*c.limit;speed[i]=0;}if(Math.abs(values[i]-target[i])+Math.abs(speed[i])>.005)moving=true;else{values[i]=target[i];speed[i]=0;}}
      paint(time);if(moving||gl)frame=win.requestAnimationFrame(tick);
    }
    const events=[];const on=(target,event,handler,options)=>{target.addEventListener(event,handler,options);events.push(()=>target.removeEventListener(event,handler,options));};
    const isControl=e=>{const control=e.target.closest('button,a,input,textarea,select,[contenteditable=true]');return control&&control!==el;};
    on(el,'pointermove',e=>{if(!active())return;const r=baseRect();mx=Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width)));my=Math.max(0,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height)));
      if(dragging&&e.pointerId===pointer){const now=performance.now(),dt=Math.max(.008,(now-start.time)/1000);for(let i=0;i<2;i++){if(c.drag===(i?'x':'y'))continue;const next=Math.max(-c.limit,Math.min(c.limit,start.origin[i]+(i?e.clientY-start.y:e.clientX-start.x)));speed[i]=(next-values[i])/dt;values[i]=next;}start.time=now;moved=moved||Math.abs(e.clientX-start.x)+Math.abs(e.clientY-start.y)>5;paint(now);}
      else if(e.pointerType==='mouse'){if(c.magnet&&c.drag==='none'){target[0]=(mx-.5)*2*c.magnet;target[1]=(my-.5)*2*c.magnet;}target[2]=c.tilt;}
      wake();});
    on(el,'pointerleave',()=>{if(!dragging){target[0]=target[1]=target[2]=0;wake();}});
    on(el,'pointerdown',e=>{if(!active()||e.button!==0||isControl(e)||el.matches(':disabled'))return;target[3]=c.press;
      if(c.drag!=='none'){dragging=true;moved=false;pointer=e.pointerId;start={x:e.clientX,y:e.clientY,origin:values.slice(0,2),time:performance.now()};el.setPointerCapture?.(pointer);}wake();});
    const release=e=>{target[3]=1;if(dragging&&e.pointerId===pointer){dragging=false;for(let i=0;i<2;i++){target[i]=Math.max(-c.limit,Math.min(c.limit,values[i]+(c.inertia&&e.type!=='pointercancel'?speed[i]*.08:0)));speed[i]=0;}if(el.hasPointerCapture?.(pointer))el.releasePointerCapture(pointer);pointer=null;}wake();};
    on(win,'pointerup',release);on(win,'pointercancel',release);
    if(c.drag!=='none'){set('touch-action',c.drag==='x'?'pan-y':c.drag==='y'?'pan-x':'none');on(el,'click',e=>{if(moved){e.preventDefault();e.stopPropagation();moved=false;}},true);}
    on(el,'keydown',e=>{if(active()&&(e.key==='Enter'||e.key===' ')){target[3]=c.press;wake();}});on(el,'keyup',()=>{target[3]=1;wake();});on(el,'blur',()=>{target[3]=1;wake();});
    function suspend(){if(frame)win.cancelAnimationFrame(frame);frame=0;if(reduced()){dragging=false;values=target=[0,0,0,1];speed=[0,0,0,0];paint(0);}else wake();}
    on(media,'change',suspend);on(doc,'visibilitychange',()=>{if(doc.hidden){win.cancelAnimationFrame(frame);frame=0;}else wake();});
    const observer=new win.IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(!visible){win.cancelAnimationFrame(frame);frame=0;}else wake();});observer.observe(el);
    paint(0);wake();
    return ()=>{disposed=true;win.cancelAnimationFrame(frame);observer.disconnect();events.forEach(f=>f());if(pointer!==null&&el.hasPointerCapture?.(pointer))el.releasePointerCapture(pointer);if(gl){gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();}overlay?.remove();for(const key of owned){const [value,priority]=original[key];if(value)el.style.setProperty(key,value,priority);else el.style.removeProperty(key);}};
  }
  function scan(){scanQueued=false;if(stopped)return;for(const [el,item] of registry){if(!el.isConnected||el.getAttribute(FX_ATTRIBUTE)!==item.raw){item.stop();registry.delete(el);}}for(const el of doc.querySelectorAll('['+FX_ATTRIBUTE+']')){if(registry.has(el))continue;const raw=el.getAttribute(FX_ATTRIBUTE),config=normalizeEffects(raw);if(config?.enabled)registry.set(el,{raw,stop:attach(el,config)});}}
  const observer=new win.MutationObserver(()=>{if(!scanQueued){scanQueued=true;queueMicrotask(scan);}});observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:[FX_ATTRIBUTE]});scan();
  const stop=()=>{stopped=true;observer.disconnect();for(const item of registry.values())item.stop();registry.clear();delete win.__okestreElementEffects;};win.__okestreElementEffects={stop};return stop;
}
