import * as THREE from './assets/three/three.module.js';

// All coordinates are in the same units as the 4.0-wide bronze bowl.
// The sculpture is assembled once into three surfaces, one per optical finish.
export function buildIceSculpture({staticPart, ice, frost, pane}) {
  const batches = new Map([[ice, []], [frost, []], [pane, []]]);
  const counts = {crystalShards: 0, diamondTips: 0, flowerPetals: 0};
  const centerHeight = 4.04;
  const crownHeight = 5.80;
  const vec = (x, y, z) => new THREE.Vector3(x, y, z);

  function triangle(material, a, b, c) {
    batches.get(material).push(a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z);
  }
  function quad(material, a, b, c, d) {
    triangle(material,a,b,c);
    triangle(material,a,c,d);
  }

  // A branch has a narrow root, a cut shoulder, and long pitched faces ending
  // at one point. Its thickness is real even when seen from the edge of a flake.
  function blade(base, tip, width, thickness, shoulder=.34, material=ice) {
    const axis=tip.clone().sub(base).normalize();
    const across=vec(axis.y,-axis.x,0).normalize();
    const face=across.clone().cross(axis).normalize();
    const rings=[];
    for (const [t,w,d] of [[.035,.37,.52],[shoulder,1,1],[.77,.43,.55]]) {
      const p=base.clone().lerp(tip,t);
      rings.push([
        p.clone().addScaledVector(across,width*w),
        p.clone().addScaledVector(face,thickness*d),
        p.clone().addScaledVector(across,-width*w),
        p.clone().addScaledVector(face,-thickness*d)
      ]);
    }
    for (let k=0;k<4;k++) {
      const next=(k+1)%4;
      triangle(material,base,rings[0][k],rings[0][next]);
      for(let j=1;j<rings.length;j++) {
        quad(material,rings[j-1][k],rings[j][k],rings[j][next],rings[j-1][next]);
      }
      triangle(material,rings[2][k],tip,rings[2][next]);
    }
    counts.crystalShards++;
  }

  // A cut lozenge at the end of a branch. Four pitched bevels around a
  // thinner, clear center produce highlights of different widths as it turns.
  function lozenge(point, start, length, width, thickness) {
    const crossSection=(inset, rise) => {
      const t0=start+length*inset,t1=start+length*(1-inset),mid=start+length*.46;
      const w=width*(1-2*inset);
      return [point(0,t0,rise),point(w,mid,rise),point(0,t1,rise),point(-w,mid,rise)];
    };
    const back=crossSection(.028,-thickness*.74),outer=crossSection(0,-thickness*.16);
    const ridge=crossSection(.06,thickness),window=crossSection(.18,thickness*.12);
    for(let k=0;k<4;k++) {
      const j=(k+1)%4;
      quad(ice,back[k],back[j],outer[j],outer[k]);
      quad(ice,outer[k],outer[j],ridge[j],ridge[k]);
      quad(ice,ridge[k],ridge[j],window[j],window[k]);
      quad(ice,back[j],back[k],window[k],window[j]);
    }
    // Leave the center optically thin; a subtle diagonal fold splits the reflection.
    const glint=point(-width*.07,start+length*.51,thickness*.34);
    for(let k=0;k<4;k++) triangle(pane,window[k],window[(k+1)%4],glint);
    counts.diamondTips++;
  }

  // Rotate each arm in its flake's plane, then yaw the entire plane. The rear
  // fan shows between the forward branches and gives the form depth in profile.
  function armFrame(y, z, angle, yaw, scale) {
    const sin=Math.sin(angle),cos=Math.cos(angle),turn=Math.sin(yaw),front=Math.cos(yaw);
    return (lateral,along,depth=0) => {
      const x=scale*(lateral*cos+along*sin);
      return vec(x*front+depth*scale*turn,
        y+scale*(along*cos-lateral*sin), z-x*turn+depth*scale*front);
    };
  }

  // The four diagonal arms carry the largest open diamonds. The upper and
  // lower axes end in long, narrower spear cuts, framing the central stem.
  for(let n=0;n<6;n++) {
    const axial=n%3===0;
    const p=armFrame(centerHeight,.035,n*Math.PI/3+.022,-.055,1);
    blade(p(0,.025),p(0,axial?1.19:1.08,.004),axial?.097:.112,.085,.34);
    if(!axial) lozenge(p,.88,.48,.135,.053);
    for(const sign of [-1,1]) {
      blade(p(0,.28,-.014),p(sign*.34,.81,.055*sign),.068,.056,.31);
      blade(p(0,.56),p(sign*.26,.99,-.034*sign),.050,.043,.28);
    }
  }

  for(let n=0;n<6;n++) {
    const p=armFrame(centerHeight-.02,-.135,Math.PI/6+n*Math.PI/3,.44,1);
    const horizontal=n===1 || n===4;
    blade(p(0,.015),p(0,horizontal?1.10:1.02),.087,.074,.38);
    if(!horizontal) lozenge(p,.81,.37,.097,.047);
    for(const sign of [-1,1]) {
      blade(p(0,.33),p(sign*.20,.85,.11*sign),.049,.044,.29);
    }
  }

  // Each petal is a closed, folded blade curling out of a common throat.
  // Separate outlines overlap at different heights. Smooth only within a petal,
  // so its incised channels catch the light without horizontal rings.
  const petalNormals=[];
  function carvedPetal(base, width, height, depth, direction, tilt, spread, zOrigin, small) {
    const positions=[], indices=[];
    const lanes=small?[-1,-.4,0,.4,1]:[-1,-.74,-.37,0,.37,.74,1];
    const rows=small?5:6,cols=lanes.length,sideCount=rows*cols;
    for(let side=0;side<2;side++) for(let j=0;j<rows;j++) {
      const t=j/(rows-1),curve=Math.sin(Math.PI*t);
      const open=.045+Math.pow(curve,.75)*.94;
      const belly=.095+curve*.73+t*.38;
      for(const u of lanes) {
        const twist=direction*.23*t*t+.07*t;
        const a=tilt+twist+spread*u*open;
        const midrib=.095*Math.exp(-13*u*u);
        const channels=.06*Math.exp(-46*(Math.abs(u)-.41)**2);
        const radial=belly+curve*(midrib-channels-.19*u*u)
          -(side ? .032+.09*curve*(1-u*u) : 0);
        const reach=t+curve*(.065*(1-u*u)+.033*u);
        positions.push(Math.sin(a)*width*radial,
          base+direction*height*reach, zOrigin+Math.cos(a)*depth*radial);
      }
    }
    function face(a,b,c,d,reverse=false) {
      if(reverse) indices.push(a,d,c, a,c,b);
      else indices.push(a,b,c, a,c,d);
    }
    for(let j=0;j<rows-1;j++)for(let k=0;k<cols-1;k++) {
      const a=j*cols+k,b=a+1,c=b+cols,d=a+cols;
      face(a,b,c,d,direction<0);
      face(a+sideCount,b+sideCount,c+sideCount,d+sideCount,direction>0);
    }
    for(let j=0;j<rows-1;j++)for(const k of [0,cols-1]) {
      const a=j*cols+k,b=a+cols;
      face(a,b,b+sideCount,a+sideCount,(k===0)!==(direction>0));
    }
    for(const j of [0,rows-1])for(let k=0;k<cols-1;k++){
      const a=j*cols+k,b=a+1;
      face(a,b,b+sideCount,a+sideCount,(j===0)===(direction>0));
    }
    const petal=new THREE.BufferGeometry();
    petal.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    petal.setIndex(indices);petal.computeVertexNormals();
    const smooth=petal.toNonIndexed();
    batches.get(frost).push(...smooth.attributes.position.array);
    petalNormals.push(...smooth.attributes.normal.array);
    smooth.dispose();petal.dispose();
    counts.flowerPetals++;
  }
  function blossom(base,width,height,depth,direction,tilt,small=false) {
    const outer=small?5:7,inner=small?0:4;
    const zOrigin=small?.024:.063;
    for(let k=0;k<outer;k++){
      const angle=tilt+k*Math.PI*2/outer;
      const reach=height*(.91+.09*Math.cos(2*angle+.5));
      carvedPetal(base,width,reach,depth,direction,angle,.61,zOrigin,small);
    }
    for(let k=0;k<inner;k++){
      const angle=tilt+(k+.36)*Math.PI*2/inner;
      carvedPetal(base,width*.64,height*(1.0+.07*Math.sin(angle)),depth*.67,direction,angle,.80,zOrigin,true);
    }
  }
  blossom(centerHeight-.050,.233,.381,.265,1,.07);
  blossom(centerHeight+.065,.222,.350,.244,-1,-.30);

  // Faceted crystal stalk, with a smaller elongated bead in the clear gap
  // between the main flake and the one terminal star.
  function spindle(profile) {
    const rings=profile.map(([y,r])=>Array.from({length:8},(_,k)=>{
      const a=(k+.32)*Math.PI/4;
      return vec(Math.sin(a)*r,y,Math.cos(a)*r);
    }));
    for(let j=1;j<rings.length;j++)for(let k=0;k<8;k++){
      const n=(k+1)%8;
      quad(ice,rings[j-1][k],rings[j-1][n],rings[j][n],rings[j][k]);
    }
  }
  spindle([[2.62,.047],[2.84,.074],[3.04,.050],[3.20,.077],[3.50,.040]]);
  spindle([[4.92,.047],[5.06,.060],[5.24,.108],[5.36,.061],[5.43,.029],[5.62,.030],[5.75,.056]]);

  for(let n=0;n<6;n++) {
    const p=armFrame(crownHeight,0,n*Math.PI/3+.05,-.09,.32);
    blade(p(0,.01),p(0,1.25),.112*.32,.103*.32,.34);
    for(const sign of [-1,1]) blade(p(0,.33),p(sign*.24,.82,.07*sign),.070*.32,.061*.32,.27);
    const rear=armFrame(crownHeight,-.027,n*Math.PI/3+.47,.52,.26);
    blade(rear(0,.02),rear(0,1.10),.10*.26,.085*.26,.31);
  }
  blossom(crownHeight-.052,.072,.138,.09,1,.12,true);

  for(const [material,positions] of batches) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const uv=[];
    for(let i=0;i<positions.length;i+=3)
      uv.push(positions[i]*.95+positions[i+2]*.46,positions[i+1]*1.05);
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    if(material===frost) geometry.setAttribute('normal',new THREE.Float32BufferAttribute(petalNormals,3));
    else geometry.computeVertexNormals();
    staticPart(geometry,material);
  }
  return counts;
}
