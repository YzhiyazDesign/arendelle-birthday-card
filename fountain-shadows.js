import * as THREE from './assets/three/three.module.js';

function shadowOnPhotograph() {
  // Multiplicative color keeps the real paving and its mortar visible in shade.
  // The source color is premultiplied by the opacity of the cast shadow.
  const material=new THREE.ShadowMaterial({
    color:'#4e647a', opacity:.60, depthWrite:false, fog:false, toneMapped:false,
    premultipliedAlpha:true, blending:THREE.CustomBlending,
    blendSrc:THREE.DstColorFactor, blendDst:THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor
  });
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vGroundPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vGroundPosition=position.xy;'
    );
    // Fold the masonry seam into the shadow pass. The first ground-contact
    // radius is 2.48 and the outside edge of the lowest moulding is 2.585.
    shader.fragmentShader='varying vec2 vGroundPosition;\n'+shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `float seam=1.0-smoothstep(2.48,2.62,length(vGroundPosition));
       gl_FragColor.a=max(gl_FragColor.a,.36*seam);
       #include <tonemapping_fragment>`
    );
  };
  return material;
}

export function addFountainGround(scene,{photographic,geometries,materials}) {
  const material=photographic ? shadowOnPhotograph()
    : new THREE.MeshStandardMaterial({color:'#c8c4b8',roughness:.75});
  const geometry=new THREE.PlaneGeometry(28,28);
  const ground=new THREE.Mesh(geometry,material);
  ground.rotation.x=-Math.PI/2;
  ground.position.y=.055;
  ground.receiveShadow=true;
  ground.renderOrder=-1;
  scene.add(ground);
  geometries.add(geometry);
  materials.add(material);
}

// The trees at the plaza edge interrupt the sun across the left rim. Project
// their outline through the same static shadow map as the bowl and pedestal.
export function addCanopyShade(scene,sun,{geometries,materials}) {
  const vertices=[];
  const height=5.9,referenceHeight=2;
  const dx=(height-referenceHeight)*sun.position.x/sun.position.y;
  const dz=(height-referenceHeight)*sun.position.z/sun.position.y;
  function cluster(x,z,rx,rz,phase) {
    const ring=[];
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      const edge=1+.12*Math.sin(3*a+phase)+.09*Math.cos(7*a-phase)+.055*Math.sin(9*a+phase);
      ring.push([x+dx+rx*Math.cos(a)*edge,height,z+dz+rz*Math.sin(a)*edge]);
    }
    for(let i=0;i<ring.length;i++) vertices.push(x+dx,height,z+dz,...ring[i],...ring[(i+1)%ring.length]);
  }
  // Positions describe where the canopy would fall on a plane at bowl height.
  for(const [x,z,rx,rz,phase] of [
    [-2.20,.30,1.17,.83,1.5],[-1.78,1.14,1.02,.72,3.3],
    [-1.62,1.77,.84,.73,1.4],[-1.97,2.42,.64,.60,2.2],
    [-2.47,2.95,.55,.77,.5],[-1.01,1.43,.29,.19,3.2],
    [-.77,1.84,.16,.12,4.4],[-.96,2.00,.13,.18,.7]
  ]) cluster(x,z,rx,rz,phase);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const canopy=new THREE.Mesh(geometry,material);
  canopy.layers.set(1);sun.shadow.camera.layers.enable(1);
  canopy.castShadow=true;scene.add(canopy);
  geometries.add(geometry);materials.add(material);
}
