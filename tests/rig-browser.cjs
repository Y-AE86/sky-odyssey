
'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const firstTeam=['h01','h05','h11','h03','h04','h02'];
const secondTeam=['h06','h07','h08','h09','h10','h02'];
const leads=firstTeam.slice(0,3);
const styles={
  h01:'melee',h06:'melee',h08:'melee',h11:'melee',
  h02:'ranged',h05:'ranged',h07:'ranged',h09:'ranged',
  h04:'shield',h03:'support',h10:'support'
};

function installRigProbe(){
  window.rigProbe?.restore();
  const proto=Sky.BattleScene.prototype;
  const {render,advanceClock,videoElapsed,resetMotion,state,destroy,hit}=proto;
  const probe={frames:{},basic:{},finished:{},hits:{},request:null,capture:null,skip:null,retired:null,reconciled:null};
  let pausedSession,startedPause;
  const positionOf=(scene,node)=>{
    const rig=node.rig;
    return {
      dx:node.dx,dy:node.dy,actionLift:node.actionLift,
      sourceGround:{x:node.x*scene.w,y:node.y*scene.h},
      root:rig && {x:rig.root.x,y:rig.root.y},
      ground:node.pose?.ground,body:node.pose?.body
    };
  };
  const settledPositions=scene=>scene.nodes.filter(node=>node.hp>0).map(node=>({id:node.heroId,key:node.key,...positionOf(scene,node)}));
  const graph=node=>{
    const rig=node.rig;
    return !!rig && rig.bodyPivot.parent===rig.root && rig.backLayer.parent===rig.bodyPivot &&
      rig.bodySprite.parent===rig.bodyPivot && rig.weaponPivot.parent===rig.bodyPivot;
  };
  const weaponPixels=(scene,pivot)=>{
    const gl=scene.app?.renderer.gl;
    if(!gl || !pivot || !pivot.visible)return 0;
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const withWeapon=new Uint8Array(w*h*4),withoutWeapon=new Uint8Array(w*h*4);
    const read=output=>gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,output);
    scene.app.render();
    read(withWeapon);
    const wasRenderable=pivot.renderable;
    try {
      pivot.renderable=false;
      scene.app.render();
      read(withoutWeapon);
    } finally {
      pivot.renderable=wasRenderable;
      scene.app.render();
    }
    const stride=Math.max(1,Math.floor(scene.ratio));
    let pixels=0;
    for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride){
      const i=(y*w+x)*4;
      if(Math.max(Math.abs(withWeapon[i]-withoutWeapon[i]),Math.abs(withWeapon[i+1]-withoutWeapon[i+1]),
        Math.abs(withWeapon[i+2]-withoutWeapon[i+2]))>12)pixels++;
    }
    return pixels;
  };
  proto.advanceClock=function(){
    return probe.capture ? 0 : advanceClock.apply(this,arguments);
  };
  proto.videoElapsed=function(now,speed,elapsed){
    return probe.capture ? elapsed : videoElapsed.apply(this,arguments);
  };
  proto.resetMotion=function(clearEffects){
    const action=this.action;
    const done=resetMotion.apply(this,arguments);
    if(action?.kind==='ultimate'){
      const actor=this.byKey[action.actor];
      probe.waitingForIdle={id:actor.heroId,key:actor.key,clear:!!clearEffects};
    }
    return done;
  };
  proto.state=function(units){
    const done=state.apply(this,arguments);
    const fields=({hp,shield,rage,status})=>({hp,shield,rage,status:{...status}});
    probe.reconciled={engine:units.map(unit=>[unit.key,fields(unit)]),
      stage:units.map(unit=>[unit.key,fields(this.byKey[unit.key])])};
    return done;
  };
  proto.hit=function(actor,entry,element,ultimate,time,clock,index,due,meta){
    const done=hit.apply(this,arguments);
    if(ultimate && entry.kind==='damage' && entry.amount>0 && !entry.auxiliary && !entry.periodic &&
      (!meta?.presentation || meta.presentation.count)){
      const id=this.byKey[actor].heroId;
      const previous=probe.hits[id]?.count ?? 0;
      probe.hits[id]={count:previous+1,time,clock,due,target:entry.target};
    }
    return done;
  };
  proto.destroy=function(){
    const done=destroy.apply(this,arguments);
    probe.retired={disposed:this.disposed,canvasRemoved:!this.canvas.isConnected,
      decoders:document.querySelectorAll('.battle-vfx-media video,.battle-vfx-decoder').length};
    return done;
  };
  proto.render=function(time,clock){
    if(probe.capture)return;
    const rendered=render.apply(this,arguments);
    if(!this.ready)return rendered;
    const session=this.vfx?.activeVideo,n=this.byKey[this.action?.actor];
    if(!this.action && !probe.idle)
      probe.idle=this.inspect().positions.filter(unit=>unit.rig && !unit.reaction)
        .map(unit=>({id:unit.heroId,x:unit.rig.scaleX,y:unit.rig.scaleY}));
    if(probe.waitingForIdle){
      const {id,key,clear}=probe.waitingForIdle;
      probe.finished[id]={time,clock,clear,...positionOf(this,this.byKey[key])};
      probe.waitingForIdle=null;
    }
    if(this.action?.kind==='basic' && n?.side==='ally'){
      const row=this.inspect().positions.find(unit=>unit.key===n.key);
      const basic=probe.basic[n.heroId] ||= {maxTrail:0,tilts:[],embedded:!!row.rig?.animation?.hasAttack};
      basic.maxTrail=Math.max(basic.maxTrail,row.rig?.trails ?? 0);
      if(row.rig?.tilt && basic.tilts.length<60)basic.tilts.push(row.rig.tilt);
    }
    if(this.action?.kind!=='ultimate' || n?.side!=='ally' || !n.rig)return rendered;
    const rig=this.inspect().positions.find(unit=>unit.key===n.key)?.rig;
    if(!rig)return rendered;
    const frame={time,clock,id:n.heroId,hold:this.hitstopRemaining,stage:[this.w,this.h],hp:n.hp,
      graph:graph(n),...positionOf(this,n),rig,contact:probe.hits[n.heroId] ?? null,
      shadow:n.pose?.shadow,
      media:session ? {held:session.heldAt!==null,paused:session.video.paused,frame:session.mediaTime} : null};
    const list=probe.frames[n.heroId] ||= [];
    if(list.length<450)list.push(frame);
    const request=probe.request;
    const embedded=!!rig.animation;
    if(request?.id!==n.heroId || !embedded && !rig.weapon?.visible || rig.jumpY<this.h*.045)return rendered;
    if(request.kind==='skip'){
      probe.skip=frame;
      probe.request=null;
      queueMicrotask(()=>document.querySelector('[data-battle=skip]').click());
      return rendered;
    }
    if(request.kind==='capture' && (!request.contact || frame.contact) &&
      (embedded || rig.weapon.trails>=3) && !document.querySelector('.battle-cutin')){
      if(session && !session.video.paused){
        pausedSession=session;
        startedPause=performance.now();
        session.video.pause();
      }
      if(embedded){
        frame.paintedAnimation=n.rig.root.visible && !n.rig.weaponPivot.visible &&
          n.sprite.texture===n.anim.idle.frames[rig.animation.frame].texture;
      }else{
        frame.paintedWeapon=weaponPixels(this,n.rig.weaponPivot);
        if(frame.paintedWeapon<80){
          probe.resume();
          return rendered;
        }
      }
      probe.capture=frame;
      probe.request=null;
    }
    return rendered;
  };
  probe.resume=()=>{
    if(pausedSession?.video.isConnected){
      pausedSession.lastFrameAt+=performance.now()-startedPause;
      pausedSession.video.play().catch(()=>{});
    }
    pausedSession=null;
    probe.capture=null;
  };
  probe.stage=()=>{
    const scene=probe.scene;
    return scene ? settledPositions(scene) : [];
  };
  const monitoredRender=proto.render;
  proto.render=function(){
    probe.scene=this;
    return monitoredRender.apply(this,arguments);
  };
  probe.restore=()=>{
    probe.resume();
    Object.assign(proto,{render,advanceClock,videoElapsed,resetMotion,state,destroy,hit});
  };
  window.rigProbe=probe;
}

