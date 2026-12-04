import * as THREE from './assets/three/three.module.js';

// Fine striations inside the cast ice. Generate once and share across the
// crystal faces so a moving highlight follows their individual orientations.
export function createIceFinish() {
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=256;
  const context=canvas.getContext('2d');
  const pixels=context.createImageData(canvas.width,canvas.height);
  let seed=32417;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  // The blue channel describes thin reflective planes inside the cast. The
  // height and roughness channels stay smooth, as on the polished outer face.
  const cellsX=13,cellsY=7;
  const sites=Array.from({length:cellsX*cellsY},()=>[random(),random(),random()]);
  function inclusion(u,v) {
    const x=u*cellsX+.54*Math.sin(v*2*Math.PI),y=v*cellsY+u*2;
    const col=Math.floor(x),row=Math.floor(y);
    let first=Infinity,second=Infinity,tone=0;
    for(let j=row-1;j<=row+1;j++)for(let i=col-1;i<=col+1;i++){
      // The shear advances two rows across the horizontal repeat.
      const t=Math.floor(i/cellsX);
      const n=((j-2*t)%cellsY+cellsY)%cellsY*cellsX+((i%cellsX+cellsX)%cellsX);
      const [sx,sy,value]=sites[n];
      const distance=(i+sx-x)**2+(j+sy-y)**2;
      if(distance<first){second=first;first=distance;tone=value;}
      else if(distance<second)second=distance;
    }
    const seam=Math.exp(-24*(second-first));
    return Math.min(1,.10+.54*tone+.37*seam+.10*random());
  }
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
    const u=2*Math.PI*x/canvas.width,v=2*Math.PI*y/canvas.height;
    const flow=u*8+v*2+.8*Math.sin(v+u)+.23*Math.sin(3*v-u);
    const grain=4*(random()-.5);
    const value=201+13*Math.sin(u*2-v)+8*Math.sin(flow)+grain;
    const i=(y*canvas.width+x)*4;
    pixels.data[i]=pixels.data[i+1]=value;
    pixels.data[i+2]=inclusion(x/canvas.width,y/canvas.height)*255;
    pixels.data[i+3]=255;
  }
  context.putImageData(pixels,0,0);
  context.lineCap='round';
  for(let j=0;j<40;j++){
    const x=8+random()*105,y=14+random()*224;
    const span=4+random()*12,direction=random()<.5?-1:1;
    const gradient=context.createLinearGradient(x,y,x+direction*span*.5,y+span);
    gradient.addColorStop(0,'rgba(248,248,248,0)');
    gradient.addColorStop(.46,'rgba(248,248,248,.5)');
    gradient.addColorStop(1,'rgba(248,248,248,0)');
    context.strokeStyle=gradient;context.lineWidth=.45+random()*.45;
    context.beginPath();context.moveTo(x,y);
    context.quadraticCurveTo(x+direction*span*.2,y+span*.45,x+direction*span*.5,y+span);
    context.stroke();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  return texture;
}

