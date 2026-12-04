import * as THREE from './assets/three/three.module.js';
import { mergeGeometries } from './assets/three/BufferGeometryUtils.js';

// All distances are in scene units. The horizontal discs use world XZ coordinates
// so ripples, the physical stream trajectories and the pool rims stay aligned.
const POOL_VERTEX = `
varying vec2 vPoolXZ;
`;
const WAVE_FIELD = `
uniform float uClock;
varying vec2 vPoolXZ;
vec2 waveSlope(vec2 p) {
  float t = uClock;
  float broad = dot(p, vec2(5.7, 8.1)) + 0.72*sin(p.y*4.8-t*1.1);
  float crossWave = dot(p, vec2(-12.9, 5.4)) + 0.8*sin(p.x*3.1+t*.74);
  float detail = dot(p, vec2(19.3, -11.8)) + 1.6*sin(broad-t*.9);
  return vec2(.062,.083)*cos(broad-t*2.25)
       + vec2(-.070,.035)*cos(crossWave+t*2.58)
       + vec2(.047,-.036)*cos(detail-t*3.2);
}
`;

function addPoolCoordinates(shader) {
  shader.vertexShader = POOL_VERTEX + shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\n vPoolXZ = position.xz;'
  );
}

function horizontalDisc(radius, height, material, scene, resources) {
  const geometry = new THREE.CircleGeometry(radius, 72);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = height;
  mesh.receiveShadow = true;
  scene.add(mesh);
  resources.geometries.add(geometry);
  resources.materials.add(material);
  return mesh;
}

function addLimestoneFloor(scene, clock, resources) {
  const material = new THREE.MeshStandardMaterial({ color: '#668989', roughness: .83 });
  material.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock;
    addPoolCoordinates(shader);
    shader.fragmentShader = WAVE_FIELD + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 ground = vPoolXZ;
      vec2 bent = ground + .17*waveSlope(ground);
      float sediment = sin(dot(ground,vec2(4.3,6.7)) + 1.7*sin(ground.y*8.2))
                      *sin(dot(ground,vec2(9.0,-3.9)));
      vec2 ripple = bent*11.0;
      float caustic = abs(sin(ripple.x + 1.1*sin(ripple.y*.9 + uClock*.55) - uClock*.71)
                        + .64*sin(ripple.y*1.3 + .8*cos(ripple.x + uClock*.45)));
      float width = max(.1,fwidth(caustic)*1.4);
      float sunlight = 1.0-smoothstep(0.0,width,caustic);
      float shallows = smoothstep(.4,2.28,length(ground));
      diffuseColor.rgb *= (.55 + .42*shallows + sediment*.10);
      diffuseColor.rgb += vec3(.075,.088,.070)*sunlight*(.4+.6*shallows);
    `);
  };
  horizontalDisc(2.31, .27, material, scene, resources);
}

const WATER_FRAGMENT = `
uniform vec2 uImpact[16];
uniform float uImpactCount;
uniform float uFirstAngle;
// Jets reach evenly spaced sectors; sampling only the two bracketing sites
// keeps the cost constant even with sixteen independent spillways.
void sampleImpact(vec2 p, int index, inout vec2 slope, inout float bubbles) {
  vec2 delta = p - uImpact[index];
  float r = length(delta);
  float seed = float(index)*2.39996;
  float t = uClock*(.95+.11*sin(seed));
  float reach = 1.-smoothstep(.07,.46,r);
  float wave = r*54.-t*10.+seed + .6*sin(delta.x*12.+t*.9);
  float aa = 1.-smoothstep(.8,3.0,fwidth(r)*54.);
  slope += delta/max(.022,r)*.17*cos(wave)*reach*aa;
  float aerated = 1.-smoothstep(.015,.105,r);
  float flecks = .5+.5*sin(delta.x*83.+t*5.1)*sin(delta.y*97.-t*6.3);
  bubbles += aerated*(.20+.80*flecks);
}
`;

function addSurface(scene, curves, radius, clock, resources) {
  const first = curves[0].getPoint(1);
  const impacts = curves.map(curve => {
    const point = curve.getPoint(1);
    return new THREE.Vector2(point.x, point.z);
  });
  while (impacts.length < 16) impacts.push(impacts[0]);
  const material = new THREE.MeshStandardMaterial({
    color: '#376f78', roughness: .105, metalness: .19,
    envMapIntensity: 1.5, transparent: true, depthWrite: false
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uClock: clock, uImpact: { value: impacts },
      uImpactCount: { value: curves.length },
      uFirstAngle: { value: Math.atan2(first.x,first.z) }
    });
    addPoolCoordinates(shader);
    shader.fragmentShader = WAVE_FIELD + WATER_FRAGMENT + shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        vec2 slope = waveSlope(vPoolXZ);
        float bubbles = 0.;
        float angle = atan(vPoolXZ.x,vPoolXZ.y)-uFirstAngle;
        float sector = mod(angle/6.2831853*uImpactCount,uImpactCount);
        float leftIndex = floor(sector);
        sampleImpact(vPoolXZ,int(leftIndex),slope,bubbles);
        sampleImpact(vPoolXZ,int(mod(leftIndex+1.,uImpactCount)),slope,bubbles);
        normal = normalize(mat3(viewMatrix)*vec3(-slope.x,1.,-slope.y));
      `)
      .replace('#include <opaque_fragment>', `
        float facing = clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float fresnel = pow(1.-facing,5.);
        diffuseColor.a = .20+.62*fresnel;
        outgoingLight += vec3(.45,.57,.58)*bubbles;
        diffuseColor.a = mix(diffuseColor.a,.80,min(.8,bubbles));
        #include <opaque_fragment>
      `);
  };
  horizontalDisc(radius, first.y, material, scene, resources).renderOrder = 1;
}