function verifyHome(point,label){
  assert(point && Math.max(Math.abs(point.dx),Math.abs(point.dy),Math.abs(point.actionLift))<1e-6,
    label+' ended at its original battle slot');
  const {sourceGround,root,ground}=point,target=root || ground;
  assert(sourceGround && target && Math.hypot(target.x-sourceGround.x,target.y-sourceGround.y)<.5,
    label+' renderer returns to the fixed world-space slot');
}

function summarize(frames,id,rate,{power,requireCg,returning}){
  assert(frames?.length>=3,id+' rendered multiple real stage frames');
  assert(frames.every(frame=>frame.graph),id+' mounted an actual joint hierarchy');
  const embedded=!!frames[0].rig.animation;
  const active=embedded ? frames : frames.filter(frame=>frame.rig.weapon?.visible);
  if(embedded)assert(active.every(frame=>frame.rig.animation?.state==='idle' && !frame.rig.weapon.visible),
    id+' displays the authored sprite with its embedded weapon');
  else assert(active.length>0,id+' displayed a real weapon');
  const activeStyle=active.find(frame=>frame.rig.style)?.rig.style;
  assert.equal(activeStyle,styles[id],id+' action style');
  const path=embedded ? null : active[0].rig.weapon.path;
  if(!embedded)assert.equal(path,'assets/weapons/weapon_'+id+'.png',id+' uses its lossless native weapon');
  const duration=returning?.time-frames[0].time;
  assert(duration>0 && duration<4200/rate+400,id+' action comes back to idle in bounded wall time');
  if(!power){
    const airborne=active.filter(frame=>frame.rig.jumpY>frame.stage[1]*.045);
    assert(airborne.length>0,id+' weapon is visible during an actual jump');
    assert(airborne.some(frame=>frame.shadow?.scale<.98 && frame.shadow.alpha<.98),
      id+' shadow becomes smaller and lighter when airborne');
    if(!embedded){
      assert(active.some(frame=>frame.rig.weapon.scale>=1.35 && frame.rig.weapon.scale<=1.66),
        id+' weapon summon uses the specified magnification');
      assert(Math.max(...active.map(frame=>frame.rig.weapon.trails))>=3,id+' weapon swing leaves actual layered ghosts');
    }
  }
  if(requireCg && ['melee','ranged'].includes(styles[id])){
    const held=active.filter(frame=>frame.media?.held);
    assert(held.length>0 && held.every(frame=>frame.media.paused),id+' leaves CG paused on physical hits');
    const frozen=active.slice(1).find((next,i)=>{
      const previous=active[i];
      return next.media?.held && previous.media?.held && next.clock===previous.clock &&
        next.media.frame===previous.media.frame &&
        (embedded ? next.rig.animation.frame===previous.rig.animation.frame :
          Math.abs(next.rig.weapon.rotation-previous.rig.weapon.rotation)<1e-6) &&
        Math.abs(next.rig.jumpY-previous.rig.jumpY)<1e-6;
    });
    assert(frozen,id+' skeletal pose and weapon freeze on the same decode frame');
  }
  if(power)assert(frames.every(frame=>frame.hold===0),id+' power save keeps zero hitstop');
  if(styles[id]==='melee' && !power){
    const max=Math.max(...active.map(frame=>frame.rig.weapon.rotation));
    const min=Math.min(...active.map(frame=>frame.rig.weapon.rotation));
    if(!embedded)assert(max-min>=2.35,id+' weapon makes a large melee arc');
    assert(frames.some(frame=>frame.rig.trails>=4),id+' melee lunge displays four body afterimages');
  }
  if(styles[id]==='shield' && !power)
    assert(active.some(frame=>frame.rig.landingWave),id+' ground shield slam paints a landing wave');
  const rotations=active.map(frame=>frame.rig.weapon.rotation);
  return {style:activeStyle,frames:frames.length,duration:Math.round(duration),path,returning,
    peakJump:Math.max(...active.map(frame=>frame.rig.jumpY)),
    peakWeaponGhosts:Math.max(...active.map(frame=>frame.rig.weapon.trails)),
    peakBodyGhosts:Math.max(...active.map(frame=>frame.rig.trails)),
    visibleFrames:active.length,heldFrames:active.filter(frame=>frame.media?.held).length,
    angleDegrees:Math.round((Math.max(...rotations)-Math.min(...rotations))*180/Math.PI)};
}

