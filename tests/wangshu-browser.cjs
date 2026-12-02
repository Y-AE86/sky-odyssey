'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const formation=['h07','h01','h03','h04','h05','h06'];
const cues={base:[500,800,1100,1950],awakened:[320,720,1120,1480]};
const routeC='assets/chibi/anim/';
const mediaName=url=>new URL(url).pathname.split('/').at(-1);

function installProbe(){
  const key='a0',hero='h07',prototype=Sky.BattleScene.prototype;
  const {render,beginAction,hit,resetMotion,setForm,applyHitState}=prototype;
  const probe=window.wangshu={records:[],forms:[],cuts:[],audio:[],sounds:[],node:null,casts:0};
  let originals=null,insideHit=false;
  const unitState=n=>({hp:n.hp,shield:n.shield,rage:n.rage,status:{...n.status}});
  const unitPose=scene=>{
    const n=scene.byKey[key], pose=scene.inspectRig(n), atk=scene.basicAttack(key);
    return {form:n.form,texture:n.model?.key,animation:pose.animation,visualHeight:n.pose?.visualHeight,
      body:n.pose?.body,dx:n.dx,attack:atk ? {src:atk.src,audio:atk.audio,beats:atk.beats} : null};
  };
  const play=HTMLMediaElement.prototype.play, pause=HTMLMediaElement.prototype.pause;
  const wav=/\/h07(?:_awakened)?_atk\.wav$/;
  HTMLMediaElement.prototype.play=function(){
    if(wav.test(this.src)){
      const track={src:this.src,rate:this.playbackRate,volume:this.volume,pitch:this.preservesPitch,
        startedAt:performance.now(),stoppedAt:null,advanced:0,state:'starting'};
      probe.clip=this;
      probe.audio.push(track);
      this.addEventListener('ended',()=>{track.state='ended';},{once:true});
      const result=play.apply(this,arguments);
      result.then(()=>{track.state='playing';},()=>{track.state='failed';});
      return result;
    }
    return play.apply(this,arguments);
  };
  HTMLMediaElement.prototype.pause=function(){
    if(this===probe.clip){
      const track=probe.audio.at(-1);
      track.stoppedAt??=performance.now();
      track.advanced=Math.max(track.advanced,this.currentTime);
    }
    const cut=this.closest('.battle-cutin[data-hero="h07"]');
    if(cut && /\/ult_h07(?:_flow|_awakened)?\.mp4$/.test(this.src)){
      probe.cuts.push({src:this.src,ended:this.ended,seconds:this.currentTime,duration:this.duration,time:performance.now()});
    }
    return pause.apply(this,arguments);
  };
  const sound=Sky.sound;
  Sky.sound=function(name){
    if(probe.active?.kind==='basic')probe.sounds.push({id:probe.active.id,name});
    return sound.apply(this,arguments);
  };
  const step=Sky.Battle.step;
  // Charge the second manual cast once the second form has made a real basic attack.
  Sky.Battle.step=function(fight){
    if(probe.records.some(row=>row.kind==='basic' && row.form==='awakened' && row.finished) && !probe.recharged){
      fight.units.find(n=>n.key===key).rage=100;
      probe.recharged=true;
    }
    return step.apply(this,arguments);
  };
  prototype.beginAction=function(action,clock,duration){
    probe.active=null;
    originals=null;
    if(action.actor===key && ['basic','ultimate'].includes(action.kind)){
      const node=this.byKey[key];
      const target=this.byKey[action.hits.find(entry=>entry.kind==='damage' && !entry.auxiliary)?.target];
      const row={id:probe.records.length+1,kind:action.kind,form:node.form,duration,started:performance.now(),
        hits:structuredClone(action.hits),initial:Object.fromEntries(this.nodes.map(n=>[n.key,unitState(n)])),
        events:[],samples:[],parts:{},video:[],initialPose:unitPose(this),planType:this.ultimatePlan?.partsVfx ?? null,
        meleeReach:target ? target.x-node.x-.16 : null};
      probe.active=row;
      originals=action.hits;
      probe.records.push(row);
      if(action.kind==='ultimate')probe.casts++;
    }
    return beginAction.apply(this,arguments);
  };
  function recordHit(scene,entry,index,due,meta={}){
    const node=scene.byKey[entry.target];
    probe.active.events.push({entry:structuredClone(entry),index,due,beat:!!meta.basicBeat,
      count:meta.presentation?.count ?? false,commit:meta.presentation?.commit ?? null,
      state:unitState(node),camera:scene.hitstopRemaining});
  }
  prototype.hit=function(actor,entry,element,ultimate,clock,effectClock,index,due,meta){
    insideHit=true;
    try {
      const result=hit.apply(this,arguments);
      if(actor===key && probe.active)recordHit(this,entry,index,due,meta);
      return result;
    }finally{insideHit=false;}
  };
  prototype.applyHitState=function(entry){
    const result=applyHitState.apply(this,arguments);
    const index=originals?.indexOf(entry) ?? -1;
    if(probe.active && !insideHit && index>=0)recordHit(this,entry,index);
    return result;
  };
  prototype.resetMotion=function(clearEffects){
    if(probe.active && !clearEffects){
      probe.active.finished=performance.now();
      probe.active.final=Object.fromEntries(this.nodes.map(n=>[n.key,unitState(n)]));
      probe.active=null;
    }
    return resetMotion.apply(this,arguments);
  };
  prototype.setForm=function(actor,form){
    const result=setForm?.apply(this,arguments);
    if(actor===key)probe.forms.push({form:this.byKey[key].form,requested:form,time:performance.now(),
      ultimateComplete:probe.records.findLast(row=>row.kind==='ultimate')?.finished != null});
    return result;
  };
  prototype.render=function(now){
    const result=render.apply(this,arguments);
    if(!this.ready)return result;
    const node=this.byKey[key];
    if(node.heroId!==hero)return result;
    const row=probe.active;
    if(node.model?.state==='idle' && !node.reaction && node.pose?.visualHeight &&
        probe.node?.form!==node.form)probe.node=unitPose(this);
    if(row?.kind==='basic' && node.model?.state==='atk'){
      if(row.samples.length<120)row.samples.push(unitPose(this));
    }
    if(row?.kind==='ultimate'){
      const {partsFx,activeVideo}=this.vfx.inspect();
      if(activeVideo?.framesUploaded && activeVideo.playing){
        row.video.push({source:activeVideo.source,currentTime:activeVideo.currentTime,
          time:activeVideo.presentedMediaTime,alpha:activeVideo.alpha,now});
      }
      if(partsFx){
        for(const [i,layer] of partsFx.layers.entries()){
          if(layer.visible && layer.alpha>0){
            (row.parts[i] ||= []).push({...layer,elapsed:partsFx.elapsed,now});
          }
        }
      }
    }
    return result;
  };
}

