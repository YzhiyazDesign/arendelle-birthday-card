import * as THREE from './assets/three/three.module.js';

// Radius and height of the outer wall, from the pedestal shoulder to the lip.
// The relief and reinforcing ribs use the same profile as the bowl they sit on.
const wall = [
  [.63,1.39], [.91,1.425], [1.20,1.455], [1.46,1.50], [1.64,1.56],
  [1.76,1.65], [1.85,1.77], [1.905,1.91], [1.945,2.065], [1.966,2.195], [1.982,2.245]
];
const inner = [[1.92,2.25],[1.89,2.20],[1.82,2.02],[1.73,1.89],[1.56,1.78],[1.32,1.69],[.9,1.59],[.25,1.56]];

function radiusAt(height) {
  for (let i=1;i<wall.length;i++) {
    const [r1,y1]=wall[i];
    if (height<=y1) {
      const [r0,y0]=wall[i-1];
      return THREE.MathUtils.lerp(r0,r1,THREE.MathUtils.clamp((height-y0)/(y1-y0),0,1));
    }
  }
  return wall[wall.length-1][0];
}

// One small atlas, baked at construction time. The original photographed-style
// bronze grain shows through a lighter verdigris finish and dark wet rim tracks.
function finishMap(source) {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128;
  const ctx=canvas.getContext('2d');
  if(source) ctx.drawImage(source,0,0,canvas.width,canvas.height);
  else {ctx.fillStyle='#48594c';ctx.fillRect(0,0,canvas.width,canvas.height);}
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const colors=pixels.data;
  let seed=1437;
  const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  // Wrap each noise field around the ring, with similar physical scales along
  // and across the shell. Combine islands of exposed brass and darker oxide.
  function field(cols,rows) {
    const values=Float32Array.from({length:cols*(rows+1)},random);
    return (x,y)=>{
      const u=x*cols/canvas.width,v=y*rows/canvas.height;
      const ix=Math.floor(u),iy=Math.floor(v),dx=u-ix,dy=v-iy;
      const sx=dx*dx*(3-2*dx),sy=dy*dy*(3-2*dy);
      const a=iy*cols+ix,b=iy*cols+(ix+1)%cols;
      return THREE.MathUtils.lerp(THREE.MathUtils.lerp(values[a],values[b],sx),
        THREE.MathUtils.lerp(values[a+cols],values[b+cols],sx),sy);
    };
  }
  const islands=field(57,4),pits=field(212,16);
  for(let i=0;i<colors.length;i+=4) {
    const x=i/4%canvas.width,y=Math.floor(i/4/canvas.width);
    const grain=Math.min(1,(colors[i]*.22+colors[i+1]*.65+colors[i+2]*.13)/125);
    const speck=pits(x,y),oxide=islands(x,y)*.58+speck*.29+random()*.13;
    const brass=THREE.MathUtils.smoothstep(oxide,.34,.76);
    const shade=(grain-.45)*48+(speck-.5)*28+(random()-.5)*18;
    colors[i]=129+brass*53+shade*.65;
    colors[i+1]=151+brass*42+shade*.65;
    colors[i+2]=139+brass*34+shade*.65;
  }
  ctx.putImageData(pixels,0,0);
  for(let i=0;i<240;i++) {
    const x=random()*canvas.width;
    const length=2+Math.pow(random(),3)*32;
    const fade=ctx.createLinearGradient(0,0,0,length);
    fade.addColorStop(0,'rgba(36,42,32,.78)');
    fade.addColorStop(1,'rgba(60,77,54,0)');
    ctx.strokeStyle=fade;ctx.lineWidth=.55+random()*2.2;
    ctx.beginPath();ctx.moveTo(x,0);ctx.quadraticCurveTo(x+1,length*.4,x+(random()-.5)*5,length);ctx.stroke();
  }
  for(let i=0;i<1300;i++) {
    const x=random()*canvas.width,y=canvas.height*Math.pow(random(),2.3);
    ctx.fillStyle=random()<.25?'rgba(229,231,193,.39)':'rgba(36,49,40,.44)';
    ctx.fillRect(x,y,.35+random()*1.3,.45+random()*1.7);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=THREE.RepeatWrapping;
  return texture;
}

function wallPoint(panelAngle,x,y,lift=0) {
  const radius=radiusAt(y);
  const angle=panelAngle+x/radius;
  return new THREE.Vector3(Math.sin(angle)*(radius+lift),y,Math.cos(angle)*(radius+lift));
}

export function addBowlCasting({staticPart, bronzeSource, texturesToDispose, edgeMaterial}) {
  const finish=finishMap(bronzeSource);
  texturesToDispose.push(finish);
  const shell=new THREE.MeshStandardMaterial({map:finish,roughness:.36,metalness:.54});
  const relief=new THREE.MeshStandardMaterial({color:'#92a58f',roughness:.42,metalness:.53,side:THREE.DoubleSide});
  const profile=[...wall,...inner].map(([r,y])=>new THREE.Vector2(r,y));
  const body=new THREE.LatheGeometry(profile,96);
  const uv=body.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setY(i,THREE.MathUtils.clamp((body.attributes.position.getY(i)-1.45)/.795,0,1));
  staticPart(body,shell);

  function moulding(angle,path,width,rise) {
    const positions=[],faces=[];
    for(let row=0;row<path.length;row++) {
      const [x,y,weight=1]=path[row];
      const point=wallPoint(angle,x,y,.006);
      const tangent=wallPoint(angle,...path[Math.min(row+1,path.length-1)].slice(0,2))
        .sub(wallPoint(angle,...path[Math.max(0,row-1)].slice(0,2))).normalize();
      const facing=new THREE.Vector3(point.x,0,point.z).normalize();
      const across=new THREE.Vector3().crossVectors(tangent,facing).normalize();
      for(const side of [-1,0,1]) {
        const vertex=point.clone().addScaledVector(across,side*width*weight);
        vertex.addScaledVector(facing,side===0?rise*weight:0);
        positions.push(...vertex.toArray());
      }
      if(row) for(let c=0;c<2;c++) {
        const i=(row-1)*3+c;faces.push(i,i+1,i+3,i+1,i+4,i+3);
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setIndex(faces);g.computeVertexNormals();staticPart(g,relief);
  }
  function stroke(angle,points,radius) {
    const spline=new THREE.CatmullRomCurve3(points.map(([x,y])=>wallPoint(angle,x,y,.015)));
    staticPart(new THREE.TubeGeometry(spline,Math.max(6,points.length*2),radius,4,false),relief);
  }
  function leaf(angle,x,y,side,width,height) {
    const shape=[];
    for(let i=0;i<=9;i++){
      const t=i/9;
      shape.push([x+side*width*(t+.12*Math.sin(Math.PI*t)),y+height*(t*t*.73+t*.27),.025+Math.pow(Math.sin(Math.PI*t),.87)]);
    }
    moulding(angle,shape,.032,.018);
  }
  for(let i=0;i<8;i++) {
    const ribAngle=i*Math.PI/4;
    moulding(ribAngle,[[0,1.51,.32],[0,1.55,.72],[0,1.61,1],[0,1.72,.95],[0,1.88,.72],[0,2.06,.68],[0,2.20,.93]],.051,.042);
    const panel=ribAngle+Math.PI/8;
    stroke(panel,[[0,1.55],[-.01,1.63],[.018,1.78],[-.015,1.93],[.005,2.08]],.008);
    for(const side of [-1,1]){
      // Long scrolls sweep along the foot of each panel before turning upwards.
      stroke(panel,[[0,1.56],[side*.10,1.58],[side*.23,1.59],[side*.34,1.65],[side*.36,1.71],[side*.32,1.73]],.009);
      leaf(panel,0,1.59,side,.27,.13);
      leaf(panel,.008,1.70,side,.225,.17);
      leaf(panel,-.006,1.84,side,.17,.17);
    }
    leaf(panel,0,1.96,1,.044,.16);
  }
  const rim=[[1.95,2.18],[1.991,2.19],[2.012,2.215],[2.016,2.24],[2.003,2.264],[1.956,2.278],[1.906,2.258],[1.91,2.224]];
  staticPart(new THREE.LatheGeometry(rim.map(p=>new THREE.Vector2(...p)),96),edgeMaterial);
}