async function runRigUpgrade(browser,origin,spec,{root,out},{action,battle,geometry,startFullVfxFixture,screenshot}){
  const context=await browser.newContext({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:spec.dpr,
    isMobile:!!spec.mobile,hasTouch:!!spec.mobile});
  const p=await context.newPage(),issues=[],resources=new Set();
  const power=spec.name==='power',canvas=spec.name==='canvas',rate=spec.speed||1;
  const realCG=!power && !canvas && !spec.file;
  const full=spec.name==='desktop';
  const takeShots=!!out && (full || !!spec.mobile);
  p.setDefaultTimeout(17000);
  p.on('pageerror',error=>issues.push('page: '+error.message));
  p.on('console',message=>{if(message.type()==='error')issues.push('console: '+message.text());});
  p.on('response',response=>{if(response.status()>=400)issues.push(response.status()+' '+response.url());});
  p.on('requestfailed',request=>{if(request.failure()?.errorText!=='net::ERR_ABORTED')issues.push('failed: '+request.url());});
  p.on('request',request=>{
    const url=new URL(request.url());
    resources.add(decodeURIComponent(url.pathname));
    if(/^https?:$/.test(url.protocol) && (spec.file || url.origin!==origin))issues.push('external: '+url.href);
  });
  const shot=label=>screenshot(p,spec,label);
  async function start(formation){
    await startFullVfxFixture(p,{formation,powerSave:power});
    await p.evaluate(installRigProbe);
    for(let i=1;i<rate;i++)await battle(p,'speed').click();
    assert.equal(await p.evaluate(()=>Sky.battlePage.inspect().auto),false);
    assert.equal(await p.evaluate(()=>Sky.battlePage.inspect().speed),rate);
    if(realCG)await p.waitForFunction(ids=>ids.every(id=>Sky.battlePage.inspect()?.vfx.vfxVideos?.includes(id)),formation);
  }
  async function cast(formation,id){
    await p.locator('[data-cast="'+formation.indexOf(id)+'"]:enabled').click();
    const cut=p.locator('.battle-cutin[data-hero="'+id+'"]');
    await cut.waitFor();
    await cut.locator('.battle-cut-skip').click();
  }
  async function settle(already=false,leave=true){
    if(!already)await battle(p,'skip').click();
    await p.locator('.battle-result').waitFor();
    const end=await p.evaluate(()=>({render:Sky.battlePage.inspect(),trace:rigProbe.reconciled,positions:rigProbe.stage()}));
    assert.equal(end.render.phase,'result');
    assert.equal(end.render.camera.hitstopRemaining,0);
    assert(!end.render.vfx.activeVideo,'CG clears on settlement');
    assert(end.trace && end.positions.length>0,'settlement rendered surviving units');
    assert.deepEqual(end.trace.stage,end.trace.engine,'skip uses authoritative HP, shields, rage, and statuses');
    for(const pos of end.positions)verifyHome(pos,pos.id+' after settlement');
    if(leave){
      await battle(p,'return').click();
      await action(p,'home').click();
      assert.deepEqual(await p.evaluate(()=>rigProbe.retired),{disposed:true,canvasRemoved:true,decoders:0});
    }
    return {positions:end.positions,reconciled:true};
  }
  const runs={},captures={};
  let ordinary;
  async function run(formation,selected){
    await start(formation);
    for(const id of selected){
      const capture=takeShots && [...leads,'h03','h04'].includes(id);
      if(capture)await p.evaluate(({id,contact})=>rigProbe.request={kind:'capture',id,contact},{id,contact:leads.includes(id)});
      await cast(formation,id);
      if(capture){
        await p.waitForFunction(id=>rigProbe.capture?.id===id,id);
        try {
          const frame=await p.evaluate(()=>rigProbe.capture);
          if(frame.rig.animation)assert(frame.paintedAnimation,id+' uses the authored texture and keeps the weapon layer hidden');
          else assert(frame.paintedWeapon>=80,id+' independent weapon materially contributes to the final canvas');
          captures[id]=frame;
          await shot('rig-'+id);
        } finally {await p.evaluate(()=>rigProbe.resume());}
      }
      await p.waitForFunction(id=>!!rigProbe.finished[id],id);
      const record=await p.evaluate(id=>({frames:rigProbe.frames[id],returning:rigProbe.finished[id]}),id);
      verifyHome(record.returning,id+' after natural finish');
      runs[id]=canvas ? {renderer:'canvas2d',returning:record.returning} :
        summarize(record.frames,id,rate,{power,requireCg:realCG,returning:record.returning});
    }
    if(full && formation===firstTeam){
      await p.waitForFunction(()=>{
        const basic=rigProbe.basic.h01;
        return basic && (basic.embedded || basic.maxTrail>=2 && basic.tilts.some(angle=>angle<-.02) &&
          basic.tilts.some(angle=>angle>.02));
      },null,{timeout:20000});
      const check=await p.evaluate(()=>({basic:rigProbe.basic.h01,idle:rigProbe.idle}));
      if(check.basic.embedded)assert(check.basic.maxTrail===0 && check.basic.tilts.length===0,
        'authored basic dash keeps the original shape and draws no procedural ghosts');
      else assert.equal(check.basic.maxTrail,2,'basic dash has two body ghosts');
      assert(check.idle.length>=6 && new Set(check.idle.map(row=>row.y.toFixed(3))).size>=3,
        'idle actors breathe at visibly different phases');
      assert(check.idle.every(row=>Math.abs(row.x-1)<=.013 && Math.abs(row.y-1)<=.023),
        'idle compression stays within its subtle ratio bounds');
      ordinary=check;
    }
    await settle();
  }
  try {
    if(spec.mobile){
      const cdp=await context.newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:44,right:35,top:0,bottom:0}});
    }
    await p.goto(spec.file?pathToFileURL(path.join(root,'index.html')).href:origin+'/index.html');
    await p.locator('.route-tile').waitFor();
    const stage=await geometry(p,spec);
    const firstSelection=full?firstTeam:power || canvas || spec.file?['h01']:leads;
    await run(firstTeam,firstSelection);
    if(full)await run(secondTeam,secondTeam.filter(id=>id!=='h02'));
    let skip=null;
    if(!power && !spec.file && !canvas){
      await start(firstTeam);
      await p.evaluate(()=>rigProbe.request={kind:'skip',id:'h01'});
      await cast(firstTeam,'h01');
      await p.locator('.battle-result').waitFor();
      const sample=await p.evaluate(()=>rigProbe.skip);
      assert(sample?.rig.jumpY>sample.stage[1]*.045 &&
        (sample.rig.animation ? !sample.rig.weapon.visible : sample.rig.weapon.visible),
        'skip click lands during an actual airborne attack pose');
      const result=await settle(true);
      skip={...sample,reconciled:result.reconciled,slots:result.positions.length};
    }
    assert.deepEqual([...new Set(issues)],[]);
    const declared=await p.evaluate(()=>Sky.D.heroes.flatMap(hero=>['body','back']
      .map(part=>Sky.art.rig(hero.id,part)).filter(Boolean)
      .map(url=>decodeURIComponent(new URL(url,location.href).pathname))));
    const requestedRig=[...resources].filter(url=>/\/assets\/chibi\/rig\//.test(url));
    assert(requestedRig.every(url=>declared.includes(url)),'only declared optional rig art is requested');
    return {name:spec.name,rate,stage,runs,captures,skip,ordinary,requestedRig,errors:issues};
  }catch(error){
    await shot('rig-failure').catch(()=>{});
    const state=await p.evaluate(()=>{
      const probe=window.rigProbe,s=Sky.battlePage?.inspect();
      return {phase:s?.phase,hold:s?.camera?.hitstopRemaining,frames:Object.fromEntries(Object.entries(probe?.frames||{})
        .map(([id,x])=>[id,{count:x.length,last:x.at(-1),maxJump:Math.max(...x.map(f=>f.rig.jumpY)),
          maxWeaponTrails:Math.max(...x.map(f=>f.rig.weapon?.trails ?? -1))}])),
        finished:probe?.finished,request:probe?.request};
    }).catch(()=>null);
    throw new Error(spec.name+' '+error.message+'\n'+JSON.stringify({state,issues}),{cause:error});
  }finally{await context.close();}
}

module.exports={runRigUpgrade};

if(require.main===module){
  process.argv.splice(2,0,'--rig');
  require('./browser.cjs');
}

