/* Device-local full-body photo booth. */
const $=id=>document.getElementById(id),canvas=$('preview'),ctx=canvas.getContext('2d');
const booth=$('photoMain'), picture=canvas.parentElement;
const printWidth=canvas.width, printHeight=canvas.height;
const background=new Image(),wideBackground=new Image(),phoneBackground=new Image();
const STRIP_GAP=16;
const framing = {personScale: 1, personHeight: 0, fountainScale: 1, fountainHeight: 0};
const adjustmentPanel = $('photoAdjust');
const adjustmentSliders = Array.from(adjustmentPanel.querySelectorAll('input[type="range"]'));
let variant=new URLSearchParams(location.search).get('variant')||'A';if(!['A','B','C'].includes(variant))variant='A';
let segmenter=null,initPromise=null,backgroundPromise=null,fallbackPromise=null;
let uploadedPortrait=null,placeUpload=null,stillRequest=null,uploadPending=false;
let ejectionRevision=0;
let personReady=false,bgReady=false,processing=null,activeInferenceRevision=0,sourceRevision=0,captureRevision=0;
let fountain3D=null,threeModule=null,sceneLoadPromise=null,lastComposite=-100,sceneAttempted=false;
let frozen=false,taking=false,raf=0,firstShot=null,savedURL=null;
const status=t=>$('status').textContent=t;
function loadImage(img,url){return new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});}
function cover(c,image,x,y,w,h){
  const ratio=Math.max(w/image.width,h/image.height);
  const sw=w/ratio,sh=h/ratio;
  c.drawImage(image,(image.width-sw)/2,(image.height-sh)/2,sw,sh,x,y,w,h);
}
function cancelCapture(){captureRevision++;taking=false;$('countdown').textContent='';$('paper').classList.remove('printing');}
function syncPreviewSize() {
  let width=printWidth, height=printHeight;
  if(booth.dataset.display==='scene') {
    const rect=picture.getBoundingClientRect();
    if(!rect.width || !rect.height) return;
    const density=Math.min(window.devicePixelRatio || 1,1.5,1024/Math.max(rect.width,rect.height));
    width=Math.round(rect.width*density);
    height=Math.round(rect.height*density);
  }
  if(canvas.width!==width) canvas.width=width;
  if(canvas.height!==height) canvas.height=height;
}
function setDisplay(display) {
  booth.dataset.display=display;
  syncPreviewSize();
  setUI();
}
function setUI(){
  const sceneReady=!!fountain3D||bgReady;
  const editable=booth.dataset.display==='print' && personReady && !uploadPending;
  if(!sceneReady&&!uploadPending){$('loading').hidden=false;$('loading').textContent='正在准备喷泉背景…';}
  $('liveActions').hidden=frozen;$('savedActions').hidden=!frozen;
  $('liveTag').hidden=frozen||!editable;
  $('shutter').hidden=frozen||!editable;
  $('variantSwitcher').hidden=!editable||frozen;
  adjustmentPanel.hidden=!editable||frozen||taking;
  $('uploadLabel').textContent=uploadedPortrait?'更换全身照':'上传全身照';
  $('uploadBtn').setAttribute('aria-label',uploadedPortrait?'更换全身照，自动抠图':'上传全身照，自动抠图');
  $('uploadBtn').disabled=taking;
  $('shutter').disabled=taking||uploadPending||!personReady||!sceneReady;
  $('returnGreeting').disabled=taking;
  $('photoCaption').textContent='这一次，我们拍到了。';
  document.querySelectorAll('[data-composition]').forEach(b=>{b.disabled=taking;b.setAttribute('aria-pressed',String(b.dataset.composition===variant));});
}
function applyVariant(key){if(taking)return;variant=key;document.body.dataset.variant=key;const u=new URL(location.href);u.searchParams.set('variant',key);history.replaceState(null,'',u);frozen=false;firstShot=null;$('paper').classList.remove('captured','printing');setUI();render();}
document.querySelectorAll('[data-composition]').forEach(b=>b.onclick=()=>applyVariant(b.dataset.composition));
function readAdjustment(slider) {
  const value = slider.valueAsNumber;
  const height = slider.id.endsWith('Height');
  const label = height && value !== 0
    ? (value > 0 ? '上移 ' : '下移 ') + Math.abs(value) + '%'
    : (height ? '原位' : value + '%');
  framing[slider.id] = value / 100;
  $(slider.id + 'Value').textContent = label;
  slider.setAttribute('aria-valuetext', label);
}
for (const slider of adjustmentSliders) {
  readAdjustment(slider);
  slider.addEventListener('input', () => {
    if (adjustmentPanel.hidden) return;
    readAdjustment(slider);
    if (!raf) render();
  });
}
adjustmentPanel.addEventListener('toggle', () => {
  if (!adjustmentPanel.open || adjustmentPanel.hidden || !matchMedia('(max-width: 700px)').matches) return;
  const photo = $('paper').getBoundingClientRect();
  if (photo.top < 0 && adjustmentPanel.getBoundingClientRect().bottom - photo.top < window.innerHeight) {
    $('paper').scrollIntoView({block:'start', behavior:'instant'});
  }
});
$('resetPhotoAdjust').addEventListener('click', () => {
  if (adjustmentPanel.hidden) return;
  for (const slider of adjustmentSliders) {
    slider.value = slider.defaultValue;
    readAdjustment(slider);
  }
  if (!raf) render();
});
function drawScene(c,w,h){
  if(fountain3D)c.drawImage(fountain3D.canvas,0,0,w,h);
  else if(bgReady){
    let plate=background;
    if(w>h && wideBackground.naturalWidth)plate=wideBackground;
    else if(booth.dataset.display==='scene' && w/h<=.65 && phoneBackground.naturalWidth)plate=phoneBackground;
    if(booth.dataset.display!=='scene' &&
       window.drawAdjustedFountainFallback?.(c,plate,w,h,framing.fountainScale,framing.fountainHeight))return;
    cover(c,plate,0,0,w,h);
  }
  else c.clearRect(0,0,w,h);
}
function isStrip(){return booth.dataset.display!=='scene' && variant==='C';}
function panelHeight(){return isStrip()?(canvas.height-STRIP_GAP)/2:canvas.height;}
function portraitBox(w,h,pose){
  return placeUpload(uploadedPortrait,w,h,variant,pose,framing.personScale,framing.personHeight);
}
function drawPerson(c,w,h,pose=0){
  if(!personReady||!uploadedPortrait)return;
  const {x,y,width,height}=portraitBox(w,h,pose);
  const contact=uploadedPortrait.footContact;
  if(contact){
    c.save();
    c.translate(x+width*contact.x,y+height*contact.y);
    c.scale(Math.max(width*contact.width*.73,height*.042),height*.011);
    const shade=c.createRadialGradient(0,0,0,0,0,1);
    shade.addColorStop(0,'rgba(37,41,48,.35)');shade.addColorStop(1,'rgba(37,41,48,0)');
    c.fillStyle=shade;c.fillRect(-1,-1,2,2);c.restore();
  }
  c.drawImage(uploadedPortrait,x,y,width,height);
}
function drawSingle(c,w,h,pose=0){
  c.save();
  c.beginPath();
  c.rect(0,0,w,h);
  c.clip();
  drawScene(c,w,h);
  drawPerson(c,w,h,pose);
  c.restore();
}
function updateFountain(capture=false){
  if(!fountain3D)return;
  const aspect=canvas.width/panelHeight(), fullScene=booth.dataset.display==='scene';
  const scale=fullScene?1:framing.fountainScale, lift=fullScene?0:framing.fountainHeight;
  if(!fountain3D.update(performance.now()/1000,aspect,capture,fullScene,scale,lift))fountain3D=null;
  canvas.dataset.scene=fountain3D?'3d':'photo-fallback';
  if(fountain3D){
    const metrics=fountain3D.stats();
    canvas.dataset.quality=metrics.quality;
    canvas.dataset.triangles=metrics.triangles;
    canvas.dataset.drawCalls=metrics.calls;
    canvas.dataset.frameMs=metrics.averageFrameMs.toFixed(1);
    canvas.dataset.waterTime=metrics.waterTime.toFixed(2);
    canvas.dataset.backdrop=metrics.backdrop||'modelled';
  }
}
function render(capture=false){
  if(frozen)return;
  updateFountain(capture);
  if(booth.dataset.display==='scene'){
    drawScene(ctx,canvas.width,canvas.height);
  }else if(isStrip()){
    const h=panelHeight();
    if(firstShot)ctx.drawImage(firstShot,0,0,canvas.width,h);
    else drawSingle(ctx,canvas.width,h,0);
    ctx.fillStyle='#fffefb';ctx.fillRect(0,h,canvas.width,STRIP_GAP);
    ctx.save();ctx.translate(0,h+STRIP_GAP);drawSingle(ctx,canvas.width,h,1);ctx.restore();
  }else drawSingle(ctx,canvas.width,canvas.height);
}
if(window.ResizeObserver) new ResizeObserver(()=>{
  if(booth.hidden || booth.dataset.display!=='scene')return;
  syncPreviewSize();
  render();
}).observe(picture);
else window.addEventListener('resize',()=>{if(!booth.hidden)syncPreviewSize();});
async function initSegmentation(){
  if(initPromise)return initPromise;
  initPromise=(async()=>{
    if(typeof SelfieSegmentation==='undefined')throw Error('分割组件未加载');
    segmenter=new SelfieSegmentation({locateFile:file=>'assets/package/'+file});
    segmenter.setOptions({modelSelection:0,selfieMode:false});
    segmenter.onResults(results=>{
      if(stillRequest&&activeInferenceRevision===sourceRevision){
        stillRequest.result=stillRequest.extract(results.segmentationMask);
      }
    });
    await segmenter.initialize();
    return segmenter;
  })();
  try{return await initPromise;}catch(e){initPromise=null;segmenter=null;throw e;}
}
async function sendSegmentationFrame(image,revision,request=null){
  while(processing)await processing.catch(()=>{});
  if(revision!==sourceRevision||!segmenter)return;
  stillRequest=request;activeInferenceRevision=revision;
  const job=segmenter.send({image});processing=job;
  try{await job;}finally{if(processing===job){processing=null;stillRequest=null;}}
}
function loop(t){
  if(!photoEjection.active&&t-lastComposite>=32){lastComposite=t;render();}
  raf=requestAnimationFrame(loop);
}
function preparePhotoFallback(){
  if(!fallbackPromise){
    fallbackPromise=Promise.all([
      loadImage(background,'assets/clock-fountain23.jpg'),
      loadImage(wideBackground,'assets/clock-fountain-wide23.jpg').catch(()=>{}),
      loadImage(phoneBackground,'assets/clock-fountain-phone23.jpg').catch(()=>{}),
      window.prepareFountainFallbackLayers?.().catch(()=>{})
    ]).then(()=>{bgReady=true;}).catch(error=>{fallbackPromise=null;throw error;});
  }
  return fallbackPromise;
}
window.preloadBoothBackground=()=>{if(!backgroundPromise)backgroundPromise=import('./fountain-3d.js?v=adjust30').then(module=>{threeModule=module;return module.preloadPhotoAssets?.();}).catch(()=>preparePhotoFallback()).catch(e=>{backgroundPromise=null;throw e;});return backgroundPromise;};
function showUploadedPrint(){
  if(!ejectionRevision||ejectionRevision!==sourceRevision||uploadPending||!personReady||
      (!fountain3D&&!bgReady)||document.hidden||document.body.dataset.view!=='photo')return;
  const revision=ejectionRevision;
  ejectionRevision=0;
  let presented=false;
  void photoEjection.play(canvas,$('photoCaption').textContent,{
    onPresent(animate){
      presented=true;
      setDisplay(animate?'ejecting':'print');
      render(true);
    },
    onDone(){
      if(revision!==sourceRevision)return;
      if(presented){
        setDisplay('print');
        status('人像已就位，可以调整合影，也可以直接拍照。');
      }else ejectionRevision=revision;
    }
  });
}
async function cutOutPhoto(original,revision){
  const [cutout,placement]=await Promise.all([import('./upload-cutout.js?v=frame24'),import('./portrait-placement.js?v=adjust30')]);
  if(revision!==sourceRevision)return;
  placeUpload=placement.placeUploadedPortrait;
  const frame=cutout.createUploadInput(original);
  async function segmentStill(input,extract){
    if(revision!==sourceRevision)return null;
    await initSegmentation();if(revision!==sourceRevision)return null;
    const request={extract,result:null};
    await sendSegmentationFrame(input,revision,request);
    return request.result;
  }
  function refineUpper(input){
    return segmentStill(input,mask=>{
      // The selfie runtime reuses its mask after this synchronous callback.
      const copy=document.createElement('canvas');
      copy.width=input.width;copy.height=input.height;
      copy.getContext('2d').drawImage(mask,0,0,copy.width,copy.height);
      return copy;
    });
  }
  let mask;
  try{
    const {segmentFullBody}=await import('./full-body-model.js?v=body16');
    mask=await segmentFullBody(frame,refineUpper);
  }catch{
    if(revision!==sourceRevision)return;
    // Devices that cannot start the full-body runtime can use the local selfie
    // segmenter. Feed the whole unmirrored photo here as well.
    return segmentStill(frame,matte=>cutout.extractUploadCutout(original,matte));
  }
  if(revision===sourceRevision)return cutout.extractUploadCutout(original,mask);
}
$('uploadBtn').onclick=()=>$('upload').click();
$('upload').onchange=async e=>{
  const file=e.target.files[0];if(!file||taking)return;
  e.target.value='';
  const revision=++sourceRevision,url=URL.createObjectURL(file),image=new Image();
  ejectionRevision=0;photoEjection.stop();
  personReady=false;uploadPending=true;
  frozen=false;firstShot=null;$('paper').classList.remove('printing','captured');
  status('正在识别照片中的人物…');$('loading').textContent='正在自动抠图…';$('loading').hidden=false;
  setDisplay('scene');render();
  let decoded=false;
  try{
    await loadImage(image,url);decoded=true;
    if(revision!==sourceRevision)return;
    const result=await cutOutPhoto(image,revision);
    if(revision!==sourceRevision)return;
    if(!result){
      personReady=!!uploadedPortrait;
      status(personReady?'这张照片里没有识别到清晰的人物，已保留上一张合影。':'没有识别到清晰的人物，请换一张头脚完整、主体清楚的照片。');
      return;
    }
    uploadedPortrait=result;personReady=true;
    ejectionRevision=revision;
    status('正在准备这张喷泉合影…');
  }catch{
    if(revision!==sourceRevision)return;
    personReady=!!uploadedPortrait;
    status(decoded?'抠图暂时未完成，请重选照片再试。':'无法打开这张照片，请选一张 JPG、PNG 或 WebP 照片。');
  }finally{
    URL.revokeObjectURL(url);
    if(revision===sourceRevision){
      uploadPending=false;
      $('loading').hidden=true;
      if(personReady && !ejectionRevision)setDisplay('print');
      else setUI();
      render();
      showUploadedPrint();
    }
  }
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function countdown(revision){for(let n=3;n>0;n--){if(revision!==captureRevision)return false;$('countdown').textContent=n;await sleep(1000);}if(revision!==captureRevision)return false;$('countdown').textContent='';return true;}
function flash(){const el=$('flash');el.classList.remove('go');void el.offsetWidth;el.classList.add('go');}
$('shutter').onclick=async()=>{if(!personReady||taking||frozen||(!fountain3D&&!bgReady))return;const revision=++captureRevision;taking=true;setUI();status(variant==='C'?'正在制作双格合影。':'准备好了吗？三秒后拍照。');if(!await countdown(revision))return;if(variant==='C'){updateFountain(true);const h=panelHeight();firstShot=document.createElement('canvas');firstShot.width=canvas.width;firstShot.height=h;drawSingle(firstShot.getContext('2d'),canvas.width,h,0);flash();status('第一格好了，正在为第二格取景。');if(!await countdown(revision))return;}render(true);frozen=true;flash();$('paper').classList.add('captured','printing');status('相纸正在显影，收藏这一刻…');setUI();$('save').disabled=true;await sleep(1000);if(revision!==captureRevision)return;taking=false;$('save').disabled=false;$('paper').classList.remove('printing');status('这一次，我们拍到了。');setUI();};
$('retake').onclick=()=>{cancelCapture();frozen=false;firstShot=null;$('paper').classList.remove('captured');status(personReady?'准备好了，再点一次快门吧。':'选一张全身照，站进这个位置。');setUI();};
$('save').onclick=async()=>{
  if(!frozen||taking||$('save').disabled)return;
  const revision=captureRevision;
  $('save').disabled=true;
  try{
    const blob=await exportMiniPrintBlob(canvas);
    if(!frozen||revision!==captureRevision||document.body.dataset.view!=='photo')return;
    if(savedURL)URL.revokeObjectURL(savedURL);
    savedURL=URL.createObjectURL(blob);
    $('resultImage').src=savedURL;$('downloadLink').href=savedURL;
    $('resultDialog').showModal();
  }catch{status('图片生成失败，请重试。');}
  finally{$('save').disabled=false;}
};
$('closeResult').onclick=()=>$('resultDialog').close();
async function usePhotoFallback(){
  fountain3D=null;
  canvas.dataset.scene='photo-fallback';
  if(!uploadPending){
    $('loading').textContent='正在准备兼容画面…';
    $('loading').hidden=false;
  }
  try{
    await preparePhotoFallback();
    render();
    if(!personReady && !uploadPending)status('喷泉已就绪，选一张全身照即可合影。');
    showUploadedPrint();
  }catch{
    status('背景暂时无法加载，请刷新后重试。');
  }finally{
    setUI();
    if(!uploadPending)$('loading').hidden=true;
  }
}
async function ensureScene(){if(sceneLoadPromise)return sceneLoadPromise;if(sceneAttempted)return;sceneAttempted=true;sceneLoadPromise=(async()=>{if(!threeModule){await usePhotoFallback();return;}try{fountain3D=await threeModule.createFountain({onFallback:()=>{void usePhotoFallback();}});}catch{await usePhotoFallback();}})().finally(()=>{sceneLoadPromise=null;});return sceneLoadPromise;}
window.startPhotoBooth=async()=>{
  syncPreviewSize();
  setUI();
  if(!raf)raf=requestAnimationFrame(loop);
  try{
    await window.preloadBoothBackground();
    if(document.body.dataset.view!=='photo'||document.hidden)return;
    if(!uploadPending)$('loading').textContent='正在准备喷泉与光影…';
    await ensureScene();
    if(document.body.dataset.view!=='photo'||document.hidden)return;
    render();
    if(!uploadPending){
      $('loading').hidden=true;
      if(fountain3D&&!personReady&&!frozen)status('选一张全身照，自动把你放到喷泉前。');
    }
  }catch{if(!uploadPending){status('喷泉背景未能加载，请刷新后重试。');$('loading').hidden=true;}}
  setUI();
  showUploadedPrint();
};
window.pausePhotoBooth=({background=false}={})=>{
  photoEjection.stop();
  cancelAnimationFrame(raf);raf=0;
  if(!background && uploadPending){
    sourceRevision++;uploadPending=false;ejectionRevision=0;
    $('loading').hidden=true;personReady=!!uploadedPortrait;
    setDisplay(personReady?'print':'scene');
  }
  const wasTaking=taking;cancelCapture();if(wasTaking){frozen=false;firstShot=null;}setUI();
};
document.addEventListener('visibilitychange',()=>{
  if(document.body.dataset.view!=='photo')return;
  if(document.hidden)window.pausePhotoBooth({background:true});
  else window.startPhotoBooth();
});
window.addEventListener('pagehide',()=>window.pausePhotoBooth());
applyVariant(variant);