function damageTargets(row){
  return [...new Set(row.hits.filter(hit=>hit.kind==='damage' && !hit.auxiliary &&
    !hit.periodic && hit.target.startsWith('e') && hit.amount>0).map(hit=>hit.target))];
}

function verifyLedger(row){
  for(const [index,expected] of row.hits.entries()){
    const events=row.events.filter(event=>event.index===index);
    assert(events.length>0,row.form+' '+row.kind+' engine event '+index+' ('+expected.kind+') reaches the scene');
    assert(events.every(event=>event.entry.target===expected.target),'events preserve their actual target');
    assert.equal(events.reduce((sum,event)=>sum+event.entry.amount,0),expected.amount,'displayed integers conserve the hit');
    const last=events.at(-1).state;
    assert.equal(last.hp,expected.hp,'ends on true HP');
    if(expected.shield!==undefined)assert.equal(last.shield,expected.shield,'ends on true shield');
    if(expected.rage!==undefined)assert.equal(last.rage,expected.rage,'ends on true rage');
    if(expected.status)assert.deepEqual(last.status,expected.status,'commits authoritative status');
  }
  return damageTargets(row).map(target=>({
    target,parts:row.events.filter(event=>event.count && event.entry.target===target).map(event=>event.entry.amount),
    total:row.hits.filter(hit=>hit.kind==='damage' && !hit.auxiliary && hit.target===target)
      .reduce((sum,hit)=>sum+hit.amount,0),final:row.final[target]
  }));
}

