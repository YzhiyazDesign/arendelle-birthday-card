import {buildIceSculpture} from './crystal-sculpture.js?v=ice13';
import {createIceFinish,applyIceReflections} from './ice-finish.js?v=ice15';
import {addFountainGround} from './fountain-shadows.js?v=sun14';
import {createDaylightEnvironment} from './daylight.js?v=sun14';
import {addBowlCasting} from './bowl-casting.js?v=cast11';
import {createFountainWater} from './fountain-water.js?v=sun14';
import * as THREE from './assets/three/three.module.js';
import {mergeGeometries} from './assets/three/BufferGeometryUtils.js';
import {createSceneTextures} from './scene-textures.js';
import {preloadPhotoAssets} from './photo-assets.js?v=clock23';
export {preloadPhotoAssets};

// Real mesh geometry, one render loop owned by the photo booth, no remote assets.
export async function createFountain({onFallback=()=>{}}={}){
 const photos=await preloadPhotoAssets(),photoTextures=[];
 function photoTexture(canvas){if(!canvas)return null;const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;photoTextures.push(t);return t;}
 const villageTexture=photoTexture(photos.village),bronzeTexture=photoTexture(photos.bronze),stoneTexture=photoTexture(photos.stone);
 const mobile=matchMedia('(max-width: 700px)').matches,reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const shortScene=matchMedia('(max-width: 700px) and (max-height: 700px)');
 const renderer=new THREE.WebGLRenderer({antialias:!mobile,alpha:false,powerPreference:'low-power',preserveDrawingBuffer:false});
 renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 renderer.transmissionResolutionScale=mobile?.48:.6;
 const scene=new THREE.Scene();scene.background=villageTexture??new THREE.Color('#67b3ee');scene.fog=new THREE.Fog('#cce5f4',22,42);
 const camera=new THREE.PerspectiveCamera(43,.8,.1,65);
 // Match the selected Mini print. Both previews and exports share this camera.
 const angle=THREE.MathUtils.degToRad(-8);
 const distance=10.5/.87;
 camera.position.set(Math.sin(angle)*distance,2.72,Math.cos(angle)*distance);
 camera.lookAt(.32,3.45,0);
 const fountain=new THREE.Group();
 scene.add(fountain);
 const frameUp=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
 const originDepth=camera.getWorldDirection(new THREE.Vector3()).dot(camera.position)*-1;
 const frameHeight=2*originDepth*Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
 scene.add(new THREE.HemisphereLight('#bbd7fa','#9c9789',.67));
 // The sun catches the right rim and throws the bowl shadow to the rear left.
 const sun=new THREE.DirectionalLight('#ffefd4',3.85);
 sun.position.set(8,9,6);
 sun.castShadow=true;
 sun.shadow.mapSize.set(mobile?512:1024,mobile?512:1024);
 Object.assign(sun.shadow.camera,{left:-5.9,right:5.9,top:6.6,bottom:-4.8,near:.5,far:35});
 sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.bias=-.0004;
 sun.shadow.normalBias=.025;
 scene.add(sun);
 const rim=new THREE.DirectionalLight('#bed5f4',.13);rim.position.set(-5,6,-4);scene.add(rim);
 const environment=createDaylightEnvironment(renderer,photos.village,sun.position);
 scene.environment=environment.texture;
 const standard=(color,roughness=.75,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
 const bronze=standard('#386d65',.39,.62),bronzeEdge=standard('#8eaa9c',.37,.51),stone=standard('#d2d1bf'),rimStone=standard('#aaa596',.88),darkStone=standard('#84908b');
 const wood=standard('#685849'),trim=standard('#cbbc98'),roof=standard('#c1c8cb',.91),roofEdge=standard('#7a878c'),windowMat=standard('#526f7d',.16,.23),glassDark=standard('#334b5b',.26,.16),leaf=standard('#73916d');
 const textures=createSceneTextures(Math.min(4,renderer.capabilities.getMaxAnisotropy()));
 roof.map=textures.roof;roof.bumpMap=textures.roof;roof.bumpScale=.022;
 stone.map=textures.stone;stone.bumpMap=textures.stone;stone.bumpScale=.030;
 bronze.map=textures.patina;bronze.bumpMap=textures.patina;bronze.bumpScale=.012;
 if(bronzeTexture){bronzeTexture.wrapS=bronzeTexture.wrapT=THREE.RepeatWrapping;bronze.map=bronzeTexture;bronze.color.set('#fffff5');bronze.roughness=.54;bronze.metalness=.20;bronze.emissive.set('#536f60');bronze.emissiveIntensity=.10;bronze.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.rgb *= 1.65;');};}
 if(stoneTexture){stoneTexture.wrapS=stoneTexture.wrapT=THREE.RepeatWrapping;stoneTexture.repeat.set(4,1);stone.map=stoneTexture;stone.bumpMap=stoneTexture;stone.bumpScale=.024;stone.color.set('#c1c1b9');}
 wood.map=textures.planks;wood.bumpMap=textures.planks;wood.bumpScale=.009;
 const rose=standard('#b27398'),blossom=standard('#ded0e4'),iron=standard('#38494e',.45,.45),lantern=standard('#d7bd83',.37,.1);
 const fountainBuckets=new Map(),villageBuckets=new Map(),geometries=new Set(),materials=new Set([bronze,bronzeEdge,stone,rimStone,darkStone,wood,trim,roof,roofEdge,windowMat,glassDark,leaf,rose,blossom,iron,lantern]);
 let buckets=fountainBuckets;
 const matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),quat=new THREE.Quaternion(),scale=new THREE.Vector3(),euler=new THREE.Euler();
 function staticPart(geometry,material,p=[0,0,0],s=[1,1,1],r=[0,0,0]){
  const g=geometry.index?geometry.toNonIndexed():geometry.clone();geometry.dispose();
  if(!g.getAttribute('normal'))g.computeVertexNormals();if(!g.getAttribute('uv'))g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count*2),2));
  pos.fromArray(p);scale.fromArray(s);quat.setFromEuler(euler.set(...r));matrix.compose(pos,quat,scale);g.applyMatrix4(matrix);
  if(!buckets.has(material))buckets.set(material,[]);buckets.get(material).push(g);materials.add(material);
 }
 function box(mat,x,y,z,w,h,d,r=[0,0,0]){staticPart(new THREE.BoxGeometry(w,h,d),mat,[x,y,z],[1,1,1],r);}
 function rod(mat,a,b,r=.035){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),delta=B.clone().sub(A);const g=new THREE.CylinderGeometry(r,r,delta.length(),5);g.rotateX(0);const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());g.applyQuaternion(q);g.translate(...A.add(B).multiplyScalar(.5).toArray());staticPart(g,mat);}
 function lathe(points,mat,segments=48){staticPart(new THREE.LatheGeometry(points.map(p=>new THREE.Vector2(...p)),segments),mat);}
 // Circular masonry basin with fitted radial coping, rather than rotated boxes.
 lathe([[2.23,.06],[2.48,.06],[2.55,.16],[2.55,.57],[2.62,.60],[2.62,.66],[2.35,.66],[2.31,.51],[2.23,.06]],stone,64);
 function copingBlock(a0,a1){
  const section=[[2.31,.62],[2.31,.725],[2.335,.75],[2.625,.75],[2.65,.725],[2.65,.62],[2.625,.60],[2.335,.60]],v=[],idx=[],steps=2;
  for(let j=0;j<=steps;j++){const a=a0+(a1-a0)*j/steps;for(const [r,y] of section)v.push(Math.sin(a)*r,y,Math.cos(a)*r);}
  for(let j=0;j<steps;j++)for(let k=0;k<8;k++){const n=(k+1)%8,p=j*8+k,q=j*8+n;idx.push(p,q,q+8,p,q+8,p+8);}
  for(let k=1;k<7;k++){idx.push(0,k+1,k);const p=steps*8;idx.push(p,p+k,p+k+1);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;
 }
 for(let n=0;n<36;n++){const a=n/36*Math.PI*2;staticPart(copingBlock(a+.0025,a+Math.PI*2/36-.0025),rimStone);}
 lathe([[2.50,.10],[2.575,.10],[2.585,.14],[2.55,.18]],rimStone,64);
 // The narrower turned foot supports the separate, shallow cast-bronze bowl.
 lathe([[.55,.43],[.66,.47],[.70,.53],[.70,.60],[.66,.64],[.57,.69],[.47,.80],[.41,.94],[.40,1.04],[.44,1.14],[.52,1.19],[.53,1.28],[.58,1.34],[.64,1.40]],bronze,64);
 addBowlCasting({staticPart,bronzeSource:photos.bronze,texturesToDispose:photoTextures,edgeMaterial:bronzeEdge});
 lathe([[.662,.50],[.715,.505],[.72,.53],[.70,.55]],bronzeEdge,48);
 lathe([[.675,.60],[.704,.60],[.704,.625],[.66,.65]],bronzeEdge,48);
 lathe([[.44,1.145],[.49,1.16],[.52,1.185],[.47,1.19]],bronzeEdge,48);
 const stemBronze=standard('#968052',.42,.52);stemBronze.side=THREE.DoubleSide;materials.add(stemBronze);
 lathe([[.16,1.64],[.23,2.05],[.30,2.18],[.24,2.38],[.12,2.50],[.065,2.72]],stemBronze,24);
 // Stamped, curved pointed petals: a small grid forms a visible central ridge.
 const petalBronze=standard('#94b3a7',.35,.50);petalBronze.side=THREE.DoubleSide;materials.add(petalBronze);
 function basinPetal(w,h,bend=.06,ridge=.025){
  const v=[],idx=[],rows=5;
  for(let j=0;j<=rows;j++){const t=j/rows,spread=Math.pow(Math.sin(Math.PI*t),.72)*.5+.015*(1-t);for(let k=0;k<3;k++){const s=k-1;v.push(s*w*spread,t*h,bend*t*t+ridge*(1-s*s)*Math.sin(Math.PI*t));}}
  for(let j=0;j<rows;j++)for(let k=0;k<2;k++){const p=j*3+k;idx.push(p,p+1,p+4,p,p+4,p+3);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;
 }
 // A casting has a scalloped lotus cup, a circular boss and a hanging spear point.
 // Cross sections use local X along the rim and +Z towards the person taking the photo.
 function lotusCup() {
  const vertices=[],indices=[];
  const profile=[[.068,0,1],[.120,.055,1.05],[.162,.143,1.03],[.174,.207,.80],[.151,.267,.055]];
  const columns=5,rows=profile.length;
  for(let petal=0;petal<5;petal++){
   const start=vertices.length/3;
   const direction=petal*2*Math.PI/5;
   for(const [radius,height,spread] of profile){
    for(let column=0;column<columns;column++){
     const lane=column/(columns-1)*2-1;
     const angle=direction+lane*spread*Math.PI/5;
     const fold=Math.sin(height/.267*Math.PI);
     const r=radius+.018*(1-Math.abs(lane))*fold;
     vertices.push(Math.sin(angle)*r,height-.020*lane*lane*fold,Math.cos(angle)*r);
    }
   }
   for(let j=0;j<rows-1;j++)for(let k=0;k<columns-1;k++){
    const p=start+j*columns+k;
    indices.push(p,p+1,p+columns+1,p,p+columns+1,p+columns);
   }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
 }
 function rimPendant() {
  // Keep a convex ridge on both sides of the blade so it still catches the sun in profile.
  const vertices=[],indices=[];
  const bands=[[.042,.030,.000,.000],[.064,.039,-.060,.006],[.045,.032,-.148,.002],[.010,.012,-.262,-.018]];
  for(const [width,depth,height,offset] of bands){
   vertices.push(-width,height,offset, 0,height,offset+depth, width,height,offset, 0,height,offset-depth);
  }
  for(let j=0;j<bands.length-1;j++)for(let k=0;k<4;k++){
   const a=j*4+k,b=j*4+(k+1)%4;
   indices.push(a,a+4,b,b,a+4,b+4);
  }
  const tip=vertices.length/3;
  vertices.push(0,-.293,-.024);
  for(let k=0;k<4;k++)indices.push(12+k,tip,12+(k+1)%4);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  const faceted=geometry.toNonIndexed();
  geometry.dispose();
  faceted.computeVertexNormals();
  return faceted;
 }
 const bossSection=[[.001,-.025],[.083,-.025],[.093,-.014],[.093,.007],[.081,.022],[.069,.022],[.060,.013],[.045,.014],[.035,.027],[.001,.034]];
 for(let n=0;n<8;n++){
  const angle=n*Math.PI/4;
  const at=(radius,height)=>[Math.sin(angle)*radius,height,Math.cos(angle)*radius];
  const turn=[0,angle,0];
  const collar=new THREE.LatheGeometry([[.067,0],[.113,.022],[.119,.043],[.106,.058]].map(p=>new THREE.Vector2(...p)),12);
  staticPart(collar,bronzeEdge,at(1.986,2.238));
  staticPart(lotusCup(),petalBronze,at(1.986,2.279),[1,1,1],turn);
  const bud=new THREE.LatheGeometry([[.067,.018],[.108,.090],[.111,.152],[.082,.194],[0,.226]].map(p=>new THREE.Vector2(...p)),10);
  staticPart(bud,bronzeEdge,at(1.986,2.279));
  const boss=new THREE.LatheGeometry(bossSection.map(p=>new THREE.Vector2(...p)),16);
  boss.rotateX(Math.PI/2);
  staticPart(boss,petalBronze,at(2.044,2.177),[1,1,1],turn);
  staticPart(rimPendant(),petalBronze,at(2.042,2.121),[1,1,1],turn);
 }

 // Recessed inspection grille on the front-right masonry course.
 const grilleAngle=.34,grilleRadius=2.558;
 function grillePoint(x,y,depth=0){const a=grilleAngle,r=grilleRadius+depth;return [Math.sin(a)*r+Math.cos(a)*x,y,Math.cos(a)*r-Math.sin(a)*x];}
 box(iron,...grillePoint(0,.365),.60,.285,.014,[0,grilleAngle,0]);
 for(const sign of [-1,1]){box(darkStone,...grillePoint(sign*.32,.365,.012),.045,.34,.055,[0,grilleAngle,0]);box(darkStone,...grillePoint(0,.365+sign*.17,.012),.68,.045,.055,[0,grilleAngle,0]);}
 for(const x of [-.22,-.11,0,.11,.22])rod(iron,grillePoint(x,.235,.016),grillePoint(x,.495,.016),.008);
 for(const sign of [-1,1])rod(iron,grillePoint(-.28,.365-sign*.125,.023),grillePoint(.28,.365+sign*.125,.023),.009);

 lathe([[.66,.26],[.66,.33],[.63,.37],[.55,.43]],bronze,48);
 // Open calyx supporting the crystal stem.
 for(let k=0;k<5;k++){const b=k/5*Math.PI*2;staticPart(basinPetal(.39,.51,.20,.04),stemBronze,[Math.sin(b)*.13,2.46,Math.cos(b)*.13],[1,1,1],[0,b,0]);}
 const o=new THREE.Object3D();
 addFountainGround(fountain,{photographic:Boolean(villageTexture),geometries,materials});
 // Norwegian-style gabled facades, pitched roofs, timber outlines and small windows.
 function house(x,z,w,h,d,paint,peak){
  const wall=standard(paint,.85);wall.map=textures.planks;wall.bumpMap=textures.planks;wall.bumpScale=.018;materials.add(wall);box(wall,x,h/2,z,w,h,d);
  const tri=new THREE.Shape();tri.moveTo(-w/2,0);tri.lineTo(w/2,0);tri.lineTo(0,peak);tri.closePath();staticPart(new THREE.ShapeGeometry(tri),wall,[x,h,z+d/2+.005]);
  const pitch=Math.atan2(peak,w/2),slope=Math.hypot(w/2,peak);
  for(const side of [-1,1]){box(roof,x+side*w/4,h+peak/2,z,slope+.15,.10,d+.24,[0,0,-side*pitch]);rod(roofEdge,[x+side*(w/2+.06),h-.03,z+d/2+.14],[x,h+peak+.12,z+d/2+.14],.065);}
  rod(wood,[x-w/2,h,z+d/2+.035],[x,h+peak,z+d/2+.035],.055);rod(wood,[x,h+peak,z+d/2+.035],[x+w/2,h,z+d/2+.035],.055);
  for(const xx of [x-w/2+.08,x,x+w/2-.08])box(wood,xx,h/2,z+d/2+.035,.07,h,.06);
  for(let y=.3;y<h;y+=.45)box(trim,x,y,z+d/2+.02,w,.025,.035);
  function window(xx,yy,ww=.42,hh=.72){box(wood,xx,yy,z+d/2+.05,ww+.18,hh+.19,.10);box(trim,xx,yy,z+d/2+.08,ww+.10,hh+.10,.09);box(windowMat,xx,yy,z+d/2+.14,ww,hh,.035);box(trim,xx,yy,z+d/2+.17,.027,hh,.025);box(trim,xx,yy,z+d/2+.17,ww,.027,.025);box(trim,xx,yy+hh/2+.1,z+d/2+.13,ww+.23,.065,.16);box(wood,xx,yy-hh/2-.09,z+d/2+.14,ww+.19,.07,.21);if(yy<h){box(wood,xx,yy-hh/2-.17,z+d/2+.18,ww+.1,.12,.22);for(let k=0;k<4;k++){const fx=xx-ww*.36+k*ww*.24;staticPart(new THREE.SphereGeometry(1,5,3),leaf,[fx,yy-hh/2-.10,z+d/2+.29],[.08,.065,.07]);staticPart(new THREE.SphereGeometry(.039,5,3),k%2?rose:blossom,[fx,yy-hh/2-.055,z+d/2+.31]);}}}
  for(const dx of [-.29,.29])for(const yy of [h*.34,h*.75])window(x+dx*w,yy);
  window(x,h+peak*.36,.30,.48);box(wood,x,.66,z+d/2+.12,.5,1.28,.08);box(glassDark,x,.85,z+d/2+.17,.28,.45,.025);
  box(darkStone,x+w*.28,h+peak*.57,z-.23,.24,.94,.28);
 }
 if(!villageTexture){
 buckets=villageBuckets;
 house(-5.1,-5.6,2.2,3.4,2.2,'#72859d',1.8);house(-2.8,-5.4,2.0,3.0,2.4,'#8d7e99',2.0);house(-.6,-6.2,2.2,3.1,2.3,'#b79866',2.3);house(1.9,-5.8,2.3,3.0,2.2,'#c5a363',2.1);house(4.4,-5.3,2.3,3.3,2.1,'#6aa2b8',2.15);house(6.7,-6,2.2,3.1,2.1,'#b7b2a8',1.9);
 // Fish-scale slate relief is a material atlas, avoiding thousands of extra tiles.
 for(const x of [-4,4.8]){
  rod(wood,[x,0,-2.8],[x,4,-2.8],.035);box(standard('#4b9ac4'),x+.32,3.25,-2.8,.55,1.0,.035);box(standard('#86b8d1'),x+.32,3.25,-2.77,.055,1,.02);
  staticPart(new THREE.OctahedronGeometry(.13),trim,[x+.32,3.30,-2.73],[1,1,.15]);
 }
 for(const [x,z] of [[-5,-2.5],[5.8,-2.2],[-7,-5],[7,-4]]){
  rod(wood,[x,0,z],[x,2.7,z],.08);for(let k=0;k<19;k++){const a=k*2.399,r=.32+.25*((k*7)%11)/11;staticPart(new THREE.SphereGeometry(1,5,3),leaf,[x+Math.sin(a)*r,2.2+((k*3)%9)*.11,z+Math.cos(a)*r],[.33,.36,.30]);}
 }
 for(const x of [-3.8,3.9]){rod(iron,[x,.08,-1.9],[x,3.8,-1.9],.036);staticPart(new THREE.CylinderGeometry(.12,.17,.16,8),iron,[x,.12,-1.9]);const arm=new THREE.CatmullRomCurve3([new THREE.Vector3(x,3.6,-1.9),new THREE.Vector3(x+.18,3.9,-1.9),new THREE.Vector3(x+.48,3.86,-1.9),new THREE.Vector3(x+.53,3.61,-1.9)]);staticPart(new THREE.TubeGeometry(arm,12,.025,5,false),iron);box(lantern,x+.53,3.35,-1.9,.19,.35,.19);box(iron,x+.53,3.14,-1.9,.25,.05,.25);staticPart(new THREE.ConeGeometry(.21,.16,4),iron,[x+.53,3.60,-1.9],[1,1,1],[0,Math.PI/4,0]);for(const dx of [-.105,.105])for(const dz of [-.105,.105])rod(iron,[x+.53+dx,3.15,-1.9+dz],[x+.53+dx,3.54,-1.9+dz],.012);}
 }
 // Material thickness separates clear rims, faceted limbs, and the denser floral heart.
 buckets=fountainBuckets;
 const iceFinish=createIceFinish();photoTextures.push(iceFinish);
 const ice=new THREE.MeshPhysicalMaterial({
  color:'#ece6f0',roughness:.15,metalness:0,transmission:mobile?.72:.80,
  roughnessMap:iceFinish,bumpMap:iceFinish,bumpScale:.009,
  thickness:.21,ior:1.40,attenuationColor:'#cebcd8',attenuationDistance:.78,
  clearcoat:.78,clearcoatRoughness:.085,envMapIntensity:1.38,flatShading:true,side:THREE.DoubleSide
 });
 const frost=new THREE.MeshPhysicalMaterial({
  color:'#dbc7d8',roughness:.21,transmission:.52,thickness:.25,ior:1.37,
  roughnessMap:iceFinish,bumpMap:iceFinish,bumpScale:.011,
  attenuationColor:'#c2a5c6',attenuationDistance:.86,clearcoat:.65,
  envMapIntensity:1.12,side:THREE.DoubleSide
 });
 const pane=new THREE.MeshPhysicalMaterial({
  color:'#f5f0fa',roughness:.065,roughnessMap:iceFinish,transmission:.85,thickness:.072,ior:1.36,
  clearcoat:.82,envMapIntensity:1.35,side:THREE.DoubleSide
 });
 applyIceReflections({ice,frost,pane,sunDirection:sun.position});
 const sculpture=buildIceSculpture({staticPart,ice,frost,pane});
 // Merge static surfaces by material; hundreds of details become a few draw calls.
 for(const [group,parts] of [[fountain,fountainBuckets],[scene,villageBuckets]]){
  for(const [material,list] of parts){const g=mergeGeometries(list,false);if(g){geometries.add(g);const m=new THREE.Mesh(g,material);m.castShadow=!material.transmission||material===frost;m.receiveShadow=true;group.add(m);}for(const item of list)item.dispose();}
 }

 class GravityStream extends THREE.Curve{constructor(angle,index,overflow=false){super();this.angle=angle;this.overflow=overflow;this.height=.85+(index%3)*.07;this.duration=overflow?Math.sqrt(2*1.70/9.81):Math.sqrt(8*this.height/9.81);}getPoint(t,target=new THREE.Vector3()){const r=this.overflow?1.96+.30*t:.19+1.53*t,y=this.overflow?2.22-1.70*t*t:2.64-.44*t+4*this.height*t*(1-t);return target.set(Math.sin(this.angle)*r,y,Math.cos(this.angle)*r);}getTangent(t,target=new THREE.Vector3()){const dr=this.overflow?.30:1.53,dy=this.overflow?-3.40*t:-.44+4*this.height*(1-2*t);return target.set(Math.sin(this.angle)*dr,dy,Math.cos(this.angle)*dr).normalize();}}
 const curves=[];for(let n=0;n<8;n++)curves.push(new GravityStream(n/8*Math.PI*2,n));
 for(let n=0;n<16;n++)curves.push(new GravityStream(n/16*Math.PI*2+.10+Math.sin(n*3.1)*.025,n,true));
 const waterClock = createFountainWater(fountain, curves, {geometries,materials},sun.position);
 const dropGeo=new THREE.SphereGeometry(1,4,3),dropMat=new THREE.MeshStandardMaterial({color:'#d3e1e8',roughness:.19,metalness:.12,transparent:true,opacity:.73,depthWrite:false});geometries.add(dropGeo);materials.add(dropMat);
 const drops=new THREE.InstancedMesh(dropGeo,dropMat,288);drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);drops.renderOrder=3;fountain.add(drops);
 let width=mobile?560:700,height=0,renderWidth=0,lastAspect=0,failed=false,low=false,lastTime=null,frameTotal=0,frameCount=0,averageFrameMs=33.3,waterTime=0;
 const movingPoint=new THREE.Vector3(),movingTangent=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
 function setLow(){
  if(low)return;
  low=true;width=mobile?400:520;lastAspect=0;renderer.transmissionResolutionScale=.25;
  for(const [material,opacity] of [[ice,.68],[frost,.82],[pane,.27]]){
   material.transmission=0;material.transparent=true;material.opacity=opacity;
   material.depthWrite=false;material.forceSinglePass=true;material.needsUpdate=true;
  }
 }
 renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();failed=true;onFallback();});
 let lastLift=0;
 function update(time,aspect=.8,capture=false,fullScene=false,modelScale=1,lift=0){
  if(failed)return false;
  if(lastTime!==null){const dt=time-lastTime;if(dt>0&&dt<.25){averageFrameMs=averageFrameMs*.95+dt*1000*.05;frameTotal+=dt;frameCount++;if(frameCount>=45){if(frameTotal/frameCount>.055)setLow();frameTotal=0;frameCount=0;}}}lastTime=time;waterTime=time;
  const targetWidth=capture?900:fullScene?Math.round(Math.min(width,aspect*(mobile?840:1080))):width;
  // The full-screen view can show extra scenery around the Mini exposure
  // to fit the basin and controls without moving or rotating the camera.
  const compact=fullScene && shortScene.matches;
  const fit=fullScene ? Math.min(compact ? .78 : 1,aspect/(46/62)) : 1;
  const rise=lift*frameHeight/fit;
  if(fountain.scale.x!==modelScale || lastLift!==rise){
   // Anchor the scale at the basin footing. Translate in the camera's up direction
   // so a height adjustment moves the same fraction of each print layout.
   fountain.scale.setScalar(modelScale);
   fountain.position.copy(frameUp).multiplyScalar(rise);
   lastLift=rise;
   renderer.shadowMap.needsUpdate=true;
  }
  const shiftY=compact ? .08 : 0;
  if(aspect!==lastAspect || renderWidth!==targetWidth || camera.zoom!==fit ||
     Boolean(camera.view?.enabled)!==(shiftY!==0)){
   height=Math.round(targetWidth/aspect);
   renderer.setSize(targetWidth,height,false);
   renderWidth=targetWidth;
   lastAspect=aspect;
   camera.zoom=fit;
   if(shiftY)camera.setViewOffset(targetWidth,height,0,height*shiftY,targetWidth,height);
   else camera.clearViewOffset();
   camera.aspect=aspect;
   camera.updateProjectionMatrix();
  }
  if(villageTexture){
    const imageAspect=photos.village.width/photos.village.height;
    const rx=Math.min(1,aspect/imageAspect),ry=Math.min(1,imageAspect/aspect);
    villageTexture.repeat.set(rx,ry);
    // Keep the curved gable and the clock tower in the narrow phone frame.
    villageTexture.offset.set((1-rx)*.55,(1-ry)/2);
    villageTexture.updateMatrix();
  }
  const motionTime=reducedMotion.matches?0:time;waterTime=motionTime;
  waterClock.value=motionTime;
  const per=low?5:10,splashPer=low?1:2;drops.count=curves.length*(per+splashPer);
  for(let n=0;n<curves.length;n++)for(let k=0;k<per;k++){const t=(motionTime/curves[n].duration+k/per+n*.137)%1,p=curves[n].getPoint(t,movingPoint);o.position.copy(p);curves[n].getTangent(t,movingTangent);o.quaternion.setFromUnitVectors(up,movingTangent);const s=(n<8?.013:.010)*(1+((k*7+n)%5)*.1);o.scale.set(s,s*(1.25+t*1.5),s);o.updateMatrix();drops.setMatrixAt(n*per+k,o.matrix);}

  // Offset the impact spray in successive cycles. Each droplet follows a short arc
  // out of the impact point, then disappears as it re-enters the surface.
  for (let n=0;n<curves.length;n++) {
    const hit=curves[n].getPoint(1,movingPoint);
    for (let k=0;k<splashPer;k++) {
      const age=motionTime*(2.4+.17*Math.sin(n))+n*.271+k*.51;
      const phase=age%1, heading=n*2.399+k*2.2+Math.floor(age)*1.62;
      const radius=phase*(.095+.05*Math.sin(heading));
      const lift=(.19+.06*Math.cos(heading))*phase*(1-phase);
      o.position.set(hit.x+Math.sin(heading)*radius,hit.y+.003+lift,hit.z+Math.cos(heading)*radius);
      o.quaternion.identity();
      const size=.010*(1-phase*.72);
      o.scale.set(size,size*1.35,size);
      o.updateMatrix();
      drops.setMatrixAt(curves.length*per+n*splashPer+k,o.matrix);
    }
  }
  drops.instanceMatrix.needsUpdate=true;
  try{renderer.render(scene,camera);return true;}catch{failed=true;onFallback();return false;}
 }
 function stats(){return {quality:low?'adaptive-low':mobile?'balanced':'fine',width:renderWidth,height,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,...sculpture,modelRevision:15,waterDrops:drops.count,averageFrameMs,waterTime,backdrop:villageTexture?'photographic':'modelled'};}
 function dispose(){failed=true;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.dispose();photoTextures.forEach(t=>t.dispose());environment.dispose();renderer.dispose();}
 update(0,46/62);
 return {canvas:renderer.domElement,update,stats,dispose};
}
