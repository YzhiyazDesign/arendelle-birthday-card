/* Opening the invitation starts the pop-up letter and birthday music. */
(()=>{
 const id=x=>document.getElementById(x),frame=id('greetingFrame'),music=id('giftMusic');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const letterHost=id('sealedLetter'), theme=document.querySelector('meta[name="theme-color"]');
 const toolbar=frame.querySelector('.greeting-top'), musicButton=id('musicToggle');
 let letter=null, holdTimer, fadeTimer, playing=false, musicWanted=false, userMuted=false, noticeTimer=null, ready=false;
 music.volume=.38;
 function updateMusic(){const on=!music.paused&&!music.ended;id('musicToggle').setAttribute('aria-pressed',String(on));id('musicToggle').setAttribute('aria-label',on?'关闭背景音乐':'开启背景音乐');id('musicLabel').textContent=on?'音乐开':musicWanted?'继续音乐':'开启音乐';}
 function musicNotice(text){clearTimeout(noticeTimer);id('musicNotice').textContent=text;id('musicNotice').hidden=false;noticeTimer=setTimeout(()=>id('musicNotice').hidden=true,3500);}
 function startMusic(){musicWanted=true;const play=music.play();if(play?.catch)play.catch(()=>{updateMusic();musicNotice('点右上角音乐按钮，即可继续播放。');});updateMusic();}
 id('musicToggle').onclick=()=>{if(!music.paused){musicWanted=false;userMuted=true;music.pause();}else{userMuted=false;startMusic();}updateMusic();};
 music.addEventListener('play',updateMusic);music.addEventListener('pause',updateMusic);music.addEventListener('error',updateMusic);
 const stars=[[74,11,23,.1],[49,23,13,.5],[13,35,11,.9],[84,39,17,.3],[30,15,9,1.1],[60,46,10,.6],[19,54,14,.2],[88,23,8,1.3],[43,5,9,.7],[69,58,11,1.0]];
 for(const [x,y,size,delay] of stars){const el=document.createElementNS('http://www.w3.org/2000/svg','svg');el.setAttribute('viewBox','0 0 32 32');el.classList.add('castle-star');el.style.cssText=`--star-x:${x}%;--star-y:${y}%;--star-size:${size}px;--star-delay:${delay}s`;el.innerHTML='<path d="M16 1 19 13 31 16 19 19 16 31 13 19 1 16 13 13z"/>';id('castleStars').append(el);}
 for(let n=0;n<24;n++){const el=document.createElement('i');el.className='castle-spark';el.style.cssText=`--star-x:${8+(n*37)%84}%;--star-y:${12+(n*19)%55}%;--star-delay:${(n%6)*.2}s`;id('castleStars').append(el);}
 function dismissLetter() {
   clearTimeout(holdTimer);
   clearTimeout(fadeTimer);
   playing=false;
   letter?.reset();
   letterHost.hidden=true;
   frame.dataset.letter='read';
   id('openingProgress').hidden=true;
   id('openGreeting').disabled=false;
 }
 function revealBirthdayPage() {
   theme.content='#eadcc5';
   frame.classList.add('opened');
   if(musicButton.parentElement!==toolbar) toolbar.append(musicButton);
   id('invitation').hidden=true;
   id('birthdayMessage').hidden=false;
 }
 function showMessage(focus=true) {
   dismissLetter();
   revealBirthdayPage();
   if(focus) id('birthdayTitle').focus({preventScroll:true});
 }
 function onLetterFinished() {
   if(!playing) return;
   window.preloadBoothBackground().catch(()=>{});
   if(document.hidden) { showMessage(false); return; }
   id('openingProgress').textContent='立体书已展开，冰晶喷泉后立着圆窗木屋和钟楼。奈奈，生日快乐～';
   // Hold the open paper town for a moment before revealing the letter.
   holdTimer=setTimeout(()=>{
     if(reduced.matches) { showMessage(); return; }
     frame.dataset.letter='revealing';
     revealBirthdayPage();
     id('openingProgress').hidden=true;
     fadeTimer=setTimeout(showMessage,400);
   },2200);
 }
 function play() {
   if(playing || document.body.dataset.view!=='greeting') return;
   if(!userMuted) startMusic();
   if(!letter) {
     showMessage();
     window.preloadBoothBackground().catch(()=>{});
     return;
   }
   playing=true;
   id('musicNotice').before(musicButton);
   window.scrollTo(0,0);
   frame.classList.remove('opened');
   frame.dataset.letter='opening';
   theme.content='#ffffff';
   id('invitation').hidden=true;
   id('birthdayMessage').hidden=true;
   id('openingProgress').textContent='正在打开生日贺卡…';
   id('openingProgress').hidden=false;
   id('openGreeting').disabled=true;
   letterHost.hidden=false;
   try {
     letter.reset();
     letter.play();
   } catch { showMessage(); }
 }
 function enter() {
   if(!userMuted && music.paused) startMusic();
   id('musicNotice').before(musicButton);
   dismissLetter();
   id('greeting').hidden=true;
   id('photoMain').hidden=false;
   document.body.dataset.view='photo';
   theme.content='#ffffff';
   window.scrollTo(0,0);
   window.startPhotoBooth();
   const title=document.querySelector('#photoMain h1');
   title.tabIndex=-1;
   title.focus({preventScroll:true});
 }
 function show() {
   window.pausePhotoBooth();
   id('greeting').hidden=false;
   id('photoMain').hidden=true;
   id('variantSwitcher').hidden=true;
   document.body.dataset.view='greeting';
   window.scrollTo(0,0);
   showMessage();
 }
 function showInvitation() {
   if(ready) return;
   ready=true;
   id('giftLoading').hidden=true;
   id('greeting').hidden=false;
   id('musicToggle').hidden=false;
   document.body.dataset.view='greeting';
   try {
     letterHost.hidden=false;
     frame.dataset.letter='closed';
     letter=window.createSealedLetter(letterHost,{onOpen:play,onFinished:onLetterFinished});
     id('invitation').hidden=true;
     theme.content='#ffffff';
   } catch {
     letterHost.hidden=true;
     delete frame.dataset.letter;
     theme.content='#072c4a';
   }
 }
 id('continueWithoutMusic').onclick=showInvitation;
 const castle=document.querySelector('.castle-art');
 const castleReady=castle.complete&&castle.naturalWidth?Promise.resolve():new Promise(resolve=>{castle.addEventListener('load',resolve,{once:true});castle.addEventListener('error',resolve,{once:true});});
 // A complete local Blob gives mobile browsers a finite duration and a seekable loop,
 // including when the hosting response uses chunked transfer rather than byte ranges.
 const musicReady=fetch('assets/fairy-waltz.wav').then(response=>{if(!response.ok)throw Error('music unavailable');return response.arrayBuffer();}).then(bytes=>new Promise(resolve=>{music.addEventListener('loadeddata',resolve,{once:true});music.addEventListener('error',resolve,{once:true});music.src=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));music.load();})).catch(()=>{});
 const slowLoad=setTimeout(()=>{if(!ready){id('assetStatus').textContent='素材还在赶来，你可以先打开贺卡。';id('continueWithoutMusic').hidden=false;}},10000);
 Promise.all([castleReady,musicReady]).then(()=>{clearTimeout(slowLoad);showInvitation();});
 id('openGreeting').onclick=play;id('replayAnimation').onclick=play;id('enterBooth').onclick=enter;id('skipGreeting').onclick=enter;id('returnGreeting').onclick=show;
 document.addEventListener('visibilitychange',()=>{if(document.hidden){if(playing)showMessage(false);if(!music.paused)music.pause();}else if(musicWanted){const p=music.play();p?.catch(()=>updateMusic());}});
 window.addEventListener('pagehide',()=>{if(playing)showMessage(false);music.pause();});
 reduced.addEventListener('change',()=>{if(reduced.matches&&playing)letter?.finish();});
})();
