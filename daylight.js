import * as THREE from './assets/three/three.module.js';

// Build the reflection map once. The visible photograph stays in sRGB, while
// the solar disc in this linear map can be much brighter than white paper.
export function createDaylightEnvironment(renderer, photograph, sunPosition) {
  const width=256,height=128;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');
  const sky=context.createLinearGradient(0,0,0,height);
  sky.addColorStop(0,'#6caff0');
  sky.addColorStop(.46,'#b9d8f2');
  sky.addColorStop(.52,'#627973');
  sky.addColorStop(1,'#aa9c84');
  context.fillStyle=sky;context.fillRect(0,0,width,height);
  if(photograph) context.drawImage(photograph,0,0,width,height);
  const pixels=context.getImageData(0,0,width,height).data;
  const linear=Array.from({length:256},(_,i)=>{
    const value=i/255;
    return value<=.04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  });
  const sun=sunPosition.clone().normalize();
  const data=new Float32Array(width*height*4);
  for(let y=0;y<height;y++) {
    const latitude=((y+.5)/height-.5)*Math.PI;
    const ny=Math.sin(latitude),radius=Math.cos(latitude);
    for(let x=0;x<width;x++){
      const longitude=((x+.5)/width-.5)*2*Math.PI;
      const cosine=sun.x*radius*Math.cos(longitude)+sun.y*ny+sun.z*radius*Math.sin(longitude);
      const distance=Math.max(0,1-cosine);
      // A compact solar core and a weaker surrounding halo survive the roughness filter.
      const radiance=23*Math.exp(-distance/.00043)+.72*Math.exp(-distance/.008);
      const i=(y*width+x)*4,j=((height-1-y)*width+x)*4;
      data[i]=linear[pixels[j]]*.75+radiance;
      data[i+1]=linear[pixels[j+1]]*.78+radiance*.88;
      data[i+2]=linear[pixels[j+2]]*.83+radiance*.75;
      data[i+3]=1;
    }
  }
  const source=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
  source.mapping=THREE.EquirectangularReflectionMapping;
  source.colorSpace=THREE.LinearSRGBColorSpace;
  source.needsUpdate=true;
  const generator=new THREE.PMREMGenerator(renderer);
  const result=generator.fromEquirectangular(source);
  source.dispose();generator.dispose();
  return result;
}