function addStreams(scene, curves, clock, resources, sunDirection) {
  const parts = curves.map((curve, index) => {
    const geometry = new THREE.TubeGeometry(curve, 28, curve.overflow ? .008 : .012, 4, false);
    geometry.setAttribute('streamOffset', new THREE.Float32BufferAttribute(
      new Float32Array(geometry.attributes.position.count).fill(index*2.39996), 1
    ));
    return geometry;
  });
  const geometry = mergeGeometries(parts, false);
  parts.forEach(part => part.dispose());
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uClock: clock, uSunWorld:{value:sunDirection.clone().normalize()} },
    vertexShader: `
      uniform float uClock;
      uniform vec3 uSunWorld;
      attribute float streamOffset;
      varying vec2 vStream;
      varying float vOffset;
      varying float vEdge;
      varying float vSun;
      void main() {
        vStream = uv; vOffset = streamOffset;
        vec3 p = position + normal*.0028*sin(uv.x*59.+vOffset-uClock*12.);
        vec4 eye = modelViewMatrix*vec4(p,1.);
        vec3 n=normalize(normalMatrix*normal);
        vec3 view=normalize(-eye.xyz);
        vec3 light=normalize(mat3(viewMatrix)*uSunWorld);
        vEdge = 1.-abs(dot(n,view));
        vSun = smoothstep(.34,.96,dot(n,normalize(light+view)));
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform float uClock;
      varying vec2 vStream;
      varying float vOffset;
      varying float vEdge;
      varying float vSun;
      void main() {
        float t = vStream.x;
        float phase = t*108. - uClock*20. + vOffset;
        float filament = sin(phase + .9*sin(phase*.38 + vOffset));
        float tail = smoothstep(.42,.94,t);
        float broken = mix(1.,smoothstep(-.50,.61,filament),tail);
        float glint = pow(.5+.5*sin(phase*.63+vStream.y*6.28),6.);
        float reflection = glint*(.19+.81*vSun);
        float alpha = (.12+.28*vEdge+.40*reflection)*broken;
        vec3 film=mix(vec3(.13,.26,.32),vec3(.66,.80,.90),vEdge*.68);
        gl_FragColor = vec4(mix(film,vec3(1.65,1.40,1.17),reflection),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const streams = new THREE.Mesh(geometry, material);
  streams.renderOrder = 2;
  scene.add(streams);
  resources.geometries.add(geometry);
  resources.materials.add(material);
}

export function createFountainWater(scene, curves, resources, sunDirection) {
  const clock = {value: 0};
  addLimestoneFloor(scene, clock, resources);
  // The real bronze bowl itself supplies the upper pool floor.
  addSurface(scene, curves.filter(curve => !curve.overflow), 1.89, clock, resources);
  addSurface(scene, curves.filter(curve => curve.overflow), 2.32, clock, resources);
  addStreams(scene, curves, clock, resources, sunDirection);
  return clock;
}

