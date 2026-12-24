(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const embedded = JSON.parse($('#config-data').textContent);
  let config = embedded, draft = null, adminTab = 0, busy = false, activePuzzle = null, viewIndex = 0;
  const edition = embedded.editionId || "chronicle-2026-v1";
  const key = "knight-chronicle:" + edition + ":progress";
  const cfgKey = "knight-chronicle:" + edition;
  const bg = $('#background-audio'), cue = $('#clue-audio');
  // Keep one video element across game re-renders, like the existing audio element.
  const video = document.createElement('video');
  video.id='clue-video';video.controls=true;video.playsInline=true;video.preload='metadata';
  video.setAttribute('aria-label','ვიდეომინიშნება');
  let videoIndex=-1, videoSource='', videoState='idle';
  const app = $('#app'), modalRoot = $('#modal-root');
  const romans = ['I','II','III','IV','V'];
  const PIN = "1226";
  let storageAvailable = true, cueIndex = -1, switching = false, explicitSound = false, lastFocus = null, toastTimer, crestTimer, crestCount = 0, crestCountTimer;
  const fresh = () => ({
    started: false, current: 0, finished: false, bgEnabled: false, volume: 32,
    chapters: embedded.chapters.map(() => ({open:[true,false,false],bonus:false,solved:false,letter:false,titleShown:false}))
  });
  let state = loadProgress();

  function esc(v="") {return String(v).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function safeJson(value) {return JSON.stringify(value).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");}
  function loadProgress() {
    const base=fresh();
    try {
      const p=JSON.parse(localStorage.getItem(key)||"null");
      if(!p || !Array.isArray(p.chapters)||p.chapters.length!==base.chapters.length)return base;
      const valid=p.chapters.map((c,i)=>({...base.chapters[i],...c,open:[true,!!c.open?.[1],!!c.open?.[2]&&!!c.open?.[1]],letter:!!c.letter&&!!c.solved}));
      let current=0;
      while(current<valid.length-1 && valid[current].letter && current<(Number(p.current)||0))current++;
      // Never recover a future chapter unless all earlier letters are completely opened.
      valid.forEach((c,i)=>{if(i>current)valid[i]=base.chapters[i]});
      return {...base,started:!!p.started,current,finished:!!p.finished&&valid.every(c=>c.letter),bgEnabled:!!p.bgEnabled,volume:Math.max(0,Math.min(100,Number(p.volume??32)||0)),chapters:valid};
    } catch(e){storageAvailable=false;return base;}
  }
  function persist() {
    try{localStorage.setItem(key,JSON.stringify(state));}
    catch(e){if(storageAvailable)toast("ამ ბრაუზერში პროგრესის შენახვა შეზღუდულია.");storageAvailable=false;}
  }
  function dbOpen() {
    return new Promise((resolve,reject)=>{
      if(!window.indexedDB)return reject(new Error("IndexedDB unavailable"));
      const req=indexedDB.open("knight-chronicle-editor",1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("editions"))req.result.createObjectStore("editions");};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error("Storage blocked"));
    });
  }
  async function getConfig(){
    try{const db=await dbOpen();return await new Promise((res,rej)=>{const tx=db.transaction("editions","readonly");const req=tx.objectStore("editions").get(cfgKey);req.onsuccess=()=>{db.close();res(req.result);};req.onerror=()=>{db.close();rej(req.error);};});}
    catch{return null;}
  }
  async function storeConfig(value){
    const db=await dbOpen();
    return new Promise((res,rej)=>{const tx=db.transaction("editions","readwrite");tx.objectStore("editions").put(value,cfgKey);tx.oncomplete=()=>{db.close();res();};tx.onerror=()=>{db.close();rej(tx.error);};tx.onabort=()=>{db.close();rej(tx.error||new Error("Storage aborted"));};});
  }
  function toast(msg) {const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,4600);}
  function goTop(){window.scrollTo({top:0,behavior:"instant"});app.focus({preventScroll:true});}
  function scrollToId(id){requestAnimationFrame(()=>{const el=document.getElementById(id);if(el)el.scrollIntoView({behavior:"smooth",block:"nearest"});});}
  function currentStatus(){return state.chapters[viewIndex];}
  function isFinishedView(){return state.finished && viewIndex===config.chapters.length;}
  function stars(){
    const f=document.createDocumentFragment();
    for(let i=0;i<65;i++){const e=document.createElement('i');e.className='star';e.style.left=((i*73.23+9)%100)+'%';e.style.top=((i*29.73+6)%100)+'%';e.style.animationDelay=-(i%11)*.57+'s';if(i%8===0)e.style.width=e.style.height='3px';f.append(e);}
    for(let i=0;i<7;i++){const e=document.createElement('i');e.className='petal';e.textContent='❧';e.style.left=(i*16+3)+'%';e.style.top='-30px';e.style.animationDelay=(-i*3.2)+'s';e.style.animationDuration=(20+i*1.5)+'s';f.append(e);}
    $('#sky').append(f);
  }
  function creditMarkup(credit,source){const href=typeof source==='string'&&/^https:\/\//i.test(source)?source:'';return '<small class="photo-credit">'+esc(credit||'')+(href?' · <a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">წყარო და ლიცენზია</a>':'')+'</small>';}
  function formatTime(n){if(!Number.isFinite(n)||n<0)return "0:00";return Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,'0');}
  function updateSoundUI(){
    const b=$('#bg-toggle');
    b.setAttribute("aria-pressed",String(state.bgEnabled));
    $('#bg-label').textContent=state.bgEnabled?"მუსიკა ჩართულია":"მუსიკა გამორთულია";
    $('#bg-symbol').textContent= state.bgEnabled?"♫":"♪";
    $('#volume').value=state.volume;
  }
  function setBgSrc(){if(config.background && bg.getAttribute("src")!==config.background){bg.src=config.background;}}
  async function resumeBackground(){
    if(!state.bgEnabled||!cue.paused||!video.paused||document.hidden)return;
    setBgSrc();bg.volume=state.volume/100;
    try{await bg.play();}catch(e){/* a new gesture may be required, especially on mobile */}
  }
  function toggleBackground(){
    explicitSound=true;state.bgEnabled=!state.bgEnabled;persist();updateSoundUI();
    if(state.bgEnabled)resumeBackground();else bg.pause();
  }
  function ensureCue(){
    if(!state.started||isFinishedView()||viewIndex>=config.chapters.length){stopCue();return;}
    if(cueIndex!==viewIndex || cue.getAttribute("src")!==config.chapters[viewIndex].music){
      switching=true;cue.pause();cue.removeAttribute("src");cue.load();cueIndex=viewIndex;cue.src=config.chapters[viewIndex].music||"";switching=false;
    }
    ensureVideo();
    updateCueUI();
  }
  function folderVideo(index){return 'videos/chapter'+(index+1)+'.mp4';}
  function folderGif(index){return 'photos/chapter'+(index+1)+'.gif';}
  function updateMediaUI(){
    const slot=$('#video-slot'), audio=$('#audio-player'), label=$('#cue-description');
    if(!slot||!audio)return;
    const ready=videoState==='ready'&&videoIndex===viewIndex;
    slot.hidden=!ready;audio.hidden=ready;
    if(label)label.textContent=ready?'უყურე ვიდეოს და გამოიცანი ადგილი':'მოუსმინე მელოდიას და გამოიცანი ადგილი';
    const c=config.chapters[viewIndex], title=$('#cue-title'), credit=$('#cue-credit');
    if(title)title.textContent=ready?(c.videoTitle||c.intendedMusic||c.musicTitle):c.musicTitle;
    if(credit)credit.hidden=ready;
  }
  function ensureVideo(){
    const c=config.chapters[viewIndex], slot=$('#video-slot');
    if(!c||!slot)return;
    // Embedded organizer upload takes precedence; otherwise probe the named local MP4.
    const source=c.video||folderVideo(viewIndex);
    if(videoIndex!==viewIndex||videoSource!==source){
      switching=true;video.pause();video.removeAttribute('src');video.load();
      videoIndex=viewIndex;videoSource=source;videoState='loading';
      video.src=source;video.load();switching=false;
    }
    if(video.parentNode!==slot)slot.append(video);
    updateMediaUI();
  }
  function stopCue(){
    switching=true;cue.pause();cue.removeAttribute("src");cue.load();cueIndex=-1;
    video.pause();videoIndex=-1;videoSource='';videoState='idle';video.removeAttribute('src');video.load();
    switching=false;
  }
  function updateCueUI(){
    const b=$('#play-clue'), seek=$('#cue-seek');if(!b)return;
    b.textContent=cue.paused?'▶':'❚❚';b.setAttribute('aria-label',cue.paused?'მუსიკალური მინიშნების დაკვრა':'მუსიკალური მინიშნების შეჩერება');
    b.setAttribute('aria-pressed',String(!cue.paused));
    if(seek){seek.disabled=!Number.isFinite(cue.duration);seek.max=Number.isFinite(cue.duration)?cue.duration:100;seek.value=Number.isFinite(cue.currentTime)?cue.currentTime:0;}
    if($('#cue-elapsed'))$('#cue-elapsed').textContent=formatTime(cue.currentTime);
    if($('#cue-duration'))$('#cue-duration').textContent=formatTime(cue.duration);
  }
  async function toggleCue(){
    ensureCue();
    if(videoState==='ready')return;
    if(!cue.paused){cue.pause();return;}
    video.pause();
    if(!config.chapters[viewIndex].music){toast("მუსიკალური ჩანაწერი ჯერ არ დამატებულა.");return;}
    bg.pause();
    try{if(cue.ended)cue.currentTime=0;await cue.play();}
    catch(e){toast("ჩანაწერის დაკვრა ვერ მოხერხდა. სცადე ხელახლა.");resumeBackground();}
  }
  video.addEventListener('loadedmetadata',()=>{
    if(videoIndex!==viewIndex||videoState!=='loading'||!video.getAttribute('src'))return;
    if(!video.videoWidth){videoState='missing';updateMediaUI();return;}
    videoState='ready';cue.pause();updateMediaUI();
  });
  video.addEventListener('error',()=>{
    if(videoIndex<0||!video.getAttribute('src'))return;
    videoState='missing';video.pause();updateMediaUI();resumeBackground();
  });
  video.addEventListener('play',()=>{bg.pause();cue.pause();});
  video.addEventListener('playing',()=>{bg.pause();cue.pause();});
  video.addEventListener('pause',()=>{if(!switching)resumeBackground();});
  video.addEventListener('ended',()=>resumeBackground());
  cue.addEventListener('play',()=>{bg.pause();video.pause();updateCueUI();});
  cue.addEventListener('playing',()=>{bg.pause();updateCueUI();});
  cue.addEventListener('pause',()=>{updateCueUI();if(!switching)resumeBackground();});
  cue.addEventListener('ended',()=>{updateCueUI();resumeBackground();});
  ['timeupdate','durationchange','loadedmetadata','seeking','seeked'].forEach(event=>cue.addEventListener(event,updateCueUI));
  cue.addEventListener('error',()=>{if(cueIndex>=0&&$('#play-clue'))toast("ჩანაწერი ვერ ჩაიტვირთა. ორგანიზატორს შეუძლია ფაილის შეცვლა.");resumeBackground();});
  $('#bg-toggle').addEventListener('click',toggleBackground);
  $('#volume').addEventListener('input',e=>{state.volume=Number(e.target.value);bg.volume=state.volume/100;persist();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)bg.pause();else if(cue.paused&&video.paused)resumeBackground();});
  function start(){
    state.started=true;viewIndex=state.finished?config.chapters.length:state.current;
    if(!explicitSound)state.bgEnabled=true;
    persist();updateSoundUI();resumeBackground();render(true);
  }

  function progress(){
    const finalIndex=config.chapters.length;
    return '<nav class="progress" aria-label="ქრონიკების პროგრესი">'+[...config.chapters,null].map((c,i)=>{
      const done=i===finalIndex?state.finished:state.chapters[i].letter;
      const active=i===viewIndex, locked=i===finalIndex?!state.finished:i>state.current;
      const status=locked?"locked":active?"active":done?"done":"";
      const label=i===finalIndex?"ფინალი":"თავი "+romans[i];
      const desc=done?"დასრულებულია":active?"მიმდინარე":locked?"დალუქულია":"გახსნილია";
      const accessible=!locked&&!active;
      const medal='<span class="medallion">'+(done&&!active?'✓':i===finalIndex?'✦':romans[i])+'</span>';
      return '<div class="step '+status+'" '+(active?'aria-current="step"':'')+' aria-label="'+esc(label+", "+desc)+'">'+(accessible?'<button type="button" data-action="visit" data-index="'+i+'" aria-label="'+esc(label)+'">'+medal+'</button>':medal)+'<small>'+esc(label)+'<br>'+esc(desc)+'</small></div>';
    }).join('')+'</nav>';
  }
  function intro(){
    const continued=state.started;
    return '<section class="intro-shell"><div class="intro-copy parchment"><div class="royal-rule" aria-hidden="true">♛</div><h1>'+esc(config.title)+'</h1><p class="dedication">'+esc(config.subtitle)+'</p><p class="letter-intro">'+esc(config.intro)+'</p><span class="signature">— შენი რაინდი</span><button class="primary intro-start" data-action="start">'+(continued?'გააგრძელე ქრონიკები':'გადაშალე ქრონიკები')+' <span aria-hidden="true">✦</span></button></div><div class="art-panel"><img src="'+esc(config.hero)+'" alt="დროში დაკარგული რაინდი მთვარის შუქზე"><p class="art-note">ოთხი საიდუმლო. ერთი გზა შენამდე.</p></div></section>';
  }
  function highlight(code){
    const re=/(#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:if|elif|else|def|return|and|or|not|True|False|None|in|for|while)\b|\b(?:print|len|int|str|float|bool)\b|\b\d+(?:\.\d+)?\b)/g;
    let result="",last=0,m;
    while((m=re.exec(code))){result+=esc(code.slice(last,m.index));const tok=m[0];let cat=tok[0]==="#"?"com":tok[0]==='"'||tok[0]==="'"?"str":/^\d/.test(tok)?"num":/^(print|len|int|str|float|bool)$/.test(tok)?"fn":"kw";result+='<span class="code-'+cat+'">'+esc(tok)+'</span>';last=m.index+tok.length;}
    return result+esc(code.slice(last));
  }
  function puzzle(c,idx){
    const q=c.questions[idx];
    return '<div class="puzzle" id="puzzle-'+idx+'"><h3>'+(idx===0?'რაინდის დამატებითი გამოცანა':'დროის გამოცანა')+'</h3><p class="question">'+esc(q.prompt)+'</p><div class="code-wrap"><div class="code-header"><span class="code-dot"></span> Python</div><pre><code>'+highlight(q.code)+'</code></pre></div><form class="puzzle-form" data-idx="'+idx+'" autocomplete="off"><div class="form-row"><input class="text-input" id="answer-'+idx+'" aria-label="Python-ის პასუხი" placeholder="ჩაწერე კოდის შედეგი…" autocapitalize="off" spellcheck="false" required><button class="primary" type="submit">პასუხის შემოწმება</button></div><div class="status" role="status" aria-live="polite"></div></form><div class="help-row"><button class="small-link" type="button" data-action="help" data-index="'+idx+'">რაინდის დახმარება</button><button type="button" class="small-link" data-action="cancel-puzzle">დახურვა</button></div></div>';
  }
  function clue(c,s,idx){
    const names=['მუსიკალური მინიშნება','ტექსტური მინიშნება','ფოტომინიშნება'];
    const icons=['♫','✎','▧'];
    const subtitles=['მოუსმინე მელოდიას და გამოიცანი ადგილი','ძველი სტრიქონები გზას გიჩვენებს','დააკვირდი გამოსახულებას'];
    const open=s.open[idx], allowed=idx===0||s.open[idx-1], completed=s.solved;
    let action='';
    if(idx===0)action='<span class="clue-state">● გახსნილია</span>';
    else if(open)action='<span class="clue-state">✓ გახსნილია</span>';
    else if(completed)action='<span class="clue-state">არ გამოგიყენებია</span>';
    else action='<button class="outline" data-action="puzzle" data-index="'+idx+'" '+(!allowed?'disabled':'')+'>'+(!allowed?'ჯერ წინა გახსენი':activePuzzle===idx?'გამოცანა გახსნილია':'მინიშნების გახსნა')+'</button>';
    let content='';
    if(open && idx===0){
      content='<div class="clue-body"><div class="video-slot" id="video-slot" hidden></div><div class="audio-player" id="audio-player"><button type="button" id="play-clue" class="play-button" aria-label="მუსიკალური მინიშნების დაკვრა">▶</button><div class="audio-wave"><input id="cue-seek" type="range" min="0" max="100" step="0.1" value="0" aria-label="მუსიკალური ჩანაწერის პოზიცია" disabled><div class="player-time"><span id="cue-elapsed">0:00</span><span id="cue-duration">0:00</span></div></div></div><div class="audio-caption">'+(!s.titleShown?'<button type="button" class="small-link" data-action="show-title">ნაწარმოების სახელი</button>':'<span>ნაწარმოების სახელი</span>')+(!completed&&!s.bonus?'<button type="button" class="small-link" data-action="puzzle" data-index="0">რაინდის დამატებითი გამოცანა</button>':s.bonus?'<span class="photo-credit">✓ დამატებითი გამოცანა ამოხსნილია</span>':'')+'</div>'+(s.titleShown?'<p class="song-title" id="cue-title">'+esc(c.musicTitle)+'</p><div id="cue-credit">'+creditMarkup(c.musicCredit,c.musicSource)+'</div>':'')+'</div>';
    }else if(open && idx===1){content='<div class="clue-body"><blockquote class="hint-text">'+esc(c.textHint)+'</blockquote></div>';}
    else if(open && idx===2){content='<div class="clue-body"><figure class="photo-wrap"><img id="photo-clue-image" src="'+esc(c.photo)+'" alt="მესამე მინიშნების გამოსახულება"><figcaption>'+esc(c.photoCaption)+creditMarkup(c.photoCredit,c.photoSource)+'</figcaption></figure></div>';}
    const showPuzzle=activePuzzle===idx&&!s.solved&&(idx===0?!s.bonus:!open&&allowed);
    return '<article class="clue '+(open?'open':'locked')+'" id="clue-'+idx+'"><div class="clue-top"><div class="clue-icon" aria-hidden="true">'+icons[idx]+'</div><div class="clue-name"><h3>'+names[idx]+'</h3><small'+(idx===0?' id="cue-description"':'')+'>'+subtitles[idx]+'</small></div>'+action+'</div>'+content+(showPuzzle?puzzle(c,idx):'')+'</article>';
  }
  function letter(c,s){
    if(!s.solved)return '';
    if(!s.letter)return '<section class="letter-wrap" id="letter-section"><div class="completed-banner">✦ სწორია, დედოფალო. საიდუმლო ადგილი იპოვე!</div><div class="envelope"><button class="seal-button" type="button" data-action="open-letter" aria-label="ცვილის ბეჭდის გახსნა"><span class="wax" aria-hidden="true">♛</span><span>გახსენი რაინდის წერილი</span></button></div></section>';
    const isLast=viewIndex===config.chapters.length-1;
    return '<section class="letter-wrap" id="letter-section"><div class="completed-banner">✦ ნაპოვნია — '+esc(c.location)+'</div><div class="letter"><div class="royal-rule" aria-hidden="true">❦</div><h2>წერილი დედოფალს</h2><p class="letter-content">'+esc(c.letter)+'</p><span class="signature">— შენი ერთგული რაინდი</span>'+(c.history?'<p class="history">'+esc(c.history)+'</p>':'')+'<div class="gift">შენთვის დატოვებული საჩუქარი<strong>'+esc(c.gift)+'</strong></div></div><div class="next-row"><button type="button" class="primary" data-action="next">'+(isLast?'გახსენი ფინალი':'გადადი შემდეგ თავზე')+' <span aria-hidden="true">✦</span></button></div></section>';
  }
  function chapter(){
    const c=config.chapters[viewIndex], s=currentStatus();
    return progress()+'<section class="book parchment"><div class="book-head"><div class="chapter-index">თავი '+romans[viewIndex]+'</div><h1>'+esc(c.title)+'</h1><p class="scene">'+esc(c.scene)+'</p><div class="rule-mini" aria-hidden="true">— '+esc(c.symbol)+' —</div></div><div class="book-content"><h2 class="section-title">რაინდის მინიშნებები</h2>'+[0,1,2].map(i=>clue(c,s,i)).join('')+(!s.solved?'<section class="location-card"><h2>სად მიგიყვანა მელოდიამ?</h2><p>როდესაც გამოიცნობ ადგილს, ჩაწერე მისი სახელი და გახსენი რაინდის წერილი.</p><form id="location-form" autocomplete="off"><div class="form-row"><input class="text-input" id="location-input" placeholder="ლოკაციის სახელი…" aria-label="ლოკაციის სახელი" required><button type="submit" class="primary">დაადასტურე ადგილი</button></div><div class="status" role="status" aria-live="polite"></div></form></section>':'')+letter(c,s)+'</div></section>';
  }
  function finale(){
    return progress()+'<section class="final"><div class="moon" aria-hidden="true"></div><div class="royal-rule" aria-hidden="true">✦</div><h1>დავბრუნდი შენთან</h1><p class="final-letter">'+esc(config.finalLetter)+'</p><p class="final-quote">„ყველა საუკუნეში, ყველა ეპოქაში და ყველა სამყაროში — შენთან დავბრუნდებოდი.“</p><p class="final-greeting">გილოცავ ახალ წელს, ჩემო დედოფალო.</p><p class="final-sig">შენი რაინდი — ყველა დროში.</p><div class="royal-rule" aria-hidden="true">♛</div><button class="outline dark" data-action="visit" data-index="0">თავიდან გადაფურცლე წერილები</button></section>';
  }
  function setupFolderGif(){
    const img=$('#photo-clue-image');if(!img)return;
    const index=viewIndex, path=folderGif(index), probe=new Image();
    // Only look for a GIF after the third clue is actually unlocked.
    probe.onload=()=>{if(img.isConnected&&index===viewIndex){
      img.src=path;const credit=img.closest('figure')?.querySelector('.photo-credit');
      if(credit)credit.hidden=true;
    }};
    probe.onerror=()=>{};probe.src=path;
  }
  function render(top=false) {
    // Detach and reinsert the same player so opening a puzzle does not replace its media source.
    video.remove();
    app.innerHTML=!state.started?intro():isFinishedView()?finale():chapter();
    if(state.started&&!isFinishedView()){
      ensureCue();
      setupFolderGif();
      $('#play-clue')?.addEventListener('click',toggleCue);
      $('#cue-seek')?.addEventListener('input',e=>{if(Number.isFinite(cue.duration))cue.currentTime=Number(e.target.value);});
      $('#location-form')?.addEventListener('submit',checkLocation);
      $$('.puzzle-form',app).forEach(f=>f.addEventListener('submit',checkPuzzle));
    }else {stopCue();resumeBackground();}
    if(top)goTop();
  }
  function navigate(i){
    if(!Number.isInteger(i)||i<0||i>config.chapters.length)return;
    if(i===config.chapters.length?!state.finished:i>state.current)return;
    activePuzzle=null;stopCue();viewIndex=i;render(true);resumeBackground();
  }
  function normalizeLocation(s){return String(s).normalize("NFKC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu,"");}
  function normalizeAnswer(s) {
    let x=String(s).normalize("NFKC").trim().replace(/[‘’]/g,"'").replace(/[“”„]/g,'"');
    if((x.startsWith("'")&&x.endsWith("'"))||(x.startsWith('"')&&x.endsWith('"')))x=x.slice(1,-1);
    return x.replace(/\s+/g," ").trim().toLowerCase();
  }
  function checkPuzzle(e) {
    e.preventDefault(); const f=e.currentTarget, idx=Number(f.dataset.idx);
    if(!state.started||isFinishedView()||idx!==activePuzzle||currentStatus().solved)return;
    const a=$('input',f).value, q=config.chapters[viewIndex].questions[idx];
    if(q.answers.some(v=>normalizeAnswer(v)===normalizeAnswer(a)))unlockPuzzle(idx,false);
    else {const msg=$('.status',f);msg.textContent="დედოფალო, დროის საიდუმლო ჯერ კიდევ ამოუხსნელია. კიდევ ერთხელ სცადე.";f.classList.add('status-error');$('input',f).focus();}
  }
  function unlockPuzzle(idx,help){
    const s=currentStatus();
    if(!s||s.solved||idx!==activePuzzle||(idx>0&&!s.open[idx-1]))return;
    if(idx===0)s.bonus=true;else s.open[idx]=true;
    activePuzzle=null;persist();render();const card=$('#clue-'+idx);card?.classList.add("flash");scrollToId('clue-'+idx);
    toast(help?"რაინდმა საიდუმლო გაგიხსნა.":idx===0?"შესანიშნავია, დედოფალო! გამოცანა ამოხსნილია.":"სწორია! ახალი მინიშნება გაიხსნა.");
  }
  function checkLocation(e){
    e.preventDefault();const f=e.currentTarget,v=normalizeLocation($('#location-input').value), c=config.chapters[viewIndex],s=currentStatus();
    if(s.solved)return;
    if(v && [c.location,...c.aliases].some(a=>normalizeLocation(a)===v)){
      s.solved=true;activePuzzle=null;persist();stopCue();resumeBackground();render();scrollToId('letter-section');toast("საიდუმლო ადგილი იპოვე, დედოფალო!");
    }else{const msg=$('.status',f);msg.textContent="ჯერ არა, ჩემო დედოფალო. მოუსმინე მელოდიას ან გახსენი კიდევ ერთი მინიშნება.";$('#location-input').focus();}
  }
  function next(){
    const s=currentStatus();if(!s?.letter)return;
    if(viewIndex<state.current){navigate(viewIndex+1);return;}
    if(viewIndex===config.chapters.length-1){
      if(!state.chapters.every(c=>c.letter))return;
      state.finished=true;persist();navigate(config.chapters.length);
    }else{state.current=viewIndex+1;persist();navigate(state.current);}
  }
  app.addEventListener('click',e=>{
    const b=e.target.closest('[data-action]');if(!b||b.disabled)return;
    const action=b.dataset.action, idx=Number(b.dataset.index);
    if(action==='start'){start();return;}
    if(action==='visit'){navigate(idx);return;}
    if(!state.started||isFinishedView())return;
    const s=currentStatus();
    if(action==='puzzle'&&!s.solved&&idx>=0&&idx<3&&(idx===0?!s.bonus:!s.open[idx]&&s.open[idx-1])){
      activePuzzle=idx;render();scrollToId('puzzle-'+idx);$('#answer-'+idx)?.focus({preventScroll:true});
    }else if(action==='cancel-puzzle'){activePuzzle=null;render();}
    else if(action==='help'&&idx===activePuzzle){helpModal(idx);}
    else if(action==='show-title'){s.titleShown=true;persist();render();}
    else if(action==='open-letter'&&s.solved&&!s.letter){s.letter=true;persist();render();scrollToId('letter-section');}
    else if(action==='next'){next();}
  });

  function openModal(content,cls=""){
    lastFocus=document.activeElement;
    modalRoot.innerHTML='<div class="modal-backdrop"><div class="modal '+cls+'" role="dialog" aria-modal="true" aria-label="ქრონიკების ფანჯარა"><button class="modal-close" type="button" aria-label="დახურვა">×</button>'+content+'</div></div>';
    document.body.style.overflow="hidden";
    $('#app').inert=true;$('.topbar').inert=true;
    $('.modal-close').addEventListener('click',closeModal);
    $('.modal-backdrop').addEventListener('click',e=>{if(e.target===e.currentTarget)closeModal();});
    setTimeout(()=>$('.modal input:not([type=file]), .modal button')?.focus(),50);
  }
  function closeModal(force=false){
    if(busy&&!force){toast("ფაილი ჯერ იტვირთება, გთხოვ დაელოდო.");return;}
    modalRoot.innerHTML="";document.body.style.overflow="";app.inert=false;$('.topbar').inert=false;draft=null;
    if(location.hash==="#organizer")try{history.replaceState(null,"",location.pathname+location.search);}catch{}
    lastFocus?.focus?.({preventScroll:true});
  }
  document.addEventListener('keydown',e=>{
    if(e.key==="Escape"&&modalRoot.children.length){closeModal();return;}
    if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==="o"){e.preventDefault();organizerPin();return;}
    if(e.key==="Tab"&&modalRoot.children.length){
      const focusable=$$('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]',modalRoot);
      if(focusable.length){const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    }
  });
  function pinForm(title,msg,button,callback){
    openModal('<h2>'+esc(title)+'</h2><p>'+esc(msg)+'</p><form id="pin-form" autocomplete="off"><label for="pin-input">საიდუმლო პინკოდი</label><input class="text-input" id="pin-input" type="password" inputmode="numeric" maxlength="4" placeholder="••••" required><div class="form-row"><button class="primary" type="submit">'+esc(button)+'</button><button type="button" class="outline" id="pin-cancel">გაუქმება</button></div><div class="status" role="status" aria-live="polite"></div></form>');
    $('#pin-cancel').addEventListener('click',()=>closeModal());
    $('#pin-form').addEventListener('submit',e=>{e.preventDefault();if($('#pin-input').value.trim()!==PIN){$('.status',e.currentTarget).textContent="პინკოდი არასწორია.";return;}closeModal();callback();});
  }
  function helpModal(idx){
    openModal('<h2>რაინდის დახმარება</h2><p>დარწმუნებული ხარ, რომ გსურს მიმდინარე გამოცანის გამოტოვება? მხოლოდ ეს მინიშნება გაიხსნება.</p><div class="form-row"><button class="primary" type="button" id="help-confirm">დიახ, მჭირდება დახმარება</button><button class="outline" type="button" id="help-cancel">კიდევ ვცდი</button></div>');
    $('#help-confirm').addEventListener('click',()=>pinForm("რაინდის საიდუმლო","რაინდმა უნდა შეიყვანოს საიდუმლო პინკოდი.","გახსენი მინიშნება",()=>unlockPuzzle(idx,true)));
    $('#help-cancel').addEventListener('click',()=>closeModal());
  }
  function organizerPin(){if(modalRoot.children.length)return;pinForm("რაინდის მოსამზადებელი ოთახი","ორგანიზატორის რეჟიმი. შესასვლელად შეიყვანე პინკოდი.","შესვლა",openAdmin);}
  const crest=$('#crest');
  crest.addEventListener('pointerdown',()=>{clearTimeout(crestTimer);crestTimer=setTimeout(()=>{crestCount=0;organizerPin();},1400);});
  ['pointerup','pointercancel','pointerleave'].forEach(e=>crest.addEventListener(e,()=>clearTimeout(crestTimer)));
  crest.addEventListener('click',()=>{clearTimeout(crestCountTimer);crestCount++;if(crestCount>=5){crestCount=0;organizerPin();}crestCountTimer=setTimeout(()=>crestCount=0,1600);});
  crest.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('hashchange',()=>{if(location.hash==="#organizer")organizerPin();});

  function openAdmin(){draft=JSON.parse(JSON.stringify(config));adminTab=0;renderAdmin();}
  function adminField(label,path,value,kind="input",wide=false){
    return '<label class="admin-field '+(wide?'wide':'')+'"><span>'+esc(label)+'</span>'+(kind==="textarea"?'<textarea data-path="'+esc(path)+'">'+esc(value)+'</textarea>':'<input data-path="'+esc(path)+'" value="'+esc(value)+'">')+'</label>';
  }
  function uploadField(label,path,accept,value){
    return '<label class="admin-field wide"><span>'+esc(label)+(value?' · ფაილი დამატებულია':'')+'</span><input type="file" data-upload="'+esc(path)+'" accept="'+accept+'"><small class="photo-credit">ფაილის ზომა მაქსიმუმ 20 მბ. ატვირთვის შემდეგ შეინახე ან ჩამოტვირთე განახლებული HTML.</small></label>';
  }
  function getPath(obj,path){return path.split('.').reduce((a,k)=>a?.[k],obj);}
  function setPath(obj,path,value){
    const parts=path.split('.');const k=parts.pop();parts.reduce((a,x)=>a[x],obj)[k]=value;
  }
  function adminContent(){
    const labels=['ზოგადი',...draft.chapters.map((c,i)=>'თავი '+romans[i])];
    let content;
    if(adminTab===0){
      content=adminField('ვებსაიტის სახელწოდება','title',draft.title,'input',true)+adminField('ქვესათაური','subtitle',draft.subtitle,'input',true)+adminField('შესავალი წერილი','intro',draft.intro,'textarea',true)+adminField('ფინალური წერილი','finalLetter',draft.finalLetter,'textarea',true)+uploadField('ფონური მუსიკა','background','audio/*',draft.background)+uploadField('გარეკანის გამოსახულება','hero','image/*',draft.hero);
    }else{
      const i=adminTab-1,p='chapters.'+i+'.',c=draft.chapters[i];
      content=adminField('თავის სათაური',p+'title',c.title)+adminField('ემოჯი / სიმბოლო',p+'symbol',c.symbol)+adminField('რეალური ლოკაცია',p+'location',c.location,'input',true)+adminField('მისაღები პასუხები (თითო პასუხი ცალკე ხაზზე)',p+'aliases',c.aliases.join('\n'),'textarea',true)+adminField('თავის შესავალი',p+'scene',c.scene,'textarea',true)+adminField('მუსიკის სახელწოდება',p+'musicTitle',c.musicTitle,'input',true)+(c.intendedMusic?'<div class="admin-notice wide">სასურველი ნაწარმოები: '+esc(c.intendedMusic)+'. მოცემული ჩანაწერი ორიგინალური შემცვლელია; ატვირთე შენი ჩანაწერი და შეცვალე სახელწოდება.</div>':'')+uploadField('მუსიკალური მინიშნება (სარეზერვო აუდიო)',p+'music','audio/*',c.music)+'<div class="admin-notice wide">ვიდეო ავტომატურად ჩაირთვება, თუ პროექტის საქაღალდეში მოათავსებ <b>'+esc(folderVideo(i))+'</b> ფაილს. ასევე შეგიძლია ვიდეო აქ ატვირთო (20 მბ-მდე). GIF: <b>'+esc(folderGif(i))+'</b>.</div>'+uploadField('ვიდეომინიშნება (სურვილისამებრ)',p+'video','video/mp4,.mp4',c.video||'')+adminField('ვიდეოს ნაწარმოების სახელწოდება',p+'videoTitle',c.videoTitle||c.intendedMusic||c.musicTitle,'input',true)+(c.video?'<button type="button" class="outline wide" id="remove-video">ჩაშენებული ვიდეოს მოცილება (საქაღალდიდან ჩატვირთვა)</button>':'')+adminField('მუსიკის ავტორი / წყარო',p+'musicCredit',c.musicCredit||'','input',true)+adminField('ტექსტური მინიშნება',p+'textHint',c.textHint,'textarea',true)+uploadField('ფოტომინიშნება',p+'photo','image/*',c.photo)+adminField('ფოტოს აღწერა',p+'photoCaption',c.photoCaption)+adminField('ფოტოს ავტორი / წყარო',p+'photoCredit',c.photoCredit||'')+adminField('საჩუქარი',p+'gift',c.gift,'input',true)+adminField('რაინდის წერილი',p+'letter',c.letter,'textarea',true)+adminField('ისტორიული კონტექსტი (სურვილისამებრ)',p+'history',c.history||'','textarea',true)+c.questions.map((q,j)=>'<section class="admin-puzzle"><h3>Python — '+['დამატებითი გამოცანა','ტექსტური მინიშნება','ფოტომინიშნება'][j]+'</h3>'+adminField('კითხვა',p+'questions.'+j+'.prompt',q.prompt,'input',true)+'<label class="admin-field wide">კოდი<textarea class="code-admin" data-path="'+p+'questions.'+j+'.code">'+esc(q.code)+'</textarea></label>'+adminField('პასუხები (თითო პასუხი ცალკე ხაზზე)',p+'questions.'+j+'.answers',q.answers.join('\n'),'textarea',true)+'</section>').join('');
    }
    return '<h2>ორგანიზატორის რეჟიმი</h2><p>შეცვალე ქრონიკები დედოფლისთვის. მოთამაშის რეჟიმში ეს ფანჯარა არ გამოჩნდება.</p><div class="admin-notice">სხვა მოწყობილობაზე შესაცვლელი ვერსიის გადასატანად ჩამოტვირთე განახლებული HTML. ის შეიცავს ჩაშენებულ ტექსტს, აუდიოს, ფოტოსა და ატვირთულ ვიდეოს. საქაღალდეში დამატებული MP4 და GIF ცალკე გადაიტანე HTML-თან ერთად. პროგრესი ფაილში არ გადაიტანება.</div><div class="admin-tabs">'+labels.map((l,i)=>'<button type="button" data-tab="'+i+'" class="'+(adminTab===i?'selected':'')+'">'+esc(l)+'</button>').join('')+'</div><div class="admin-fields">'+content+'</div><div class="status" id="admin-status" role="status" aria-live="polite"></div><div class="admin-actions"><button class="primary" type="button" id="admin-save">ცვლილებების შენახვა</button><button class="outline" type="button" id="admin-export">განახლებული HTML-ის ჩამოტვირთვა</button><button class="outline admin-danger" type="button" id="admin-reset">პროგრესის განულება</button></div>';
  }
  function renderAdmin(){
    if(!modalRoot.children.length)openModal(adminContent(),"admin");else{
      const m=$('.modal');m.innerHTML='<button class="modal-close" type="button" aria-label="დახურვა">×</button>'+adminContent();
      $('.modal-close').addEventListener('click',()=>closeModal());m.scrollTop=0;
    }
    $$('.admin [data-tab]').forEach(b=>b.addEventListener('click',()=>{if(busy)return;adminTab=Number(b.dataset.tab);renderAdmin();}));
    $$('.admin [data-path]').forEach(input=>input.addEventListener('input',e=>{
      const path=e.target.dataset.path;let value=e.target.value;
      if(path.endsWith('.aliases')||path.endsWith('.answers'))value=value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      setPath(draft,path,value);
    }));
    $$('.admin [data-upload]').forEach(input=>input.addEventListener('change',async e=>{
      const f=e.target.files[0];if(!f)return;
      if(e.target.dataset.upload.endsWith('.video')&&!/\.mp4$/i.test(f.name)&&f.type!=='video/mp4'){$('#admin-status').textContent="აირჩიე MP4 ვიდეო.";e.target.value="";return;}
      if(f.size>20*1024*1024){$('#admin-status').textContent="ფაილი 20 მბ-ზე დიდია.";e.target.value="";return;}
      if(busy)return;
      busy=true;disableAdmin(true);$('#admin-status').textContent="იტვირთება…";
      try{
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(f);});
        const filePath=e.target.dataset.upload;
        setPath(draft,filePath,filePath.endsWith('.video')?data.replace(/^data:[^;]*;/,'data:video/mp4;'):data);
        const mediaPath=e.target.dataset.upload;if(mediaPath.endsWith('.music')||mediaPath.endsWith('.photo')){setPath(draft,mediaPath+'Source','');}
        $('#admin-status').className="status success";$('#admin-status').textContent="ფაილი მზად არის. შეინახე ცვლილებები.";
      }catch{$('#admin-status').textContent="ფაილის წაკითხვა ვერ მოხერხდა.";}
      finally{busy=false;disableAdmin(false);}
    }));
    $('#remove-video')?.addEventListener('click',()=>{draft.chapters[adminTab-1].video='';renderAdmin();});
    $('#admin-save').addEventListener('click',saveAdmin);
    $('#admin-export').addEventListener('click',exportAdmin);
    $('#admin-reset').addEventListener('click',resetProgress);
  }
  function disableAdmin(disabled){$$('.admin button,.admin input,.admin textarea').forEach(e=>e.disabled=disabled);}
  function checkDraft(){
    if(!draft.title.trim()||!draft.intro.trim()||!draft.finalLetter.trim())return "შეავსე სათაური, შესავალი და ფინალური წერილი.";
    for(const [i,c] of draft.chapters.entries()){
      if(!c.title.trim()||!c.location.trim()||!c.letter.trim()||!c.textHint.trim()||!c.music||!c.photo)return "თავი "+romans[i]+": შეავსე საჭირო ველები და ფაილები.";
      if(c.questions.some(q=>!q.prompt.trim()||!q.code.trim()||!q.answers.length))return "თავი "+romans[i]+": ყველა Python-ის გამოცანას სჭირდება კოდი და პასუხი.";
    }
    return "";
  }
  async function saveAdmin(){
    const err=checkDraft(),status=$('#admin-status');if(err){status.className="status";status.textContent=err;return;}
    busy=true;disableAdmin(true);
    try{
      await storeConfig(draft);config=JSON.parse(JSON.stringify(draft));stopCue();setBgSrc();render();resumeBackground();
      status.className="status success";status.textContent="ცვლილებები შენახულია ამ მოწყობილობაზე.";
    }catch(e){
      config=JSON.parse(JSON.stringify(draft));stopCue();setBgSrc();render();resumeBackground();
      status.className="status";status.textContent="ბრაუზერმა მუდმივი შენახვა ვერ შეძლო. ცვლილებები ამ სესიაში ჩანს; ჩამოტვირთე განახლებული HTML.";
    }finally{busy=false;disableAdmin(false);}
  }
  function exportAdmin(){
    const err=checkDraft(), status=$('#admin-status');if(err){status.className="status";status.textContent=err;return;}
    const exported=JSON.parse(JSON.stringify(draft));
    exported.editionId="chronicle-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
    const clone=document.documentElement.cloneNode(true);
    clone.querySelector('#config-data').textContent=safeJson(exported);
    ['#app','#sky','#modal-root','#toast'].forEach(s=>clone.querySelector(s).innerHTML="");
    clone.querySelector('#app').removeAttribute("inert");clone.querySelector('.topbar').removeAttribute("inert");
    clone.querySelector('body').removeAttribute("style");clone.querySelector('#toast').setAttribute("hidden","");
    clone.querySelector('#bg-toggle').setAttribute("aria-pressed","false");clone.querySelector('#bg-label').textContent="მუსიკა გამორთულია";clone.querySelector('#bg-symbol').textContent="♪";
    clone.querySelector('#volume').setAttribute("value","32");
    clone.querySelector('#background-audio').removeAttribute("src");clone.querySelector('#clue-audio').removeAttribute("src");
    const html='<!doctype html>\n'+clone.outerHTML;
    const blob=new Blob([html],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='knight_chronicles_custom.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),8000);
    status.className="status success";status.textContent="განახლებული HTML მზად არის ჩამოსატვირთად. სხვა მოწყობილობაზე გახსენი ეს ფაილი.";
  }
  function resetProgress(){
    if(!window.confirm("დარწმუნებული ხარ? ყველა გახსნილი მინიშნება, წერილი და თავის პროგრესი წაიშლება. შინაარსი არ შეიცვლება."))return;
    state=fresh();viewIndex=0;activePuzzle=null;explicitSound=false;stopCue();bg.pause();persist();updateSoundUI();render(true);
    $('#admin-status').className="status success";$('#admin-status').textContent="თამაშის პროგრესი განულებულია.";
  }
  async function init(){
    stars();updateSoundUI();
    const saved=await getConfig();
    if(saved&&Array.isArray(saved.chapters)&&saved.chapters.length===embedded.chapters.length)config=saved;
    viewIndex=state.finished?config.chapters.length:state.current;
    setBgSrc();bg.volume=state.volume/100;render();
    if(!storageAvailable)toast("ამ ბრაუზერში პროგრესის შენახვა შეიძლება შეზღუდული იყოს.");
    // Browser autoplay policy: use the next actual gesture when restoring a sound-enabled session.
    document.addEventListener("pointerdown",()=>{if(state.bgEnabled&&cue.paused&&video.paused&&bg.paused)resumeBackground();},{once:true});
    if(location.hash==="#organizer")organizerPin();
  }
  init().catch(e=>{console.error(e);app.innerHTML='<div class="parchment letter"><h2>ქრონიკების გახსნა ვერ მოხერხდა</h2><p>გთხოვ, ხელახლა გახსენი HTML ფაილი სრულ ბრაუზერში.</p></div>';});
})();