// The physical material provides the background seen through each cut. Model the
// broad silver return and the concentrated warm sun reflection separately so a
// turn of the camera transfers the highlight to a neighbouring facet.
const facetLighting = `
  vec3 facetSun = normalize(mat3(viewMatrix) * iceSunWorld);
  vec3 facetView = normalize(vViewPosition);
  float sunFacing = dot(normal, facetSun);
  float alignment = max(dot(normal, normalize(facetView + facetSun)), 0.0);
  // The small terminal star and upper spear project above the shaded stonework.
  // The world height comes from the camera-to-surface vector in view space.
  float facetHeight = cameraPosition.y - dot(viewMatrix[1].xyz, vViewPosition);
  // The two central buds straddle y=4.04. Anchor the transition to the
  // sculpture so orbit, zoom and changes of composition preserve its height.
  float upperIce = smoothstep(3.61,4.50,facetHeight);
  float bodyWeight = .38 + .62*iceResponse.x;
  float openSky = smoothstep(4.10, 5.72, facetHeight);
  float lightSide = smoothstep(-0.30, 0.73, sunFacing);
  float silver = smoothstep(0.86 - 0.045 * openSky, 0.975, alignment);
  float flash = smoothstep(0.955 - 0.015 * openSky, 0.993 - 0.007 * openSky, alignment);
  float grain = 1.0;
  float cloud = 0.45;
  float innerCut = 0.0;
  #ifdef USE_ROUGHNESSMAP
    innerCut = smoothstep(.31,.82,texelRoughness.b);
    cloud = smoothstep(.69,.86,texelRoughness.r);
  #endif
  #ifdef USE_BUMPMAP
    // Gently split the reflection along the fine marks inside this piece. Fade
    // the modulation when it would be finer than a pixel in the selfie preview.
    float trace = dot(vBumpMapUv, vec2(68.0, 17.0)) + 0.72 * sin(vBumpMapUv.y * 22.0);
    grain = .79 + .23*cloud + .13*cos(trace)*(1.0-smoothstep(.5,2.2,fwidth(trace)));
  #endif
  vec3 shade = mix(vec3(1.0), vec3(0.67, 0.61, 0.73), iceResponse.x * (1.0 - lightSide));
  outgoingLight *= shade;
  // Sun transmitted within the rough interior gives the small upper flake its
  // pale rose body. The narrow, polished bevels still return a sharp image.
  float crown = smoothstep(5.43,5.70,facetHeight);
  float veil = (.025 + .095*cloud + .20*crown) * iceResponse.x;
  outgoingLight += vec3(1.04,.82,.88)*veil*(.52+.48*lightSide);
  float facetX = cameraPosition.x - dot(viewMatrix[0].xyz,vViewPosition);
  float rightBough = smoothstep(-.52,.74,facetX)*smoothstep(3.85,4.60,facetHeight);
  // Local silvery breaks are visible inside the broad sun-facing branches
  // and diamond windows, with a stronger warm return on the exposed right arm.
  float innerReflection = innerCut*(.11+.34*silver+.53*rightBough*lightSide);
  outgoingLight += vec3(1.08,.88,.87)*innerReflection;
  // Tint light travelling through the body. The thin diamond windows take
  // less colour, and polished edges below still return the direct sun.
  vec3 bodyTint = mix(vec3(.50,.485,.54),vec3(1.075,1.025,1.04),upperIce);
  outgoingLight *= mix(vec3(1.0),bodyTint,bodyWeight);
  outgoingLight += vec3(.043,.032,.035)*upperIce*iceResponse.x*(.55+.45*cloud);
  outgoingLight += iceResponse.y * grain * (1.0 + 0.30 * openSky) * (
    vec3(0.51, 0.41, 0.43) * silver * mix(.70,1.,upperIce) + vec3(1.54, 1.30, 1.19) * flash
  );
  #ifndef USE_TRANSMISSION
    diffuseColor.a += (1.-diffuseColor.a)*.21*(1.-upperIce)*iceResponse.x;
    diffuseColor.a = mix(diffuseColor.a, 1.0, iceResponse.z * flash);
  #endif
`;

export function applyIceReflections({ice, frost, pane, sunDirection}) {
  const sunWorld=sunDirection.clone().normalize();
  // Shadow absorption, intensity of polished faces, low-quality highlight opacity.
  const finishes=[
    [ice, new THREE.Vector3(.92, .96, .83)],
    [frost, new THREE.Vector3(.80, .63, .52)],
    [pane, new THREE.Vector3(.21, .63, .75)]
  ];
  for(const [material,response] of finishes){
    material.onBeforeCompile=shader=>{
      shader.uniforms.iceSunWorld={value:sunWorld};
      shader.uniforms.iceResponse={value:response};
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 iceSunWorld;\nuniform vec3 iceResponse;')
        .replace('#include <opaque_fragment>', facetLighting+'\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey=()=>'cut-ice-sunlight-v2';
  }
}
