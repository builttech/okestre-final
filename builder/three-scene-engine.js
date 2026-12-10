import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FontLoader} from 'three/addons/loaders/FontLoader.js';
import {TextGeometry} from 'three/addons/geometries/TextGeometry.js';
import fontData from 'three/examples/fonts/helvetiker_regular.typeface.json';

const clamp=(v,min,max,fallback=min)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
function disposeObject(root){
 const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set();
 root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.skeleton)skeletons.add(o.skeleton);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
 for(const t of textures){t.dispose();if(typeof ImageBitmap!=='undefined'&&t.source?.data instanceof ImageBitmap)t.source.data.close();}
 for(const m of materials)m.dispose();for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();
}
function validAsset(value,base=document.baseURI){
 const raw=String(value||'').trim();if(!raw)return '';
 const u=new URL(raw,base);if(!['http:','https:','blob:','data:'].includes(u.protocol))throw Error('Unsupported asset URL');
 return u.href;
}
function color(value,fallback){try{return new THREE.Color(value||fallback);}catch{return new THREE.Color(fallback);}}
function makeGeoTexture(countries,c){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Map texture unavailable');
 ctx.fillStyle=c.ocean;ctx.fillRect(0,0,1024,512);
 for(const country of countries){ctx.beginPath();for(const polygon of country.polygons)for(const ring of polygon){ring.forEach(([lon,lat],i)=>{const x=(lon+180)/360*1024,y=(90-lat)/180*512;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();}ctx.fillStyle=c.color;ctx.fill('evenodd');if(c.borders){ctx.strokeStyle=c.accent;ctx.lineWidth=.5;ctx.stroke();}}
 const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
}
function shapeFromPolygon(polygon){
 if(!polygon?.[0]||polygon[0].length<4)return null;
 const fill=(path,ring)=>{ring.forEach(([lon,lat],i)=>{const x=lon/180*1.65,y=lat/90*.82;i?path.lineTo(x,y):path.moveTo(x,y);});path.closePath();};
 const shape=new THREE.Shape();fill(shape,polygon[0]);for(const ring of polygon.slice(1)){if(ring.length>=4){const h=new THREE.Path();fill(h,ring);shape.holes.push(h);}}return shape;
}
function makeTerrain(c){
 const n=Math.round(clamp(c.resolution,12,96,48)),g=new THREE.PlaneGeometry(3,2,n,n),a=g.attributes.position,cols=[];
 const low=color(c.color,'#124f66'),high=color(c.accent,'#b5f3ce'),v=new THREE.Color();
 for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=(Math.sin(x*3.4)*Math.cos(y*3.7)*.46+Math.sin((x+y)*7.5)*.14+Math.cos(x*9-y*5)*.07+.3)*clamp(c.height,0,1.5,.65);a.setZ(i,z);v.copy(low).lerp(high,clamp((z+.2)/.9,0,1));cols.push(v.r,v.g,v.b);}
 g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.computeVertexNormals();
 const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:clamp(c.roughness,0,1,.88),metalness:clamp(c.metalness,0,1,0),side:THREE.DoubleSide,wireframe:!!c.wireframe}));mesh.rotation.x=-Math.PI*.28;return mesh;
}
function makeText(c){
 const font=new FontLoader().parse(fontData);let text=String(c.text||'Okestre').slice(0,48);
 // The shipped font has limited coverage. Use its explicit fallback glyph.
 text=Array.from(text).map(ch=>font.data.glyphs[ch]?ch:'?').join('');
 const g=new TextGeometry(text,{font,size:.5,depth:clamp(c.depth,.02,.5,.12),curveSegments:8,bevelEnabled:!!c.bevel,bevelThickness:.025,bevelSize:.018,bevelSegments:3});g.center();g.computeBoundingBox();
 const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:color(c.color,'#a78bfa'),roughness:clamp(c.roughness,0,1,.38),metalness:clamp(c.metalness,0,1,.3),wireframe:!!c.wireframe}));const span=g.boundingBox.getSize(new THREE.Vector3());m.scale.setScalar(2.7/Math.max(span.x,span.y,span.z,1));return m;
}
export function mountThreeScene(host,c,kind,countries,staticCanvas){
 let renderer;
 const status=(s,message='')=>{host.dataset.okestre3dStatus=s;host.setAttribute('aria-label',message||kind);const node=host.querySelector('[data-scene-status]');if(node){node.textContent=message;node.hidden=!message;}};
 try{renderer=new THREE.WebGLRenderer({antialias:c.quality!=='low',alpha:true,powerPreference:'low-power',preserveDrawingBuffer:!!staticCanvas});}
 catch{status('fallback','WebGL 2 indisponível neste dispositivo');return ()=>{};}
 const canvas=renderer.domElement;canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;outline-offset:-2px;';canvas.dataset.sceneWebgl='true';canvas.tabIndex=staticCanvas||!c.interactive?-1:0;canvas.setAttribute('aria-label',kind+' — drag or arrow keys to rotate');if(!staticCanvas&&c.interactive)canvas.style.touchAction='none';
 host.prepend(canvas);renderer.setClearColor(color(c.background,'#080d1d'),c.transparent?0:1);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.01,100),group=new THREE.Group();scene.add(group);
 scene.add(new THREE.HemisphereLight(0xffffff,0x334155,clamp(c.ambient,0,3,1.1)));
 const sun=new THREE.DirectionalLight(0xffffff,clamp(c.light,0,5,2.4));sun.position.set(3,4,5);scene.add(sun);
 const rim=new THREE.DirectionalLight(color(c.accent,'#93c5fd'),.7);rim.position.set(-4,2,-3);scene.add(rim);
 let yaw=clamp(c.yaw,-360,360,15)*Math.PI/180,pitch=clamp(c.pitch,-85,85,12)*Math.PI/180,zoom=clamp(c.zoom,.5,2.5,1),disposed=false,visible=true,raf=0,last=0,drag=false,moved=false,x0=0,y0=0,selected=null,mixer=null,loading=false;
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 const ray=new THREE.Raycaster();const mouse=new THREE.Vector2();
 const material=(v)=>new THREE.MeshStandardMaterial({color:color(v,'#38bdf8'),roughness:clamp(c.roughness,0,1,.6),metalness:clamp(c.metalness,0,1,.08),wireframe:!!c.wireframe});
 const render=()=>{if(disposed||!visible||document.hidden)return;group.rotation.set(pitch,yaw,0,'YXZ');camera.position.set(0,0,4.8/zoom);camera.lookAt(0,0,0);renderer.render(scene,camera);};
 function wake(){if(!disposed&&visible&&!document.hidden&&!raf)raf=requestAnimationFrame(tick);}
 function tick(now){raf=0;if(disposed||!visible||document.hidden)return;const dt=Math.min(.05,(now-(last||now))/1000);last=now;const animate=!staticCanvas&&!media.matches&&!!c.animate;
  if(animate&&!drag){yaw+=dt*clamp(c.speed,0,5,1)*.24;if(mixer)mixer.update(dt);}render();if(animate&&!drag)wake();}
 function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h||disposed)return;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,c.quality==='high'?2:c.quality==='low'?1:1.5,2048/Math.max(w,h)));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();wake();}
 function fit(object){const bounds=new THREE.Box3().setFromObject(object),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),span=Math.max(size.x,size.y,size.z);if(!Number.isFinite(span)||span<1e-7)throw Error('Model has no visible geometry');const pivot=new THREE.Group();pivot.add(object);object.position.sub(center);pivot.scale.setScalar(2.5/span);group.add(pivot);}
 function addEarth(){
  const segments=c.quality==='low'?32:64,g=new THREE.SphereGeometry(1.23,segments,segments/2),m=material('#ffffff');
  m.map=makeGeoTexture(countries,c);group.add(new THREE.Mesh(g,m));
  const atmosphere=new THREE.Mesh(new THREE.SphereGeometry(1.26,segments,segments/2),new THREE.MeshBasicMaterial({color:color(c.accent,'#66aaff'),transparent:true,opacity:clamp(c.atmosphere,0,.5,.1),side:THREE.BackSide,depthWrite:false}));group.add(atmosphere);
  if(c.textureUrl){try{const u=validAsset(c.textureUrl);new THREE.TextureLoader().load(u,t=>{if(disposed){t.dispose();return;}m.map?.dispose();t.colorSpace=THREE.SRGBColorSpace;m.map=t;m.needsUpdate=true;wake();},undefined,()=>{if(!disposed)status('ready','Texture unavailable — using local map');});}catch{status('ready','Invalid texture — using local map');}}
 }
 function addMap(){
  const depth=clamp(c.depth,.015,.3,.08);
  for(const country of countries){const mat=material(c.color);let count=0;for(const poly of country.polygons){const shape=shapeFromPolygon(poly);if(!shape)continue;const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:1});const mesh=new THREE.Mesh(geo,mat);mesh.userData.country=country;group.add(mesh);count++;}if(!count)mat.dispose();}
 }
 async function addModel(){
  if(!c.modelUrl){const demo=new THREE.Mesh(new THREE.IcosahedronGeometry(.95,0),new THREE.MeshStandardMaterial({color:color(c.color,'#a78bfa'),wireframe:true}));group.add(demo);status('empty','Choose a GLB or glTF model');return;}
  loading=true;status('loading','Loading 3D model…');
  try{const url=validAsset(c.modelUrl);const manager=new THREE.LoadingManager();
   manager.setURLModifier(raw=>validAsset(raw,url));const loader=new GLTFLoader(manager);
   const gltf=await loader.loadAsync(url);
   if(disposed){disposeObject(gltf.scene);return;}
   try{fit(gltf.scene);}catch(e){disposeObject(gltf.scene);throw e;}
   if(gltf.animations?.length){mixer=new THREE.AnimationMixer(gltf.scene);mixer.clipAction(gltf.animations[0]).play();}
   status('ready');wake();
  }catch(e){if(!disposed)status('error','Unable to load model. Use an uncompressed GLB or glTF with accessible assets.');}
  finally{loading=false;}
 }
 try{
  if(kind==='earth')addEarth();
  else if(kind==='extruded')addMap();
  else if(kind==='terrain')group.add(makeTerrain(c));
  else if(kind==='text')group.add(makeText(c));
  else if(kind==='model')void addModel();
  if(kind!=='model')status('ready');
 }catch{status('error','Unable to create 3D scene');}
 function select(e){
  if(kind!=='extruded')return;
  const b=canvas.getBoundingClientRect();mouse.set((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1);ray.setFromCamera(mouse,camera);
  const hit=ray.intersectObjects(group.children,true).find(h=>h.object.userData.country);
  if(selected)selected.color.copy(color(c.color,'#38bdf8'));selected=null;delete host.dataset.selectedCountry;
  if(hit){const country=hit.object.userData.country;selected=hit.object.material;selected.color.copy(color(c.accent,'#a5f3fc'));host.dataset.selectedCountry=country.name;host.dispatchEvent(new CustomEvent('okestre:3d-select',{bubbles:true,detail:{country:country.name,countryId:country.id,marker:''}}));}wake();
 }
 const down=e=>{if(e.button!==0)return;drag=true;moved=false;x0=e.clientX;y0=e.clientY;canvas.setPointerCapture?.(e.pointerId);};
 const move=e=>{if(!drag)return;const dx=e.clientX-x0,dy=e.clientY-y0;if(Math.abs(dx)+Math.abs(dy)>2)moved=true;yaw+=dx*.008;pitch=clamp(pitch+dy*.008,-1.5,1.5);x0=e.clientX;y0=e.clientY;wake();};
 const up=e=>{if(!drag)return;drag=false;if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(!moved)select(e);wake();};
 const cancel=()=>{drag=false;wake();};
 const wheel=e=>{if(!c.zoomEnabled)return;e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.5,2.5);wake();};
 const key=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Escape'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')yaw-=.15;if(e.key==='ArrowRight')yaw+=.15;if(e.key==='ArrowUp')pitch=clamp(pitch-.15,-1.5,1.5);if(e.key==='ArrowDown')pitch=clamp(pitch+.15,-1.5,1.5);if(e.key==='+')zoom=clamp(zoom+.1,.5,2.5);if(e.key==='-')zoom=clamp(zoom-.1,.5,2.5);if(e.key==='Escape'){yaw=clamp(c.yaw,-360,360,15)*Math.PI/180;pitch=clamp(c.pitch,-85,85,12)*Math.PI/180;zoom=clamp(c.zoom,.5,2.5,1);if(selected){selected.color.copy(color(c.color,'#38bdf8'));selected=null;}delete host.dataset.selectedCountry;}wake();};
 const events=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancel],['lostpointercapture',cancel],['wheel',wheel],['keydown',key]];
 if(!staticCanvas&&c.interactive)for(const [name,fn] of events)canvas.addEventListener(name,fn,{passive:name!=='wheel'});
 const contextLost=e=>{e.preventDefault();cancelAnimationFrame(raf);raf=0;status('fallback','WebGL context lost');};
 const contextRestored=()=>{status(loading?'loading':'ready');last=0;wake();};
 canvas.addEventListener('webglcontextlost',contextLost);canvas.addEventListener('webglcontextrestored',contextRestored);
 const ro=new ResizeObserver(resize);ro.observe(host);
 const io=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??false;last=0;if(visible)wake();else{cancelAnimationFrame(raf);raf=0;}});io.observe(host);
 const changed=()=>{last=0;wake();};document.addEventListener('visibilitychange',changed);media.addEventListener('change',changed);resize();
 return()=>{disposed=true;cancelAnimationFrame(raf);ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',changed);media.removeEventListener('change',changed);for(const [name,fn] of events)canvas.removeEventListener(name,fn);canvas.removeEventListener('webglcontextlost',contextLost);canvas.removeEventListener('webglcontextrestored',contextRestored);if(mixer){mixer.stopAllAction();mixer.uncacheRoot(mixer.getRoot());}disposeObject(group);renderer.dispose();renderer.forceContextLoss();canvas.remove();};
}