function verifyBasic(row,form){
  const source=routeC+(form==='base'?'h07_atk':'h07_awakened_atk');
  assert.equal(row.initialPose.attack.src,source+'.webp');
  assert.equal(row.initialPose.attack.audio.src,source+'.wav');
  assert.deepEqual(row.events.filter(event=>event.beat).map(event=>event.due),
    row.initialPose.attack.beats.map(beat=>beat.at*row.duration));
  assert(row.samples.length>=3,'renders multiple authored attack frames');
  assert(row.samples.every(sample=>sample.animation.source===source+'.webp'));
  assert(row.samples.some(sample=>Math.abs(sample.dx-row.meleeReach)<.001),
    form+' advances to the configured 0.16 stop offset, measured displacement '+row.meleeReach);
  return verifyLedger(row);
}

function verifyUltimate(row,form){
  const ledger=verifyLedger(row);
  for(const {target} of ledger){
    const hits=row.events.filter(event=>event.count && event.entry.target===target);
    assert.equal(hits.length,4,'each damage target receives four visual hits');
    assert.deepEqual(hits.map(hit=>hit.due),cues[form]);
    assert(hits.slice(0,-1).every(hit=>hit.entry.amount>0 && hit.commit===false));
    assert.equal(hits.at(-1).commit,true);
    assert.equal(hits.at(-1).entry.amount,Math.max(...hits.map(hit=>hit.entry.amount)));
  }
  return ledger;
}

function verifyParts(row){
  const sets=Object.values(row.parts);
  assert.equal(sets.length,4,'every choreography phase renders');
  const names=['h07_flame_slash.webp','h07_flame_slash.webp','h07_rift_core.webp','h07_flame_ring.webp'];
  for(const [i,frames] of sets.entries()){
    assert(frames.length>=4,'phase '+i+' renders multiple frames');
    assert(frames.every(frame=>frame.source.endsWith(names[i]) && frame.blendMode===1));
    assert(frames[0].elapsed<frames.at(-1).elapsed && frames.every(frame=>frame.elapsed>=frame.start && frame.elapsed<=frame.end));
  }
  assert(sets[0].every(frame=>frame.rotation<0 && frame.scaleY>0));
  assert(sets[1].every(frame=>frame.rotation>0 && frame.scaleY<0));
  const normal=sets[0].find(frame=>frame.elapsed>300 && frame.elapsed<450);
  const follow=sets[1].find(frame=>frame.elapsed>700 && frame.elapsed<850);
  assert(normal && follow,'each slash renders at its contact');
  const rift=sets[2], ring=sets[3];
  assert(Math.max(...rift.map(frame=>frame.scaleX))>rift[0].scaleX*1.5,'rift expands from its entry point');
  assert(Math.max(...ring.map(frame=>frame.scaleX))>ring[0].scaleX*1.5,'ring expands from its entry point');
  assert(ring.every(frame=>Math.abs(frame.scaleY/frame.scaleX-.42)<.01),'ring keeps its ground-plane perspective');
  assert(ring.at(-1).rotation<ring[0].rotation && ring.at(-1).alpha<.2,'ring turns counterclockwise and fades');
  return sets.map(frames=>({source:frames[0].source,count:frames.length,from:frames[0].elapsed,to:frames.at(-1).elapsed}));
}

