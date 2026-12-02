(() => {
  'use strict';
  const Sky=window.Sky;
  const labels={campaign:'主线航线',tower:'星穹高塔',boss:'天城首领',arena:'星环演武'};
  const shortName=name=>name.split(' · ')[0];
  const pretty=n=>Number(n).toLocaleString('zh-CN');
  const amountPrefix={damage:'−',heal:'+',shield:'盾 +' };
  const combatLabels={counter:'反击',assist:'协战',burnDetonation:'引爆',curseExplosion:'诅咒引爆',
    healingOverflow:'溢疗成盾',executeChase:'追击',execute:'斩杀',
    healDew:'甘露',cleanseBonus:'净化回春',lifesteal:'吸血',miniShot:'微缩星弹',
    frostShatter:'寒星碎裂',frostSplash:'冰伤溅射',shieldBreak:'碎盾回生',
    undying:'免死庇护',lastStand:'圣翼庇护',lastStandShield:'圣翼护盾'};
  const shortCutMs=850, cinematicRates=[1,3/1.9,3/1.25], ultimateHitDelay=80;
  const cutPalette={ink:'#c18aff',ice:'#8fefff',water:'#69ebcd',light:'#ffdf87',
    gear:'#ffae61',blood:'#ff698f',thunder:'#75bfff',fire:'#ff8449'};
  const cutDustRate=12, cutDustLife=1.2, cutChargeEnd=.65, cutFinaleStart=.92;
  const cgHitstopBudget=1100, finalHitReserve=125, minCgBeatHold=55;
  const openingMs=2200, openingSweepAt=2100, openingSweepMs=220, openingBannerMs=420;
  const openingPhases=[[300,'scrim'],[900,'arrays'],[1400,'buffs'],[1900,'pillars'],[2100,'pulse'],[openingMs,'sweep']];
  const openingBuffs={ink:['攻势','#dec6ff'],ice:['星辉','#b4ecff'],water:['灵泉','#a7ffde'],
    light:['护佑','#ffe4a4'],gear:['战备','#ffd6a1'],blood:['攻势','#ffc0d6'],thunder:['雷鸣','#c5d4ff'],fire:['焰势','#ffbd99']};
  const unitProgress=value=>Math.max(0,Math.min(1,value));
  const soften=value=>value*value*(3-2*value);
  let current;

  function control(action,label) {
    return '<button type="button" data-battle="'+action+'">'+label+'</button>';
  }
  function card(u) {
    const h=Sky.D.hero(u.heroId);
    return '<button class="battle-card" type="button" data-cast="'+u.slot+'"><span class="battle-badge">'+
      Sky.ui.frame(h.id)+'<span class="battle-star" aria-hidden="true">✦</span>'+
      '<span class="badge-hp meter cyan" aria-hidden="true"><i></i></span>'+
      '<span class="badge-rage meter gold" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span></button>';
  }
  function refreshUI(s) {
    const allies=s.battle.units.filter(u=>u.side==='ally');
    const settled=s.phase==='result';
    allies.forEach((u,i)=>{
      const button=s.cards[i], display=s.scene.byKey[u.key];
      const hp=display.hp, rage=s.rage[u.key], queued=s.queued.has(u.slot);
      const acting=s.action?.actor===u.key && ['motion','cutin'].includes(s.phase);
      const frozen=!!display.status?.freeze;
      const conditions=[['undying','免死庇护'],['stealth','潜影'],['moonGrace','月华免控']]
        .filter(([id])=>display.status?.[id]).map(([,name])=>name);
      const stamp=[hp,rage,s.auto,queued,acting,frozen,settled,conditions.join('、')].join('/');
      if(button.dataset.state===stamp) return;
      button.dataset.state=stamp;
      const charged=hp>0 && rage===100, canCast=charged && !frozen && !settled;
      button.disabled=s.auto || !canCast;
      button.classList.toggle('is-charged',charged);
      button.classList.toggle('is-frozen',frozen);
      button.classList.toggle('ready',canCast && !s.auto);
      button.classList.toggle('lost',hp<=0);
      button.classList.toggle('acting',acting && hp>0);
      button.querySelector('.badge-hp i').style.width=(100*hp/u.maxHp)+'%';
      button.querySelectorAll('.badge-rage i').forEach((pip,p)=>{
        const charge=Math.max(0,Math.min(1,rage/25-p));
        pip.style.setProperty('--charge',charge*100+'%');
        pip.classList.toggle('lit',charge===1);
      });
      const availability=hp<=0?'阵亡':settled?'战斗已结束':frozen?'冰冻中':queued?'必杀已排队':canCast?'可释放必杀':'必杀蓄能中';
      button.setAttribute('aria-label',[Sky.D.hero(u.heroId).name,'生命 '+hp+' / '+u.maxHp,
        '怒气 '+rage,availability,...conditions].join('，'));
      button.title=Sky.D.hero(u.heroId).name+' · '+availability;
    });
    s.round.textContent=String(s.battle.round).padStart(2,'0');
    s.autoButton.textContent=s.auto?'自动':'手动';
    s.autoButton.setAttribute('aria-pressed',String(s.auto));
    s.speedButton.textContent=s.speed+'×';
    s.speedButton.setAttribute('aria-label','切换倍速，当前 '+s.speed+' 倍');
  }
  function announceSkill(s,action) {
    if(action.kind==='stun')return;
    const side=s.scene.byKey[action.actor].side;
    const ribbon=s.ribbons[side];
    ribbon.textContent=action.kind==='ultimate'?s.hero.ult:action.kind==='passive'?(action.label || '阵营共鸣'):s.hero.basic;
    ribbon.dataset.kind=action.kind;
    ribbon.getAnimations().forEach(animation=>animation.cancel());
    const from=side==='ally'?-22:22;
    ribbon.animate([
      {offset:0,opacity:0,transform:'translateX('+from+'%)'},
      {offset:.12,opacity:1,transform:'translateX(0)'},
      {offset:.84,opacity:1,transform:'translateX(0)'},
      {offset:1,opacity:0,transform:'translateX('+(-from*.32)+'%)'}
    ],{duration:1250,easing:'linear'});
  }
  function sync(s) {
    s.scene.state(s.battle.units);
    for(const u of s.battle.units) s.rage[u.key]=u.rage;
    refreshUI(s);
  }
  function popup(s,n,hit,presentation,resisted) {
    const number=document.createElement('span');
    const critical=hit.crit && hit.amount>0;
    const part=presentation?.count && !presentation.collapsed && !presentation.support ? presentation : null;
    number.className='battle-float '+hit.kind+(resisted?' resist':'')+(critical?' critical':'')+
      (hit.periodic?' periodic':'');
    number.dataset.target=n.key;
    if(part){
      number.classList.add('cg-hit');
      number.classList.toggle('cg-final',part.targetFinisher);
      number.dataset.hitIndex=part.index;
      number.dataset.hitPart=part.part;
    }
    const caption=combatLabels[hit.effect] || (hit.periodic?'灼烧':critical?'暴击':part?.targetFinisher?(part.basic?'重击':'终结'):'');
    if(caption){
      const prefix=document.createElement('small');
      prefix.textContent=caption; number.append(prefix);
    }
    const value=document.createElement('b');
    value.textContent=resisted?'抵挡':hit.kind==='damage' && hit.amount===0?'0':amountPrefix[hit.kind]+pretty(hit.amount);
    value.dataset.value=value.textContent;
    number.append(value);
    const group=s.action.hits.filter(other=>other.target===hit.target);
    const index=group.indexOf(presentation?.collapsed?s.action.hits[presentation.index]:hit);
    if(group.length>1 || part?.parts>1)number.classList.add('combo-hit');
    s.numbers.append(number);
    const fan=part ? [0,-1,1,-.58,.58][part.part%5] : index-(group.length-1)/2;
    const life=part ? (part.targetFinisher?640:416)+(s.speed-1)*60 : 770;
    s.labels.push({node:number,key:n.key,start:s.hudClock,fan,life,dense:!!part,
      group:part?3:group.length,wide:part?!!critical:group.some(other=>other.crit),width:number.offsetWidth,height:number.offsetHeight});
  }
  function placeNumbers(s) {
    if(!s.labels.length)return;
    const {w,h}=s.scene;
    const flags=new Map(), obstacles=[];
    for(const n of s.scene.nodes){
      const point=s.scene.flagPoint(n.key);
      flags.set(n.key,point);
      if(n.hp>0)obstacles.push({left:point.x-w*.022,right:point.x+w*.022,top:point.y,bottom:point.y+h*.018});
    }
    obstacles.sort((a,b)=>b.top-a.top);
    for(const label of s.labels) {
      const age=s.hudClock-label.start;
      if(age>=label.life){label.node.remove();continue;}
      const anchor=flags.get(label.key);
      const t=age/label.life;
      const rise=label.dense?53:85, peak=label.dense?1.24:1.55;
      const zoom=age<rise?.4+(peak-.4)*(1-(1-age/rise)**2):1+(peak-1)*(Math.max(0,1-(age-rise)/155))**2;
      const half=label.width*zoom/2, height=label.height*zoom;
      const pitch=w*(label.dense?.057:label.wide?.126:.079);
      const margin=Math.min(w*.46,w*.025+pitch*label.group/2);
      const center=Math.max(margin,Math.min(w-margin,anchor.x));
      const x=Math.max(half+2,Math.min(w-half-2,center+label.fan*pitch*(1+.10*t)));
      let y=anchor.y-h*(.025+.014*Math.abs(label.fan)+t*(label.dense?.091:.063));
      // Lift over the current camera-projected gauges and preceding labels.
      // Earlier labels stay readable when a second target shares the same lane.
      for(const box of obstacles) {
        if(x+half>=box.left && x-half<=box.right && y>box.top-h*.007 && y-height<box.bottom)
          y=box.top-h*.007;
      }
      const box={left:x-half,right:x+half,top:y-height,bottom:y};
      const at=obstacles.findIndex(other=>other.top<box.top);
      obstacles.splice(at<0?obstacles.length:at,0,box);
      label.node.style.left=x+'px'; label.node.style.top=y+'px';
      label.node.style.transform='translate(-50%,-100%) scale('+zoom+')';
      label.node.style.opacity=String(Math.min(1,(1-t)/.27));
    }
    s.labels=s.labels.filter(label=>label.node.isConnected);
  }
  function posterImage(s,id) {
    if(!s.posters.has(id)){
      const image=new Image();
      image.decoding='async';
      image.src=Sky.art(id,'poster');
      image.decode().catch(()=>{});
      s.posters.set(id,image);
    }
    return s.posters.get(id);
  }
  const domainIn=180, domainHold=1450, domainOut=320;
  function prepareDomains(s) {
    if(!s.scene.hasCinema)return;
    for(const {heroId} of s.battle.units.filter(unit=>unit.side==='ally')){
      const src=Sky.art.domain(heroId);
      if(!src)continue;
      const image=new Image();
      image.alt=''; image.decoding='async'; image.src=src;
      const decoded=image.decode().then(()=>image,()=>null);
      s.domains.set(heroId,{image,decoded});
    }
  }
  function clearDomain(s) {
    const domain=s.domain;
    if(!domain)return;
    clearTimeout(domain.timer);
    domain.layer?.remove();
    s.domain=null;
  }
  function openDomain(s,id) {
    const entry=s.domains.get(id);
    if(!entry)return;
    clearDomain(s);
    const domain=s.domain={id,start:performance.now()};
    entry.decoded.then(image=>{
      if(!image || current!==s || domain!==s.domain || domain.exiting)return;
      const layer=domain.layer=document.createElement('div');
      layer.className='battle-domain'; layer.dataset.hero=id; layer.dataset.phase='active';
      layer.style.setProperty('--domain-in',domainIn+'ms');
      layer.style.setProperty('--domain-out',domainOut+'ms');
      layer.append(image);
      s.backdrop.append(layer);
    });
  }
  function endDomain(s,videoVfx) {
    const domain=s.domain;
    if(!domain || domain.timer)return;
    const hold=videoVfx ? 0 : Math.max(400,domainHold-(performance.now()-domain.start));
    domain.timer=setTimeout(()=>{
      domain.exiting=true;
      if(domain.layer)domain.layer.dataset.phase='fading';
      domain.timer=setTimeout(()=>clearDomain(s),domainOut);
    },hold);
  }
  function cutDustHash(n){
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return ((n^(n>>>16))>>>0)/0x100000000;
  }
  function mountCutCharge(element,heroId){
    const layer=document.createElement('div'), canvas=document.createElement('canvas');
    const type=Sky.D.hero(heroId)?.element;
    const color=Object.hasOwn(cutPalette,type)?cutPalette[type]:cutPalette.light;
    layer.className='battle-cut-charge';
    layer.setAttribute('aria-hidden','true');
    layer.style.setProperty('--cut-charge-color',color);
    layer.append(canvas);
    element.querySelector('.battle-cut-title').before(layer);
    const ctx=canvas.getContext('2d'), charge={layer,canvas,ctx,color,time:null,duration:null};
    const resize=()=>{
      const {clientWidth:width,clientHeight:height}=canvas;
      if(canvas.width===width && canvas.height===height)return;
      canvas.width=width;canvas.height=height;
      charge.time=null;
    };
    resize();
    charge.resize=new ResizeObserver(resize);
    charge.resize.observe(canvas);
    return charge;
  }
  function drawCutCharge(cut,time,duration,progress){
    const charge=cut.charge;
    if(charge.time===time && charge.duration===duration)return;
    charge.time=time;charge.duration=duration;
    const rise=unitProgress(progress/cutChargeEnd);
    charge.layer.style.setProperty('--cut-vignette',.6*(1-(1-rise)**2));
    charge.layer.style.setProperty('--cut-glow',.3-.15*Math.cos(time*2*Math.PI/.9));
    cut.element.style.setProperty('--cut-scale',cut.cropScale*(1+.02*progress));
    const {canvas,ctx,color}=charge, {width,height}=canvas;
    if(!ctx || !width || !height)return;
    ctx.clearRect(0,0,width,height);
    ctx.globalCompositeOperation='lighter';
    ctx.fillStyle=color;
    // Derive live particles from media time so dropped frames and speed changes
    // cannot add or lose emissions. The canvas only covers the rise distance.
    const first=Math.max(1,Math.ceil((time-cutDustLife)*cutDustRate));
    const last=Math.floor(Math.min(time,duration*cutChargeEnd)*cutDustRate);
    for(let index=first;index<=last;index++){
      const age=time-index/cutDustRate, seed=index*4;
      const speed=50+60*cutDustHash(seed+1), phase=2*Math.PI*cutDustHash(seed+2);
      const x=width*cutDustHash(seed+3)+8*Math.sin(age*5+phase);
      const radius=1+1.2*cutDustHash(seed+4);
      ctx.globalAlpha=.55*unitProgress((cutDustLife-age)/.4);
      ctx.beginPath();
      ctx.arc(x,height-age*speed,radius,0,2*Math.PI);
      ctx.fill();
    }
  }
  function mountCutFinale(cut,late,rate){
    const {element}=cut, layer=document.createElement('div');
    layer.className='battle-cut-finale';
    layer.setAttribute('aria-hidden','true');
    layer.style.setProperty('--cut-finale-color',cut.charge.color);
    // Account for the time between crossing the cue and sampling the frame.
    element.style.setProperty('--cut-finale-delay',(-late*1000/rate)+'ms');
    element.querySelector('.battle-cut-skip').before(layer);
    cut.finale=layer;
    element.dataset.finaleBurst='';
  }
  function clearCutFrame(cut){
    cut.frameVideo=cut.titleMotion=null;
    if(cut.charge){
      const {resize,canvas,layer}=cut.charge;
      resize.disconnect();
      canvas.width=canvas.height=0;
      layer.remove();
      cut.charge=null;
    }
    cut.finale?.remove();
    cut.finale=null;
    delete cut.element.dataset.finaleBurst;
    cut.element.style.removeProperty('--cut-finale-delay');
    cut.element.style.removeProperty('--cut-scale');
    delete cut.element.dataset.titlePlaying;
    delete cut.element.dataset.titleRetreat;
    cut.element.style.removeProperty('--cut-rate');
  }
  function updateCutFrame(s){
    const cut=s.cutin, video=cut?.frameVideo;
    if(s.powerSave || !video)return;
    const {currentTime,duration,playbackRate}=video;
    if(!Number.isFinite(currentTime))return;
    const effectiveDuration=Math.min(duration,cut.endSec ?? Infinity);
    if(!Number.isFinite(effectiveDuration) || effectiveDuration<=0)return;
    const progress=unitProgress(currentTime/effectiveDuration);
    const motion=cut.titleMotion;
    if(motion){
      // Follow decoded media time even during a buffering pause.
      const elapsed=progress*duration*1000/playbackRate;
      for(const animation of motion.animations)animation.currentTime=Math.min(elapsed,motion.end);
      if(elapsed>=motion.end)cut.titleMotion=null;
    }
    if(!cut.element.hasAttribute('data-title-retreat') && progress>=.5)cut.element.dataset.titleRetreat='';
    drawCutCharge(cut,currentTime,effectiveDuration,progress);
    if(progress>=cutFinaleStart && !cut.finale)mountCutFinale(cut,currentTime-effectiveDuration*cutFinaleStart,playbackRate);
    if(cut.endSec && currentTime>=cut.endSec)cut.complete();
  }
  function showCutin(s) {
    const image=posterImage(s,s.hero.id);
    const hero=s.hero, element=document.createElement('div');
    const media=s.videos.get(hero.id), anim=Sky.chibiAnim?.[hero.id];
    const form=s.scene.byKey[s.action.actor].form;
    const config=form==='awakened' ? anim?.awakened?.ultVideo : anim?.ultVideo;
    const custom=media?.custom.get(config?.src);
    element.className='battle-cutin';
    element.dataset.hero=hero.id;
    const poster=image.src, hasPoster=image.complete && image.naturalWidth>0;
    if(hasPoster)element.classList.add('has-poster');
    element.style.setProperty('--cut-image','url("'+poster+'")');
    element.innerHTML='<div class="battle-cut-content"><div class="battle-cut-image"></div><div class="battle-cut-streak"></div>'+
      '<div class="battle-cut-title"><span>'+hero.faction+'　/　'+hero.name+'</span><strong>'+hero.ult+'</strong></div></div>'+
      '<button class="battle-cut-skip" type="button" aria-label="跳过必杀演出"><span>跳过演出 <i aria-hidden="true">››</i></span></button>';
    const events=new AbortController();
    const cut=s.cutin={element,events,started:performance.now()}, target=element.querySelector('.battle-cut-image');
    s.phase='cutin'; s.cutins++;
    s.root.append(element);
    const active=()=>current===s && s.cutin===cut;
    const complete=cut.complete=()=>{
      if(!active())return;
      clearCutin(s);
      if(s.scene.hasCinema)openDomain(s,hero.id);
      startImpact(s);
      const {actor,hits}=s.action, {byKey}=s.scene;
      const actorNode=byKey[actor];
      const target=s.countKind==='damage' && actorNode ? [hits[s.primaryHits[0]]?.target,s.contact].find(key=>
        byKey[key] && byKey[key].side!==actorNode.side) : undefined;
      s.scene.returnPulse?.(actor,target);
    };
    element.querySelector('.battle-cut-skip').addEventListener('click',complete,{once:true});
    document.addEventListener('click',event=>{
      if(event.target===document.body || event.target===document.documentElement)complete();
    },{signal:events.signal});
    function useShortCut(){
      if(!active())return;
      Sky.audio.duck(false);
      clearTimeout(cut.timer);
      clearTimeout(cut.startup);
      cut.video?.rewind();
      cut.video=null;
      clearCutFrame(cut);
      const remaining=shortCutMs-(performance.now()-cut.started);
      if(remaining<=0){complete();return;}
      element.dataset.media='poster';
      Sky.ui.cinematic(hasPoster?poster:null);
      if(media && !media.lobby)media.lobby=Sky.posterVideo.preload(hero.id);
      if(media?.lobby?.ready){
        cut.video=media.lobby;
        element.dataset.media='lobby';
        cut.video.play(target,{onError:()=>{if(active())element.dataset.media='poster';}});
      }
      cut.timer=setTimeout(complete,remaining);
    }
    // The original poster is visible while playback starts. Bound both the
    // wait for the first decoded frame and the total cinematic time.
    const rate=cinematicRates[s.speed-1];
    const voice=Sky.audio.voiceVolume();
    function playUltimate(clip,settings,fallback){
      if(!clip || clip.failed){fallback();return;}
      Sky.ui.cinematic(poster,true);
      element.style.setProperty('--cut-rate',rate);
      element.dataset.media='ultimate';
      cut.endSec=settings?.endSec;
      cut.cropScale=Math.max(1,settings?.cropScale ?? 1);
      element.style.setProperty('--cut-scale',cut.cropScale);
      cut.video=clip;
      const playing=()=>active() && cut.video===clip;
      const fail=()=>{
        if(!playing())return;
        clearTimeout(cut.startup);
        clearTimeout(cut.timer);
        cut.timer=undefined;
        clip.rewind();
        cut.video=null;
        clearCutFrame(cut);
        Sky.audio.duck(false);
        fallback();
      };
      cut.startup=setTimeout(fail,550);
      clip.play(target,{
        audible:voice>0 && navigator.userActivation?.hasBeenActive!==false,
        volume:voice,
        rate:()=>rate,
        endSec:cut.endSec,
        onFrame:video=>{
          if(!playing())return;
          clearTimeout(cut.startup);
          Sky.audio.duck(!video.muted && video.volume>0);
          if(cut.timer===undefined) {
            const limit=Math.min(video.duration,cut.endSec ?? Infinity);
            const remaining=Number.isFinite(limit) ? limit-video.currentTime : 3;
            let lastTime=video.currentTime;
            function checkProgress(){
              if(!playing())return;
              if(video.currentTime<=lastTime){fail();return;}
              lastTime=video.currentTime;
              cut.timer=setTimeout(checkProgress,850);
            }
            cut.timer=setTimeout(checkProgress,Math.max(0,remaining)*1000/rate+300);
          }
          if(!cut.frameVideo){
            cut.frameVideo=video;
            cut.charge=mountCutCharge(element,hero.id);
            element.dataset.titlePlaying='';
            const animations=element.querySelector('.battle-cut-title').getAnimations({subtree:true});
            cut.titleMotion={animations,end:Math.max(0,...animations.map(animation=>animation.effect.getComputedTiming().endTime))};
            updateCutFrame(s);
          }
        },
        onEnd:()=>{if(playing())complete();},
        onError:fail
      });
    }
    function useRegularCut(){
      if(media)media.ultimate ??= Sky.posterVideo.preload(hero.id,'ultimate');
      playUltimate(media?.ultimate,null,useShortCut);
    }
    playUltimate(custom,config,useRegularCut);
  }
  function clearCutin(s){
    const cut=s.cutin;
    if(!cut)return;
    s.cutin=null;
    Sky.audio.duck(false);
    cut.events.abort();
    clearTimeout(cut.timer);
    clearTimeout(cut.startup);
    cut.video?.rewind();
    clearCutFrame(cut);
    cut.element.remove();
    Sky.ui.cinematic(null);
  }
  function releaseVideos(s){
    clearCutin(s);
    clearDomain(s);
    for(const {ultimate,lobby,custom} of s.videos.values()){
      ultimate?.release();
      lobby?.release();
      for(const clip of custom.values())clip.release();
    }
    s.videos.clear();
  }
  function hideTotal(s,linger=false) {
    s.totalFade?.cancel();
    if(!linger || s.total.hidden){s.total.hidden=true;return;}
    s.totalFade=s.total.animate([
      {opacity:1,translate:'-50% 0'},
      {opacity:0,translate:'-50% -14px'}
    ],{delay:600,duration:220,fill:'forwards',easing:'ease-out'});
    s.totalFade.onfinish=()=>{s.total.hidden=true;};
  }
  function countImpact(s,hit,finisher,multihit) {
    if(!s.hitsShown) {
      hideTotal(s);
      s.total.dataset.kind=s.countKind;
      s.total.querySelector('small').textContent={heal:'总治疗',shield:'总护盾',damage:'总伤害'}[s.countKind];
      s.total.hidden=false;
    }
    s.sum+=hit.amount;
    const value=s.total.querySelector('strong');
    value.dataset.value=value.textContent=pretty(s.sum);
    s.hitsShown++;
    s.total.querySelector('.battle-hits').textContent=s.countKind==='damage'?
      s.hitsShown+(s.hitsShown===1?' HIT':' HITS'):s.hitsShown+' 次施加';
    if(!s.powerSave){
      value.getAnimations().forEach(animation=>animation.cancel());
      const first=s.hitsShown===1;
      const pulse=first?[{scale:'1.35'},{scale:'1'}]:
        [{scale:'1'},{scale:finisher?'1.32':'1.18',offset:.32},{scale:'1'}];
      value.animate(pulse,{duration:multihit && !finisher?120:220,easing:'cubic-bezier(.2,.8,.25,1)'});
    }
    s.totalUpdates++;
  }
  function showHit(s,hit,index,due,now,meta,count) {
    const a=s.action,n=s.scene.byKey[hit.target];
    const source=s.scene.byKey[hit.source];
    const element=hit.periodic?'fire':source?Sky.D.hero(source.heroId).element:s.hero.element;
    // A displayed slice can round to zero even when its engine hit dealt damage.
    const resisted=hit.kind==='damage' && !hit.amount && !a.hits[index].amount &&
      (meta.basicBeat ? meta.blocked : n.shield>hit.shield);
    if(meta.basicCompanion)s.scene.applyHitState(hit);
    else s.scene.hit(a.actor,hit,element,a.kind==='ultimate',now,s.effectClock,index,due,meta);
    if(hit.kind!=='state' && !meta.presentation?.stateOnly &&
      (!meta.presentation?.support || hit.amount>0 || hit.kind==='damage'))popup(s,n,hit,meta.presentation,resisted);
    if(hit.rage!==undefined)s.rage[hit.target]=hit.rage;
    if(hit.kind==='damage' && n.side==='ally' && !s.powerSave) {
      const button=s.cards[n.slot];
      button.classList.add('taking-hit');
      const badge=button.querySelector('.battle-badge');
      button.hitFlash?.cancel();
      button.hitFlash=badge.animate([
        {translate:'0',filter:'drop-shadow(0 0 4px #ff3e52)'},
        {translate:'3% 0',offset:.22},{translate:'-3% 0',offset:.5},{translate:'0',filter:'none'}
      ],{duration:(meta.emphasis ?? meta.presentation?.emphasis)==='light'?110:180});
      button.hitFlash.onfinish=()=>button.classList.remove('taking-hit');
    }
    if(count)countImpact(s,hit,meta.finisher,!!meta.presentation);
    if(hit.kind==='damage'){
      const heavy=hit.amount>0 && (hit.crit || meta.basicFinisher && meta.emphasis==='heavy');
      Sky.sound(resisted?'shield':heavy?'crit':'hit');
    }
    else if(hit.kind!=='state' && hit.amount>0)Sky.sound(hit.kind);
    refreshUI(s);
  }
  function flushPresentation(s,now,visible) {
    const playback=s.presentation;
    if(!playback || !s.impactPlan?.presentation)return;
    // The engine completed this action before playback. Reconcile only its visual state.
    const {committed,amounts}=playback;
    for(const [index,original] of s.action.hits.entries()){
      if(committed.has(index))continue;
      committed.add(index);
      if(!visible){
        s.scene.applyHitState(original);
        continue;
      }
      const amount=original.amount-(amounts.get(index) || 0);
      const hit=amount===original.amount?original:{...original,amount};
      const count=amount>0 && s.primaryHits.includes(index) && !original.periodic;
      const finisher=count && index===s.primaryHits.at(-1);
      const presentation={index,commit:true,collapsed:true,emphasis:'settle',support:s.impactPlan.presentation.support};
      showHit(s,hit,index,s.elapsed,now,{finisher,presentation},count);
    }
  }
  function finishImpact(s) {
    const {actor,kind}=s.action, ultimate=kind==='ultimate';
    stopAttackClip(s);
    s.scene.resetMotion(); s.root.classList.remove('spotlight');
    s.phase='ready'; s.duration=ultimate?185:75; s.elapsed=0;
    if((ultimate || s.basicCombo) && s.hitsShown)hideTotal(s,true);
    if(ultimate && s.scene.byKey[actor].side==='ally')endDomain(s,s.impactPlan?.videoVfx || s.impactPlan?.partsVfx);
    s.basicCombo=s.presentation=null;
    sync(s);
    const node=s.scene.byKey[actor];
    if(ultimate && node.form!=='awakened' && Sky.chibiAnim?.[node.heroId]?.awakened?.trigger==='firstUltimate')
      s.scene.setForm(actor,'awakened');
  }
  function prepareBasicCombo(s,index) {
    const {actor,hits}=s.action;
    const original=hits[index];
    const beats=s.scene.basicAttack(actor)?.beats;
    if(!original || !(beats?.length>=2))return null;
    const weight=beats.reduce((sum,beat)=>sum+beat.share,0);
    const shieldLost=Math.max(0,s.scene.byKey[original.target].shield-original.shield);
    const events=[],companions=[];
    for(const [index,hit] of hits.entries()){
      if(hit.timing==='before')events.push({hit,index,due:0});
      else if(hit!==original)companions.push({hit,index});
    }
    let paid=0,share=0;
    beats.forEach((beat,part)=>{
      const finisher=part===beats.length-1;
      const amount=finisher ? original.amount-paid : Math.floor(original.amount*beat.share/weight);
      paid+=amount;
      share+=beat.share/weight;
      // Intermediate snapshots only move the two displayed damage gauges.
      const hit=finisher ? {...original,amount} : {kind:'damage',target:original.target,source:original.source,amount,
        hp:original.hp+original.amount-paid,shield:original.shield+shieldLost-Math.floor(shieldLost*share)};
      const presentation={basic:true,index,part,parts:beats.length,count:true,targetFinisher:finisher};
      events.push({hit,index,due:s.duration*beat.at,meta:{basicBeat:true,basicFinisher:finisher,finisher,
        beat:part+1,beats:beats.length,emphasis:beat.emphasis,blocked:shieldLost>0,presentation}});
    });
    return {events,companions};
  }
  function settleBasicCombo(s) {
    s.scene.hitstopRemaining=0;
    s.carry=0;
    finishImpact(s);
    hideTotal(s);
  }
  function preparePresentation(plan) {
    if(!plan?.presentation)return null;
    // A staggered target wave shares one pause while each target reacts on its own cue.
    const holdOwners=new Map();
    for(const event of plan.presentation.events){
      if(event.beatAt===undefined || !event.count || event.support)continue;
      const priority=event.finisher?3:event.hit.crit?2:event.emphasis==='accent'?1:0;
      const previous=holdOwners.get(event.beatAt);
      if(!previous || priority>previous.priority)holdOwners.set(event.beatAt,{event,priority});
    }
    const beatsLeft=[...holdOwners.values()].filter(({event})=>!event.finisher).length;
    return {cursor:0,amounts:new Map(),committed:new Set(),holdOwners,holdUsed:0,beatsLeft};
  }
  function syncMediaHold(s,now) {
    if(s.impactPlan?.videoVfx){
      s.scene.vfx?.setVideoHeld(s.scene.hitstopRemaining>0,now,s.speed);
    }
  }
  function advancePartsTime(s,available){
    const playback=s.presentation;
    const elapsed=Math.min(s.duration,s.elapsed+available+(playback.partCarry ?? 0));
    const next=s.impactPlan.presentation.events[playback.cursor]?.due ?? Infinity;
    const reached=Math.min(elapsed,Math.max(s.elapsed,next));
    playback.partCarry=elapsed-reached;
    return reached;
  }
  function advancePresentation(s,mediaTime,available,now) {
    const {events,interrupted}=s.impactPlan.presentation,playback=s.presentation;
    s.effectClock+=available;
    if(interrupted){
      if(!playback.collapsed){
        flushPresentation(s,now,true);
        playback.collapsed=true;
        s.duration=s.elapsed+460;
        s.scene.moveUltimate(s.elapsed,s.duration,s.effectClock);
      }
      s.elapsed+=available;
      s.scene.moveUltimate(s.elapsed,s.duration,s.effectClock);
    }else if(mediaTime!==null){
      s.elapsed=Math.max(s.elapsed,mediaTime);
      s.scene.moveUltimate(s.elapsed,s.duration,s.effectClock);
      while(playback.cursor<events.length && events[playback.cursor].due<=s.elapsed+.000001){
        const event=events[playback.cursor];
        const owner=playback.holdOwners.get(event.beatAt)?.event;
        // A decoded frame can cover several nearby beats. Give each owner its own pause.
        if(owner===event && s.scene.hitstopRemaining>0)break;
        playback.cursor++;
        const {hit,index,due,commit,count,finisher,part=0,parts=1}=event;
        if(!event.stateOnly && hit.amount>0)playback.amounts.set(index,(playback.amounts.get(index) || 0)+hit.amount);
        if(commit)playback.committed.add(index);
        const shieldBreak=hit.kind==='damage' && hit.shield===0 && s.scene.byKey[hit.target].shield>0;
        const sharedBeat=!!owner && owner!==event && !shieldBreak;
        const before=s.scene.hitstopRemaining;
        // Reflections and early heavy hits can only spend what later beats do not need.
        if(owner===event && !finisher)playback.beatsLeft--;
        const reserve=finisher?0:finalHitReserve+playback.beatsLeft*minCgBeatHold;
        const holdLimit=Math.max(0,cgHitstopBudget-playback.holdUsed-reserve);
        showHit(s,hit,index,due,now,{finisher,beat:part+1,beats:parts,presentation:event,sharedBeat,holdLimit},count);
        playback.holdUsed+=s.scene.hitstopRemaining-before;
      }
      syncMediaHold(s,now);
    }
    if(s.impactPlan.partsVfx)s.scene.vfx?.setPartsElapsed(s.elapsed);
    if(s.elapsed>=s.duration && !s.scene.hitstopRemaining)finishImpact(s);
  }
  function clipRate(s,audio){
    return Math.max(.75,Math.min(2.8,audio.durationMs/s.duration*s.speed));
  }
  function playAttackClip(s,action){
    const audio=s.scene.basicAttack(action.actor)?.audio;
    if(!audio?.src)return;
    const fallback=()=>{
      if(current===s && s.action===action && s.phase==='motion')Sky.sound(s.scene.attackSound(action.actor));
    };
    s.attackCue=true;
    s.attackClip=Sky.audio.playClip?.(audio.src,{rate:clipRate(s,audio),onError:fallback});
    if(!s.attackClip)fallback();
  }
  function stopAttackClip(s){
    s.attackClip?.stop();
    s.attackClip=null;
  }
  function startImpact(s) {
    s.phase='motion'; s.elapsed=0; s.hitIndex=0; s.sum=0; s.hitsShown=0;
    s.attackCue=false;
    const action=s.action, ultimate=action.kind==='ultimate',hits=action.hits;
    const tail=Math.max(0,hits.length-1)*36;
    const basicDuration=action.kind==='basic' ? s.scene.basicDuration(action.actor) : undefined;
    const contactIndex=hits.findIndex(hit=>hit.kind==='damage' && !hit.auxiliary && !hit.periodic);
    s.duration=ultimate?610+tail*3:action.kind==='stun' || action.kind==='passive'?230+tail:
      basicDuration ?? Math.max(430,350+tail);
    s.firstHit=ultimate?ultimateHitDelay:action.kind==='passive'?60:action.kind==='stun'?100:
      s.scene.basicHitTime(action.actor)-(basicDuration ? Math.max(0,contactIndex)*36 : 0);
    s.contact=hits[contactIndex]?.target;
    s.basicCombo=action.kind==='basic' ? prepareBasicCombo(s,contactIndex) : null;
    if(s.basicCombo){
      s.firstHit=s.basicCombo.events.find(event=>event.meta).due;
      s.countKind='damage';
      hideTotal(s);
    }
    s.impactPlan=ultimate ? s.scene.planUltimate(action,s.effectClock,s.speed) : null;
    s.presentation=preparePresentation(s.impactPlan);
    if(s.impactPlan)s.duration=s.impactPlan.duration;
    s.scene.beginAction(action,s.effectClock,s.duration,s.firstHit);
    if(action.kind==='basic')playAttackClip(s,action);
    announceSkill(s,action);
    if(ultimate) {
      hideTotal(s);
      s.burstCount++;
      s.scene.focus=new Set([action.actor,...hits.map(h=>h.target)]);
      s.root.classList.add('spotlight');
      const actor=s.scene.byKey[action.actor];
      const direct=hits.find(hit=>!hit.periodic && !hit.auxiliary && hit.kind!=='state');
      s.countKind=direct?.kind ?? 'damage';
      s.primaryHits=hits.map((hit,index)=>!hit.periodic && !hit.auxiliary && hit.kind===s.countKind &&
        (hit.kind!=='damage'||actor.side!==s.scene.byKey[hit.target].side)?index:-1).filter(i=>i>=0);
      const targets=[...new Set(s.primaryHits.map(i=>s.scene.byKey[hits[i].target]))];
      if(targets.length){
        const x=targets.reduce((sum,target)=>sum+target.x,0)/targets.length;
        const y=targets.reduce((sum,target)=>sum+target.y,0)/targets.length;
        const stage=s.root.getBoundingClientRect(), backdrop=s.backdrop.getBoundingClientRect();
        const px=stage.left-backdrop.left+stage.width*(actor.x+x)/2;
        const py=stage.top-backdrop.top+stage.height*(actor.y+y-.22)/2;
        s.backdrop.style.setProperty('--spot-x',100*px/backdrop.width+'%');
        s.backdrop.style.setProperty('--spot-y',100*py/backdrop.height+'%');
      }
    }
    refreshUI(s);
  }
  function openingElement(parent,className,text) {
    const el=document.createElement('div');
    el.className='battle-opening-'+className;
    if(text)el.textContent=text;
    parent.append(el);
    return el;
  }
  function startOpening(s) {
    const layer=openingElement(s.root,'layer');
    layer.setAttribute('aria-hidden','true');
    const scrim=openingElement(layer,'scrim');
    const allies=s.battle.units.filter(unit=>unit.side==='ally' && unit.hp>0)
      .sort((a,b)=>s.scene.byKey[a.key].x-s.scene.byKey[b.key].x);
    const badges=allies.map((unit,index)=>{
      const hero=Sky.D.hero(unit.heroId);
      const [label,color]=hero.id==='h10'?['月华','#bfe0ff']:openingBuffs[hero.element] || openingBuffs.light;
      return {key:unit.key,label,color,start:900+45*index,el:null};
    });
    s.opening={active:true,elapsed:0,layer,scrim,badges,tailEpoch:null,sweep:null,banner:null};
  }
  function endOpening(s,completed=false) {
    const opening=s.opening;
    if(!opening)return;
    if(opening.active){
      opening.active=false;
      s.scene.setOpeningProgress(null,s.effectClock);
    }
    opening.scrim?.remove();
    opening.scrim=null;
    for(const badge of opening.badges)badge.el?.remove();
    opening.badges.length=0;
    if(completed){
      opening.elapsed=openingMs;
      opening.tailEpoch=s.hudClock-s.elapsed;
      return;
    }
    opening.layer?.remove();
    opening.layer=opening.sweep=opening.banner=null;
    opening.tailEpoch=null;
  }
  function drawOpening(s) {
    const opening=s.opening;
    if(!opening?.layer)return;
    const t=opening.active?opening.elapsed:s.hudClock-opening.tailEpoch;
    if(opening.active){
      const enter=1-(1-unitProgress(t/220))**3;
      opening.scrim.style.opacity=String(.35*enter*(1-soften(unitProgress((t-1900)/300))));
      for(const badge of opening.badges){
        const age=t-badge.start;
        if(age<0)continue;
        if(age>=320){badge.el?.remove();badge.el=null;continue;}
        const point=s.scene.flagPoint(badge.key),h=s.scene.h;
        if(!point || !h)continue;
        if(!badge.el){
          badge.el=openingElement(opening.layer,'buff',badge.label);
          badge.el.style.setProperty('--opening-buff-color',badge.color);
        }
        const p=unitProgress(age/155), arc=4*p*(1-p);
        const x=point.x-h*.044*(1-p),y=point.y+h*(.090*(1-p)-.030*p-.032*arc);
        badge.el.style.left=x+'px';
        badge.el.style.top=y+'px';
        badge.el.style.opacity=String(soften(unitProgress(age/45))*(1-soften(unitProgress((age-220)/100))));
        badge.el.style.scale=String(.74+.26*(1-(1-p)**2));
      }
    }

    const sweepAge=t-openingSweepAt;
    if(sweepAge<0)return;
    if(sweepAge>=openingBannerMs){
      endOpening(s);
      return;
    }
    if(sweepAge<openingSweepMs){
      opening.sweep ||= openingElement(opening.layer,'sweep');
      const p=sweepAge/openingSweepMs;
      opening.sweep.style.left=(-46+152*p)+'%';
      opening.sweep.style.opacity=String(Math.sin(Math.PI*p)**.65);
    }else{
      opening.sweep?.remove();
      opening.sweep=null;
    }
    opening.banner ||= openingElement(opening.layer,'banner','战斗开始');
    const show=1-(1-unitProgress(sweepAge/75))**3;
    opening.banner.style.opacity=String(show*(1-soften(unitProgress((sweepAge-175)/245))));
    opening.banner.style.scale=String(.90+.10*show);
  }
  function nextAction(s) {
    if(s.battle.done) {finish(s);return;}
    let action=null;
    if(!s.auto && s.queued.size) {
      const slot=s.queued.values().next().value;
      s.queued.delete(slot); action=Sky.Battle.cast(s.battle,slot);
    }
    if(!action) action=Sky.Battle.step(s.battle,s.auto);
    if(!action) {finish(s);return;}
    s.action=action;
    const unit=s.battle.units.find(u=>u.key===action.actor);
    s.hero=Sky.D.hero(unit.heroId);
    if(action.kind==='ultimate'){
      s.rage[unit.key]=0;
      s.scene.byKey[unit.key].rage=0;
    }
    s.round.textContent=String(action.round).padStart(2,'0');
    if(action.kind==='ultimate')Sky.sound('ult_start');
    if(action.kind==='ultimate' && unit.side==='ally') showCutin(s);
    else startImpact(s);
    refreshUI(s);
  }
  function advance(s,dt,now) {
    const scaled=dt*s.speed;
    s.hudClock+=scaled;
    const available=s.scene.advanceClock(scaled,dt);
    const combo=s.basicCombo, cue=combo?.events[s.hitIndex];
    if(cue?.meta && s.scene.byKey[cue.hit.target].hp<=0){
      settleBasicCombo(s);
      return;
    }
    let elapsed=available;
    if(s.phase==='motion'){
      // Pause at contact and resume before consuming the next decoded cue.
      // The render ticker still updates the target flash and impact motion.
      syncMediaHold(s,now);
      if(s.scene.hitstopRemaining>0)return;
    }
    const plan=s.phase==='motion' ? s.impactPlan : null;
    const mediaTime=plan?.videoVfx ? s.scene.videoElapsed(now,s.speed,s.elapsed,s.effectClock) :
      plan?.partsVfx ? advancePartsTime(s,available) : null;
    if(s.phase==='motion' && s.presentation){
      s.carry=0;
      if(s.impactPlan.presentation){advancePresentation(s,mediaTime,available,now);return;}
      s.presentation=null;
      s.duration=s.impactPlan.duration;
    }
    if(mediaTime!==null){
      elapsed=Math.max(0,mediaTime-s.elapsed);
      s.carry=0;
    }else if(available>0){
      elapsed+=s.carry; s.carry=0;
    }
    const a=s.action, ultimate=a?.kind==='ultimate';
    const pending=s.phase==='motion' ? (combo ? cue?.hit : a.hits[s.hitIndex]) : null;
    const due=pending ? (cue?.due ?? (pending.timing==='before'?0:
      s.impactPlan?.due[s.hitIndex] ?? s.firstHit+s.hitIndex*(ultimate?108:36))):Infinity;
    // Present each real contact before spending the rest of a slow frame.
    // Carried motion resumes only after the live feedback ticker releases hitstop.
    const reached=Number.isFinite(due) && elapsed+s.elapsed>=due-.000001;
    if(reached) {
      const toHit=Math.max(0,due-s.elapsed);
      if(mediaTime===null)s.carry+=Math.max(0,elapsed-toHit);
      elapsed=toHit;
    }
    s.effectClock+=mediaTime===null?elapsed:available;
    if(s.phase==='cutin'){updateCutFrame(s);return;}
    s.elapsed=reached?Math.max(s.elapsed,due):s.elapsed+elapsed;
    if(s.phase==='ready') {
      if(s.opening?.active){
        s.opening.elapsed=Math.min(openingMs,s.elapsed);
        if(s.elapsed>=openingMs)endOpening(s,true);
        else s.scene.setOpeningProgress(s.opening.elapsed);
      }
      if(s.elapsed>=s.duration) nextAction(s);
      return;
    }
    if(s.phase!=='motion') return;
    const progress=Math.min(1,s.elapsed/s.duration);
    if(ultimate)s.scene.moveUltimate(s.elapsed,s.duration,s.effectClock);
    if(s.contact)s.scene.elapsedAction(a.actor,s.contact,progress,a.kind==='basic',s.elapsed,s.speed);
    if(a.kind==='basic' && !s.attackCue && s.elapsed>=s.scene.basicWindupMs){
      s.attackCue=true;
      Sky.sound(s.scene.attackSound(a.actor));
    }
    if(reached && cue){
      showHit(s,cue.hit,cue.index,due,now,cue.meta || {},!!cue.meta);
      s.hitIndex++;
      if(cue.meta?.basicFinisher){
        for(const {hit,index} of combo.companions)showHit(s,hit,index,due,now,{basicCompanion:true},false);
        sync(s);
      }
    }else if(reached) {
      const hit=a.hits[s.hitIndex];
      const primary=ultimate?s.primaryHits.indexOf(s.hitIndex):-1;
      const beats=ultimate?Math.min(4,s.primaryHits.length):1;
      const beat=primary<0?0:Math.round(primary*(beats-1)/Math.max(1,s.primaryHits.length-1))+1;
      const finisher=ultimate && primary>=0 && primary===s.primaryHits.length-1;
      showHit(s,hit,s.hitIndex,due,now,{finisher,beat,beats},primary>=0);
      s.hitIndex++;
      syncMediaHold(s,now);
    }
    if(progress===1 && s.hitIndex>=(combo?.events.length ?? a.hits.length) && !s.scene.hitstopRemaining)finishImpact(s);
  }
  function loop(s,now) {
    if(current!==s || s.phase==='result') return;
    const period=1000/(s.powerSave?30:60);
    if(now+.25>=s.due) {
      const gap=now-s.last;
      s.last=now;
      // Keep the fractional remainder on panels running at e.g. 75 or 144 Hz.
      // After a suspended tab wakes up, discard deadlines already in the past.
      s.due+=Math.max(1,Math.floor((now+.25-s.due)/period)+1)*period;
      advance(s,Math.min(300,gap),now);
      if(s.phase!=='result') {
        s.scene.render(now,s.effectClock,s.speed);
        drawOpening(s);
        placeNumbers(s);
        if(s.scene.ready) {s.presentedFrames++; s.renderedMs+=gap;}
      }
    }
    if(s.phase!=='result') s.frame=requestAnimationFrame(t=>loop(s,t));
  }
  function lootItem(src,label,value,rarity) {
    return '<li><span class="battle-loot-icon"><img class="loot-art" src="'+src+'" alt=""><img class="loot-frame" src="assets/ui/frame_'+rarity.toLowerCase()+'.png" alt=""></span><span>'+
      label+'</span><strong>'+value+'</strong></li>';
  }
  function finish(s) {
    if(s.phase==='result') return;
    stopAttackClip(s);
    flushPresentation(s,performance.now(),false);
    s.basicCombo=null;
    s.phase='result';
    cancelAnimationFrame(s.frame);
    endOpening(s);
    Sky.Battle.finish(s.battle);
    s.queued.clear();
    s.scene.resetMotion(true); sync(s); s.scene.render(performance.now(),s.effectClock);
    releaseVideos(s); hideTotal(s); s.numbers.replaceChildren(); s.labels.length=0;
    s.root.classList.remove('spotlight');
    const loot=Sky.Save.settle(Sky.ui.state,s.battle);
    Sky.ui.save();
    const team=s.battle.units.filter(u=>u.side==='ally').sort((a,b)=>b.damage-a.damage || a.slot-b.slot);
    const damage=team.reduce((n,u)=>n+u.damage,0),max=Math.max(1,...team.flatMap(u=>[u.damage,u.healing]));
    const win=s.battle.win;
    const alive=team.filter(u=>u.hp>0).length;
    const stars=win ? 1+Number(alive>=4)+Number(alive===6) : 0;
    Sky.sound(win?'win':'lose');
    const report=team.map((u,i)=>{
      const h=Sky.D.hero(u.heroId);
      return '<div class="battle-contrib" data-hero="'+h.id+'" data-damage="'+u.damage+'">'+Sky.ui.frame(h.id)+'<b>'+shortName(h.name)+
        (i===0?'<img class="battle-mvp" src="'+Sky.art.emblem('mvp')+'" alt="最高伤害 MVP" title="最高伤害 MVP">':'')+'</b><div>'+
        Sky.ui.bar(u.damage/max*100,'gold')+Sky.ui.bar(u.healing/max*100,'cyan')+'</div><span>'+
        pretty(u.damage)+'<small>'+pretty(u.healing)+'</small></span></div>';
    }).join('');
    const drops=[];
    for(const [key,art,name,q] of [['diamonds','gem','星钻','UR'],['tickets','ticket','唤星券','SSR'],['weaponTickets','weapon_ticket','星兵券','SSR'],['coins','coin','星币','R'],['cores','core','共鸣晶核','SR']]) {
      if(loot[key]>0) drops.push(lootItem(Sky.art.item(art),name,'×'+pretty(loot[key]),q));
    }
    if(loot.gear) drops.push(lootItem(Sky.art.gear(loot.gear.slot,loot.gear.rarity),loot.gear.name,'×1',loot.gear.rarity));
    const recovery=!win && drops.length<=2 ? '<nav class="battle-recovery" aria-label="推荐提升"><b>推荐提升</b><div>'+
      control('resonate','共鸣升级')+control('gear','强化星装')+control('formation','调整编队')+'</div></nav>' : '';
    const spec=s.battle.spec, campaign=spec.kind==='campaign';
    const next=win && (campaign&&spec.id<10 || spec.kind==='tower'&&spec.id<30);
    const extra=spec.kind==='boss'?'最高纪录 '+pretty(Sky.ui.state.bossBest):spec.kind==='arena'?'累计胜场 '+Sky.ui.state.arenaWins:
      loot.first?'首次通关':'战斗结束';
    const panel=document.createElement('section');
    panel.className='battle-result'; panel.setAttribute('aria-label','战后结算');
    panel.dataset.outcome=win?'victory':'defeat';
    const assessment='<div class="battle-report-stars" data-stars="'+stars+'" aria-label="作战评星 '+stars+' / 3" title="胜利一星，至少四人存活两星，全员存活三星">'+
      [1,2,3].map(i=>'<img alt="" class="'+(i<=stars?'earned':'unearned')+'" src="'+Sky.art.emblem('star')+'">').join('')+'</div>';
    panel.innerHTML='<div class="battle-report"><div class="battle-report-heading"><img class="battle-medal" alt="" src="'+Sky.art.emblem(win?'victory':'defeat')+'"><div><span>'+labels[spec.kind]+'　/　'+s.battle.title+'</span>'+
      '<h2>'+(win?'作战胜利':'作战失利')+'</h2><p>'+extra+'　·　'+alive+' / 6 存活</p></div>'+assessment+'</div>'+
      '<div class="battle-report-columns"><div class="battle-stats"><h3>星灵贡献 <small>伤害 <em>／ 治疗</em></small></h3>'+report+
      '<p class="battle-cumulative">累计伤害 <b>'+pretty(damage)+'</b></p></div><div class="battle-drops"><h3>战利品 <small>已收入背包</small></h3><ul>'+drops.join('')+'</ul>'+recovery+
      '</div></div><div class="battle-report-actions">'+
      control('return',campaign?'返回航线':'返回试炼')+control('again','再战')+(next?control('next',campaign?'下一关':'下一层'):'')+'</div></div>';
    s.root.append(panel);
    s.root.classList.add('resolved');
  }
  function click(s,event) {
    const cast=event.target.closest('[data-cast]');
    if(cast && !s.auto && !cast.disabled && s.phase!=='result') {
      Sky.sound('tap');
      s.queued.add(Number(cast.dataset.cast)); refreshUI(s);
      if(s.phase==='ready'){
        s.elapsed=s.duration;
        if(s.opening?.active){
          endOpening(s);
          s.scene.render(performance.now(),s.effectClock,s.speed);
        }
      }
      return;
    }
    const key=event.target.closest('[data-battle]')?.dataset.battle;
    if(!key) return;
    Sky.sound(key==='return'?'back':'tap');
    if(key==='auto'||key==='speed') {
      if(s.phase==='result') return;
      if(key==='auto'){s.auto=!s.auto;s.queued.clear();}
      else{
        if(s.basicCombo)settleBasicCombo(s);
        s.speed=s.speed%3+1;
        if(s.attackClip)s.attackClip.setRate(clipRate(s,s.scene.basicAttack(s.action.actor).audio));
      }
      refreshUI(s); return;
    }
    if(key==='skip'){finish(s);return;}
    if(key==='resonate' || key==='gear' || key==='formation'){
      Sky.ui.go('roster',{rosterTab:key==='gear'?1:0,formation:key==='formation'});return;
    }
    const spec=s.battle.spec;
    if(key==='return') Sky.ui.go('campaign',{trials:spec.kind!=='campaign'});
    if(key==='again') Sky.ui.go('battle',{...spec});
    if(key==='next') Sky.ui.go('battle',{...spec,id:spec.id+1});
  }
  let preparing;
  function start(spec) {
    destroy();
    const ui=Sky.ui, battle=Sky.Battle.create(ui.state,spec);
    if(Sky.BattleScene){enter(battle);return;}
    const preparation=preparing={};
    ui.root.innerHTML='<section class="battle-preparing" aria-label="战台准备">'+
      '<p role="status">正在准备星盘战台</p><button type="button" data-battle-prepare-cancel>返回航线</button></section>';
    const pane=ui.root.firstElementChild;
    const back=pane.querySelector('button');
    if(battle.spec.kind!=='campaign')back.textContent='返回试炼';
    back.onclick=()=>ui.go('campaign',{trials:battle.spec.kind!=='campaign'});
    Sky.battleRenderer.load().then(()=>{
      if(preparing!==preparation)return;
      enter(battle);
      preparing=null;
    }).catch(error=>{
      if(preparing!==preparation)return;
      pane.querySelector('[role=status]').textContent=error.message;
      ui.root.replaceChildren(pane);
    });
  }
  function enter(battle) {
    const ui=Sky.ui;
    ui.root.innerHTML='<section class="battle-page" aria-label="六对六星盘战斗">'+
      '<div class="battle-stage"></div><div class="battle-numbers"></div>'+
      '<header class="battle-head"><div class="battle-round">回合 <strong>01</strong> / 20</div>'+
      '<h1 class="battle-title">'+battle.title+'</h1>'+
      '<nav aria-label="战斗控制">'+control('speed','1×')+control('auto','自动')+control('skip','跳过')+ui.audioButton()+'</nav></header>'+
      '<div class="battle-skill" data-side="ally"></div><div class="battle-skill" data-side="enemy"></div>'+
      '<div class="battle-total" hidden><small>总伤害</small><strong>0</strong><span class="battle-hits"></span></div>'+
      '<div class="battle-bottom">'+battle.units.filter(u=>u.side==='ally').map(card).join('')+'</div></section>';
    const root=ui.root.querySelector('.battle-page');
    const powerSave=ui.state.settings.powerSave;
    const backdrop=document.getElementById('bleed');
    const scene=new Sky.BattleScene(root.querySelector('.battle-stage'),battle.units,powerSave,backdrop.dataset.scene);
    const s={root,battle,scene,backdrop,powerSave,auto:true,speed:1,queued:new Set(),posters:new Map(),videos:new Map(),domains:new Map(),phase:'loading',elapsed:0,effectClock:0,hudClock:0,carry:0,labels:[],duration:powerSave?450:openingMs,opening:null,
      cards:[...root.querySelectorAll('.battle-card')],autoButton:root.querySelector('[data-battle="auto"]'),speedButton:root.querySelector('[data-battle="speed"]'),
      round:root.querySelector('.battle-round strong'),total:root.querySelector('.battle-total'),
      ribbons:Object.fromEntries([...root.querySelectorAll('.battle-skill')].map(el=>[el.dataset.side,el])),
      numbers:root.querySelector('.battle-numbers'),rage:{},cutins:0,burstCount:0,totalUpdates:0,presentedFrames:0,renderedMs:0};
    current=s;
    if(!powerSave)scene.setOpeningProgress(0);
    root.addEventListener('click',e=>click(s,e));
    sync(s);
    prepareDomains(s);
    for(const id of ui.state.formation){
      posterImage(s,id);
      if(powerSave)continue;
      const custom=new Map(), anim=Sky.chibiAnim?.[id];
      if(location.protocol!=='file:'){
        for(const config of [anim?.ultVideo,anim?.awakened?.ultVideo]){
          if(config?.src && !custom.has(config.src))
            custom.set(config.src,Sky.posterVideo.preload(id,'ultimate',config.src));
        }
      }
      const ultimate=custom.size ? null : Sky.posterVideo.preload(id,'ultimate');
      const lobby=custom.size || ultimate ? null : Sky.posterVideo.preload(id);
      if(custom.size || ultimate || lobby)s.videos.set(id,{custom,ultimate,lobby});
    }
    const ready=()=>{
      if(current!==s || s.phase==='result')return;
      s.phase='ready';
      if(!powerSave)startOpening(s);
      s.last=performance.now(); s.due=s.last+1000/(powerSave?30:60);
      scene.render(s.last);
      s.frame=requestAnimationFrame(t=>loop(s,t));
    };
    scene.load().then(ready,error=>{
      if(current!==s || s.phase==='result')return;
      ui.toast(error.message);
      ready();
    });
  }
  function destroy() {
    preparing=null;
    if(!current)return;
    endOpening(current);
    stopAttackClip(current);
    releaseVideos(current);
    hideTotal(current);
    cancelAnimationFrame(current.frame);
    current.scene.destroy();
    current=null;
  }
  function inspect() {
    if(!current)return preparing ? {ready:false,phase:'loading'} : null;
    const s=current, active=!!s.opening?.active, elapsed=s.opening?.elapsed ?? 0;
    const opening={active,elapsed,duration:s.powerSave?0:openingMs,
      phase:active ? openingPhases.find(([end])=>elapsed<end)?.[1] ?? 'done' : 'done'};
    return {...s.scene.inspect(),opening,phase:s.phase,round:s.battle.round,cutins:s.cutins,burstCount:s.burstCount,
      totalUpdates:s.totalUpdates,presentedFrames:s.presentedFrames,renderedMs:s.renderedMs,
      auto:s.auto,speed:s.speed,done:s.battle.done,win:s.battle.win,settled:s.battle.settled};
  }
  Sky.battlePage={start,destroy,inspect};
})();