async function runWangshu(browser,origin,spec,{root},{battle,startFullVfxFixture,screenshot}){
  const context=await browser.newContext({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:spec.dpr,
    isMobile:!!spec.mobile,hasTouch:!!spec.mobile});
  const p=await context.newPage(),issues=[],requests=[];
  const lightweight=spec.file || ['power','canvas'].includes(spec.name),speed=spec.speed || 1;
  p.setDefaultTimeout(16000);
  p.on('pageerror',error=>issues.push(error.message));
  p.on('console',message=>{if(message.type()==='error')issues.push(message.text());});
  p.on('response',response=>{if(response.status()>=400)issues.push(response.status()+' '+response.url());});
  p.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED')issues.push(request.url());});
  p.on('request',request=>requests.push(request.url()));
  const castButton=p.locator('[data-cast="0"]');
  const cut=p.locator('.battle-cutin[data-hero="h07"]');
  const shot=name=>screenshot(p,spec,'wangshu-'+name);
  async function cast(src){
    await castButton.click();
    await cut.waitFor();
    if(src){
      await p.waitForFunction(file=>[...document.querySelectorAll('.battle-cutin video')].some(video=>
        video.currentSrc.endsWith('/'+file) && video.currentTime>.12 && video.readyState>=2),src);
      await cut.waitFor({state:'detached',timeout:11000});
    }else await cut.locator('.battle-cut-skip').click();
  }
  const waitAction=(kind,form)=>p.waitForFunction(({kind,form})=>wangshu.records.some(row=>
    row.kind===kind && row.form===form && row.finished),{kind,form},{timeout:52000});
  try{
    if(spec.mobile){
      const cdp=await context.newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:44,right:35,top:0,bottom:0}});
    }
    await p.goto(spec.file?pathToFileURL(path.join(root,'index.html')).href:origin);
    await p.locator('.route-tile').waitFor();
    await startFullVfxFixture(p,{formation,powerSave:spec.name==='power'});
    await p.evaluate(installProbe);
    for(let i=1;i<speed;i++)await battle(p,'speed').click();
    const initial=await p.evaluate(()=>Sky.battlePage.inspect().positions.find(node=>node.key==='a0'));
    assert.equal(initial.form,'base');
    if(!lightweight){
      assert.equal(initial.rig.animation.source,routeC+'h07_idle.webp');
      await p.waitForFunction(()=>Sky.battlePage.inspect().vfx.vfxVideos.includes('h07'));
      await waitAction('basic','base');
      await cast('ult_h07_flow.mp4');
      await waitAction('ultimate','base');
      await p.waitForFunction(()=>wangshu.node?.form==='awakened');
      await shot('awakened-idle');
      await waitAction('basic','awakened');
      await p.waitForFunction(()=>document.querySelector('[data-cast="0"]').disabled===false);
      await cast('ult_h07_awakened.mp4');
      await p.waitForFunction(()=>Sky.battlePage.inspect().vfx.partsFx?.elapsed>=1480);
      await shot('awakened-parts');
      await waitAction('ultimate','awakened');
    }else{
      await cast();
      await waitAction('ultimate','base');
    }
    const data=await p.evaluate(()=>({
      records:wangshu.records,forms:wangshu.forms,cuts:wangshu.cuts,audio:wangshu.audio,sounds:wangshu.sounds,
      pose:wangshu.node,vfx:Sky.battlePage.inspect().vfx,state:Sky.battlePage.inspect().positions.find(node=>node.key==='a0')
    }));
    const rows=(kind,form)=>data.records.find(row=>row.kind===kind && row.form===form);
    const first=rows('ultimate','base');
    assert(first && first.form==='base','first ultimate finishes in first form');
    let result;
    if(lightweight){
      assert.deepEqual(first.video,[]);
      assert.deepEqual(first.parts,{});
      assert(!requests.some(url=>/\/h07_(?:flame|rift)|\/vfx_h07_flow/.test(url)));
      if(spec.file || spec.name==='power')
        assert(!requests.some(url=>/\/ult_h07_(?:flow|awakened)/.test(url)));
      assert(first.events.every(event=>!event.count),'fallback preserves original engine event count');
      result={baseUltimate:verifyLedger(first),form:data.state.form};
    }else{
      const baseBasic=rows('basic','base'), awBasic=rows('basic','awakened'), awake=rows('ultimate','awakened');
      const baseCut=data.cuts.find(clip=>mediaName(clip.src)==='ult_h07_flow.mp4');
      const awakenedCut=data.cuts.find(clip=>mediaName(clip.src)==='ult_h07_awakened.mp4');
      assert(baseCut && baseCut.duration>5.50 && baseCut.seconds>=5.04 && baseCut.seconds<=5.20 && !baseCut.ended,
        'first cut truncates the longer Flow clip before the return frame');
      assert(awakenedCut && awakenedCut.ended && Math.abs(awakenedCut.seconds-awakenedCut.duration)<.07,
        'second cut plays through its natural ending');
      assert.deepEqual(data.forms.map(event=>event.form),['awakened']);
      assert(data.forms[0].ultimateComplete,'changes form after the base battlefield VFX finishes');
      assert.equal(data.state.form,'awakened','form persists through the second cast');
      assert.equal(data.pose.animation.source,routeC+'h07_awakened_idle.webp');
      assert(Math.abs(data.pose.visualHeight/initial.visualHeight-1)<.06,
        'both idle forms preserve eye-to-sole height');
      assert(first.video.length>10 && first.video.every(frame=>frame.source.endsWith('/vfx_h07_flow.mp4')));
      assert(first.video.some(frame=>frame.time>2.15 && frame.time<2.50 && frame.alpha>.30) &&
        first.video.some(frame=>frame.time>2.70 && frame.alpha<.16),'base CG fades through the configured tail');
      assert.equal(awake.planType,'h07');
      assert.deepEqual(awake.video,[]);
      const tracks=data.audio.filter(track=>track.state!=='failed');
      for(const [index,form] of ['base','awakened'].entries()){
        const sound=tracks.find(track=>mediaName(track.src)===(form==='base'?'h07_atk.wav':'h07_awakened_atk.wav'));
        assert(sound?.pitch && Math.abs(sound.rate-Math.min(2.8,2980/1500*speed))<.003 && sound.volume>0);
        assert(sound.stoppedAt || sound.state==='ended','native attack clip is released');
        const action=[baseBasic,awBasic][index];
        assert(sound.startedAt-action.started<150,'starts in the opening action frames');
        assert(!data.sounds.some(sfx=>sfx.id===action.id && ['slash','cast'].includes(sfx.name)));
      }
      result={baseCut,awakenedCut,baseBasic:verifyBasic(baseBasic,'base'),awakenedBasic:verifyBasic(awBasic,'awakened'),
        baseUltimate:verifyUltimate(first,'base'),awakenedUltimate:verifyUltimate(awake,'awakened'),
        parts:verifyParts(awake),audio:tracks,form:data.state.form};
    }
    await battle(p,'skip').click();
    await p.locator('.battle-result').waitFor();
    assert.equal(await p.locator('.battle-vfx-decoder').count(),0);
    assert.deepEqual([...new Set(issues)],[]);
    assert(!requests.some(url=>/vfx_impact_crack|shatter/.test(url)));
    return {name:spec.name,speed,...result,errors:issues};
  }catch(error){
    await shot('failure').catch(()=>{});
    const diagnosis=await p.evaluate(()=>({forms:window.wangshu?.forms,records:window.wangshu?.records.map(row=>({
      kind:row.kind,form:row.form,finished:row.finished,hits:row.events.length,planType:row.planType,
      lastVideo:row.video.at(-1),parts:Object.keys(row.parts)
    })),audio:window.wangshu?.audio,cuts:window.wangshu?.cuts})).catch(()=>null);
    throw new Error(spec.name+' '+error.message+'\n'+JSON.stringify({issues,diagnosis}),{cause:error});
  }finally{await context.close();}
}

module.exports={runWangshu};

if(require.main===module){
  process.argv.splice(2,0,'--wangshu');
  require('./browser.cjs');
}
