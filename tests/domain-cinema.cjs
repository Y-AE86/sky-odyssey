'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const formation=['h01','h02','h08','h09','h11','h06'];
const newFormation=['h05','h06','h07','h03','h04','h10'];
const impactFormation=['h01','h05','h11','h03','h04','h02'];
const impactMoments={h01:.240,h05:1.000,h11:.208};
const weaponNames={
  h07:'星渊浑天星杖',h08:'苍雷弧光太刀',h09:'离火焚天凤枪',h10:'月潮琉璃剑',h11:'暗冕鸦羽棘镰'
};
const domainRequest=/\/assets\/domains\/domain_h\d+\.png$/;
const crackRequest=/\/vfx_impact_crack\.png$/;
const videoRequest=/\/assets\/videos\/vfx_h\d+\.mp4$/;
const cinematics={
  h01:{cues:[240,370,880,1020,1160,1300,1760,1900,2060],stagger:0,targets:1,count:9},
  h02:{cues:[900,1200,1500,1950],stagger:25,targets:6,count:24},
  h05:{cues:[1000,1166,1500,1833],shot:true,count:12},
  h06:{cues:[950,1120,1280,1460,1640,1850],stagger:0,targets:1,count:6},
  h07:{cues:[950,1250,1550,2050],stagger:25,targets:6,count:24},
  h08:{cues:[200,540,960,1180,1560,1880],stagger:35,targets:3,count:18},
  h09:{cues:[950,1280,1600,1980],stagger:25,targets:6,count:24},
  h11:{cues:[208,500,916,1291,1583,2000],stagger:35,targets:1,count:6}
};
const supports={
  h03:{kind:'heal',cue:1000,targets:6,opacity:.34},
  h04:{kind:'shield',cue:1750,targets:3,opacity:.29},
  h10:{kind:'heal',cue:1000,targets:6,rageCue:2000,opacity:.34}
};
const videoShots={
  h01:[{label:'cg-h01-dragon',at:1.05,color:'purple',dark:true},
    {label:'cg-h01-plum-9-hits',at:2.06,color:'red',hits:9}],
  h02:[{label:'cg-h02-ice-wake',at:.52,color:'cyan',dark:true},
    {label:'cg-h02-ice-24-hits',at:2.24,color:'cyan',hits:24}],
  h03:[{label:'cg-h03-water-wake',at:.63,color:'cyan',dark:true,support:true},
    {label:'cg-h03-heal-6-targets',at:1.17,color:'cyan',applications:6,support:true}],
  h04:[{label:'cg-h04-shield-wake',at:1.1,color:'gold',dark:true,support:true},
    {label:'cg-h04-shield-3-targets',at:1.79,color:'gold',applications:3,support:true}],
  h05:[{label:'cg-h05-gear-wake',at:1.03,dark:true,wings:false},
    {label:'cg-h05-gear-12-hits',at:1.88,hits:12,wings:false}],
  h06:[{label:'cg-h06-blood-wake',at:.56,color:'red',dark:true},
    {label:'cg-h06-blood-6-hits',at:1.99,color:'red',hits:6,heal:true}],
  h07:[{label:'cg-h07-star-wake',at:.84,color:'purple',dark:true},
    {label:'cg-h07-star-24-hits',at:2.2,color:'purple',hits:24}],
  h08:[{label:'cg-h08-crystals',at:1.05,color:'cyan',dark:true},
    {label:'cg-h08-sword-18-hits',at:1.95,color:'cyan',hits:18}],
  h09:[{label:'cg-h09-fire-wake',at:.52,color:'gold',dark:true},
    {label:'cg-h09-fire-24-hits',at:2.11,color:'red',hits:24}],
  h10:[{label:'cg-h10-moon-wake',at:.83,dark:true,support:true},
    {label:'cg-h10-heal-6-targets',at:1.46,color:'cyan',applications:6,support:true},
    {label:'cg-h10-rage-beat',at:2.06,color:'cyan',support:true}],
  h11:[{label:'cg-h11-moon-wake',at:.44,dark:true},
    {label:'cg-h11-moon-6-hits',at:2.04,hits:6,wings:false,minLabels:1}]
};
const viewportEqual=(rect,width,height)=>rect && Math.abs(rect[0])<1 && Math.abs(rect[1])<1 &&
  Math.abs(rect[2]-width)<1 && Math.abs(rect[3]-height)<1;
const closeTo=(actual,expected,tolerance)=>Math.abs(actual-expected)<=tolerance;
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*
  Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));

function installSceneProbe(){
  window.cinemaProbe?.restore();
  const proto=Sky.BattleScene.prototype;
  const {render,advanceClock,videoElapsed,planUltimate,applyHitState,hit,state,destroy}=proto;
  const probe={request:null,held:null,frames:[],hits:[],contacts:[],plans:[],states:[],totals:[],quietHits:[],retired:null};
  let inHit=false;
  proto.applyHitState=function(entry){
    if(!inHit)probe.quietHits.push(structuredClone(entry));
    return applyHitState.apply(this,arguments);
  };
  const snapshot=({hp,shield,rage,status})=>({hp,shield,rage,status:{...status}});
  const stateOf=scene=>Object.fromEntries(Object.entries(scene.byKey).map(([key,node])=>[key,snapshot(node)]));
  const total=document.querySelector('.battle-total');
  const mutations=new MutationObserver(records=>{
    for(const record of records){
      const value=record.addedNodes[0]?.textContent;
      if(value && (record.target.matches('.battle-hits') || record.target.matches('strong'))){
        probe.totals.push({plan:probe.plans.length-1,kind:record.target.tagName==='STRONG'?'amount':'hits',value});
      }
    }
  });
  if(total)mutations.observe(total,{childList:true,subtree:true});
  probe.reset=()=>{
    probe.resume();
    mutations.takeRecords();
    probe.frames=[];probe.hits=[];probe.contacts=[];probe.plans=[];probe.states=[];probe.totals=[];probe.quietHits=[];probe.request=null;
  };
  proto.planUltimate=function(action,time,speed){
    probe.plans.push({action:structuredClone(action),initial:stateOf(this),time,speed});
    return planUltimate.apply(this,arguments);
  };
  proto.state=function(units){
    const result=state.apply(this,arguments);
    probe.states.push({expected:Object.fromEntries(units.map(unit=>[unit.key,snapshot(unit)])),
      actual:stateOf(this),hits:probe.hits.length});
    return result;
  };
  let pauseEntries=[],pausedSession,testPauseAt=0;
  const bounds=node=>{
    if(!node)return null;
    const {x,y,width,height}=node.getBoundingClientRect();
    return [x,y,width,height];
  };
  proto.advanceClock=function(){
    return probe.held ? 0 : advanceClock.apply(this,arguments);
  };
  proto.videoElapsed=function(time,speed,elapsed){
    return probe.held ? elapsed : videoElapsed.apply(this,arguments);
  };
  const mediaState=scene=>{
    const info=scene.vfx?.inspect()?.activeVideo;
    return info ? {...info} : null;
  };
  // Take both buffers in one task. No new BattleScene tick can modify the
  // units, video upload, camera or lighting between the paired draws.
  function renderedPixels(scene,{video,mirror,shader,texture},support,contactTarget) {
    const gl=scene.app.renderer.gl, width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
    const withFx=new Uint8Array(width*height*4), withoutFx=new Uint8Array(withFx.length);
    const capture=data=>gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
    capture(withFx);
    const layer=scene.screenFxLayer;
    layer.visible=false;
    try {
      scene.app.render();
      capture(withoutFx);
    } finally {
      layer.visible=true;
      scene.app.render();
    }

    // Sample the exact uploaded image. The decoder can advance its HTML video
    // frame between the Pixi upload and this probe even after pause().
    let localPixels=null;
    const contactLayer=scene.contactFxLayer, pose=scene.byKey[contactTarget]?.pose;
    if(contactLayer && pose){
      const camera=scene.camera, dpr=scene.app.renderer.resolution;
      const centerX=Math.round((pose.x*camera.zoom+camera.x+scene.app.stage.x)*dpr);
      const centerY=height-1-Math.round(((pose.y-pose.size*.49)*camera.zoom+camera.y)*dpr);
      const radius=Math.round(scene.h*.07*dpr);
      const startX=Math.max(0,centerX-radius),startY=Math.max(0,centerY-radius);
      const cols=Math.min(width,centerX+radius)-startX,rows=Math.min(height,centerY+radius)-startY;
      const withoutContact=new Uint8Array(cols*rows*4);
      contactLayer.visible=false;
      try {
        scene.app.render();
        gl.readPixels(startX,startY,cols,rows,gl.RGBA,gl.UNSIGNED_BYTE,withoutContact);
      } finally {
        contactLayer.visible=true;
        scene.app.render();
      }
      let brightened=0,maxDelta=0;
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const a=((startY+row)*width+startX+col)*4,b=(row*cols+col)*4;
        const delta=Math.max(withFx[a]-withoutContact[b],withFx[a+1]-withoutContact[b+1],withFx[a+2]-withoutContact[b+2]);
        if(delta>16)brightened++;
        maxDelta=Math.max(maxDelta,delta);
      }
      localPixels={target:contactTarget,brightened,maxDelta};
    }

    const raw={width:video.videoWidth,height:video.videoHeight};
    const source=new Uint8Array(raw.width*raw.height*4);
    const previous=gl.getParameter(gl.FRAMEBUFFER_BINDING), sample=gl.createFramebuffer();
    const uploaded=texture.baseTexture._glTextures[scene.app.renderer.CONTEXT_UID].texture;
    gl.bindFramebuffer(gl.FRAMEBUFFER,sample);
    try {
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,uploaded,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Unable to read the uploaded battle CG texture');
      gl.readPixels(0,0,raw.width,raw.height,gl.RGBA,gl.UNSIGNED_BYTE,source);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER,previous);
      gl.deleteFramebuffer(sample);
    }
    const crop=Array.from(shader.uniforms.uCrop), offset=Array.from(shader.uniforms.uOffset ?? [0,0]);
    const [canvasX,,canvasW]=bounds(scene.canvas);
    const [stageX,,stageW]=bounds(scene.host);
    const hasFlatBlack=(sx,sy)=>{
      for(let row=Math.max(0,sy-1);row<=Math.min(raw.height-1,sy+1);row++){
        for(let col=Math.max(0,sx-1);col<=Math.min(raw.width-1,sx+1);col++){
          const s=(row*raw.width+col)*4;
          if(Math.max(source[s],source[s+1],source[s+2])>8)return false;
        }
      }
      return true;
    };
    const colors={purple:0,red:0,cyan:0,gold:0}, sampled={black:0,changed:0,edge:0};
    const maxDelta={black:0,edge:0};
    const outsideStage={left:0,right:0};
    const step=Math.ceil(width/600);
    for(let y=0;y<height;y+=step){
      for(let x=0;x<width;x+=step){
        const f=(y*width+x)*4, u=.5+((x+.5)/width-.5)*crop[0]+offset[0];
        const sx=Math.min(raw.width-1,Math.floor((mirror?1-u:u)*raw.width));
        const v=.5+(.5-(y+.5)/height)*crop[1]+offset[1];
        const sy=Math.min(raw.height-1,Math.floor(v*raw.height));
        const r=withFx[f]-withoutFx[f],g=withFx[f+1]-withoutFx[f+1],b=withFx[f+2]-withoutFx[f+2];
        const delta=Math.max(Math.abs(r),Math.abs(g),Math.abs(b),Math.abs(withFx[f+3]-withoutFx[f+3]));
        if(delta>16){
          sampled.changed++;
          const screenX=canvasX+(x+.5)*canvasW/width;
          if(screenX<stageX-3)outsideStage.left++;
          if(screenX>stageX+stageW+3)outsideStage.right++;
          if(r>24 && b>20 && Math.min(r,b)-g>12)colors.purple++;
          if(r>32 && r-g>22 && r-b>18)colors.red++;
          if(b>30 && b-r>26 && g-r>9)colors.cyan++;
          if(r>35 && g>23 && Math.min(r,g)-b>18)colors.gold++;
        }
        if(hasFlatBlack(sx,sy)){
          sampled.black++;
          maxDelta.black=Math.max(maxDelta.black,delta);
        }
        if(x===0 || x+step>=width){
          sampled.edge++;
          maxDelta.edge=Math.max(maxDelta.edge,delta);
        }
      }
    }
    const faces=[];
    if(support){
      const cam=scene.camera, rate=scene.app.renderer.resolution;
      for(const unit of scene.nodes){
        if(unit.side!=='ally' || !unit.pose || unit.hp<=0)continue;
        const pose=unit.pose;
        const cx=(pose.x*cam.zoom+cam.x+scene.app.stage.x)*rate;
        const cy=(pose.y-pose.visualHeight)*cam.zoom+cam.y;
        const grip=Math.max(4,Math.round(pose.size*.055*rate));
        let samples=0,changed=0,maxChange=0,beforeMin=256,beforeMax=0,afterMin=256,afterMax=0;
        for(let dy=-grip;dy<=grip;dy+=2){
          const y=height-1-Math.round(cy*rate+dy);
          if(y<0 || y>=height)continue;
          for(let dx=-grip;dx<=grip;dx+=2){
            const x=Math.round(cx+dx);
            if(x<0 || x>=width)continue;
            const f=(y*width+x)*4;
            if(withoutFx[f+3]<245)continue;
            const a=.2126*withoutFx[f]+.7152*withoutFx[f+1]+.0722*withoutFx[f+2];
            const b=.2126*withFx[f]+.7152*withFx[f+1]+.0722*withFx[f+2];
            samples++;changed+=Math.abs(a-b)>3?1:0;
            beforeMin=Math.min(beforeMin,a);beforeMax=Math.max(beforeMax,a);
            afterMin=Math.min(afterMin,b);afterMax=Math.max(afterMax,b);
            for(let c=0;c<3;c++)maxChange=Math.max(maxChange,Math.abs(withFx[f+c]-withoutFx[f+c]));
          }
        }
        if(samples>=5)faces.push({target:unit.key,samples,changed,maxChange,
          beforeContrast:Math.round(beforeMax-beforeMin),afterContrast:Math.round(afterMax-afterMin)});
      }
    }
    return {width,height,step,colors,sampled,maxDelta,outsideStage,crop,offset,source:[raw.width,raw.height],
      feather:shader.uniforms.uEdgeFeather,canvas:bounds(scene.canvas),stage:bounds(scene.host),localPixels,
      ...(support ? {faces} : {})};
  }
  proto.hit=function(actor,entry,element,ultimate,time,clock,index,due,meta){
    const before=ultimate ? snapshot(this.byKey[entry.target]) : null;
    const impulse=this.impulses?.wave;
    const split=this.impulses?.split;
    const previousImpact=this.lastImpact;
    let result;
    inHit=true;
    try {result=hit.apply(this,arguments);} finally {inHit=false;}
    if(entry.kind==='damage' && this.lastImpact!==previousImpact)
      probe.contacts.push({actor,target:entry.target,ultimate,time,clock,due,amount:entry.amount,impact:{...this.lastImpact}});
    if(ultimate){
      const event=meta?.presentation;
      probe.hits.push({plan:probe.plans.length-1,actor,hero:this.byKey[actor].heroId,target:entry.target,kind:entry.kind,
        amount:entry.amount,time,clock,due,index,media:mediaState(this),finisher:!!meta?.finisher || !!event?.finisher,
        event:event ? structuredClone(event) : null,entry:structuredClone(entry),
        before,after:snapshot(this.byKey[entry.target]),feedback:{
          wave:impulse!==this.impulses?.wave,split:split!==this.impulses?.split,
          stop:previousImpact===this.lastImpact ? 0 : this.lastImpact?.hold ?? 0,
          localSpark:previousImpact!==this.lastImpact && this.lastImpact?.localSpark,
          heavy:previousImpact!==this.lastImpact && this.lastImpact?.heavy,
          guardBreak:previousImpact!==this.lastImpact && this.lastImpact?.guardBreak
        }});
    }
    return result;
  };
  proto.render=function(time,clock){
    if(probe.held)return;
    const result=render.apply(this,arguments);
    if(!this.ready)return result;
    const {cinema,vfx,camera,positions,impact}=this.inspect();
    const fx=cinema?.impact ? {...cinema.impact} : null;
    const media=mediaState(this);
    const domain=document.querySelector('#bleed .battle-domain');
    const shatter=document.querySelector('.battle-shatter');
    const cut=document.querySelector('.battle-cutin');
    const img=domain?.querySelector('img');
    const flags=this.flags;
    const screen=this.screenFxLayer, contact=this.contactFxLayer;
    const reactions=Object.fromEntries(positions.filter(unit=>unit.reaction).map(unit=>[unit.key,unit.reaction]));
    const frame={time,clock,reactions,impact,hold:camera.hitstopRemaining,supported:!!cinema?.supported,fx,media,domain:domain?{
      id:domain.dataset.hero,phase:domain.dataset.phase,size:[img?.naturalWidth,img?.naturalHeight],
      source:img?.currentSrc?.split('/').at(-1) || img?.src?.split('/').at(-1),bounds:bounds(domain),
      opacity:Number(getComputedStyle(domain).opacity),sizing:img?getComputedStyle(img).objectFit:null,
      zoom:img ? new DOMMatrix(getComputedStyle(img).transform).a : null
    }:null,shatter:!!shatter,
    cut:cut?{hero:cut.dataset.hero,bounds:bounds(cut),content:bounds(cut.querySelector('.battle-cut-content')),
      media:cut.dataset.media}:null,
    active:vfx.active.filter(a=>a.frame!==null).map(a=>({hero:a.heroId,role:a.role,frame:a.frame,
      source:a.source,cinemaScale:a.cinemaScale,finisher:a.finisher,target:a.target,impactAt:a.impactAt})),
    hud:{flags:flags?.children.length || 0,float:document.querySelectorAll('.battle-float').length,
      total:document.querySelector('.battle-total:not([hidden]) strong')?.textContent || null,
      combo:document.querySelector('.battle-total:not([hidden]) .battle-hits')?.textContent || null,
      cards:document.querySelectorAll('.battle-card').length},
    filters:camera.filters.active,procedural:[...vfx.procedural],
    layering:screen?{stage:screen.parent===this.app?.stage,beforeFlags:screen.parent===flags?.parent &&
      screen.parent.getChildIndex(screen)<screen.parent.getChildIndex(flags),
      contact:contact?.parent===screen.parent && screen.parent.getChildIndex(screen)<screen.parent.getChildIndex(contact)
        && screen.parent.getChildIndex(contact)<screen.parent.getChildIndex(flags)}:null};
    probe.frames.push(frame);
    if(probe.frames.length>1200)probe.frames.shift();
    const request=probe.request;
    if(!request)return result;
    if(request.kind==='skip-hitstop' && media?.heroId===request.hero && media.held){
      probe.skipped={time,remaining:frame.hold,media:media.presentedMediaTime,hits:probe.hits.length};
      probe.request=null;
      queueMicrotask(()=>document.querySelector('[data-battle=skip]').click());
      return result;
    }
    const field=this.host.getBoundingClientRect();
    const scale=field.width/this.w;
    frame.gauges=this.nodes.filter(n=>n.hp>0).map(n=>{
      const point=this.flagPoint(n.key);
      return {target:n.key,x:field.x+point.x*scale,y:field.y+point.y*scale,
        width:this.w*.044*scale,height:this.h*.018*scale};
    });
    const wantVideo=request.kind==='video' && media?.heroId===request.hero && media.mirror===!!request.mirror &&
      media.framesUploaded>0 && media.alpha>=(request.support ? .15 : .5) && media.presentedMediaTime>=request.at-.018 &&
      (!request.hits || frame.hud.combo===request.hits+' HITS') &&
      (!request.applications || frame.hud.combo===request.applications+' 次施加') &&
      (!request.heal || !!document.querySelector('.battle-float.heal'));
    const contactHit=request.kind==='impact-frame' && probe.hits.find(hit=>
      hit.time===time && hit.event?.count && Math.abs(hit.due-request.at*1000)<1);
    const wantContact=request.kind==='impact-frame' && media?.heroId===request.hero && media.framesUploaded>0 &&
      media.presentedMediaTime>=request.at-.001 && (request.baseline || contactHit);
    const wantDomain=request.kind==='domain' && frame.domain?.id===request.hero && frame.domain?.phase==='active' &&
      frame.domain.opacity>=.96 && frame.hud.total && !fx?.visible && frame.active.some(a=>a.hero===request.hero);
    const wantFallback=request.kind==='fallback' && !media && !!frame.hud.total &&
      probe.hits.some(h=>h.actor[0]==='a' && h.hero===request.hero);
    if(wantVideo || wantContact || wantDomain || wantFallback){
      if(wantVideo || wantContact){
        const session=this.vfx.activeVideo,video=session.video;
        if(!video.paused){
          testPauseAt=performance.now();
          video.pause();
          pausedSession=session;
        }
        frame.pixels=renderedPixels(this,session,request.support,contactHit?.target);
      }
      probe.held=frame;
      probe.request=null;
      pauseEntries=document.getAnimations().filter(animation=>animation.playState==='running');
      for(const animation of pauseEntries)animation.pause();
    }
    return result;
  };
  proto.destroy=function(){
    const result=destroy.apply(this,arguments);
    probe.retired={disposed:this.disposed,canvasRemoved:!this.canvas.isConnected,
      decoders:document.querySelectorAll('.battle-vfx-media video,.battle-vfx-decoder').length};
    return result;
  };
  probe.resume=()=>{
    if(pausedSession?.video.isConnected){
      // Screenshot collection may take longer than the production stall budget
      // at DPR 2/3. Return only the test pause time to that watchdog.
      pausedSession.lastFrameAt+=performance.now()-testPauseAt;
      pausedSession.video.play().catch(()=>{});
    }
    pausedSession=null;
    probe.held=null;
    for(const animation of pauseEntries)if(animation.playState==='paused')animation.play();
    pauseEntries=[];
  };
  probe.restore=()=>{
    probe.resume();mutations.disconnect();proto.render=render;proto.advanceClock=advanceClock;
    proto.videoElapsed=videoElapsed;proto.planUltimate=planUltimate;proto.applyHitState=applyHitState;proto.state=state;
    proto.hit=hit;proto.destroy=destroy;
  };
  window.cinemaProbe=probe;
}

async function verifyWeapons(p,spec,{action,panel,importProgress,screenshot}){
  const save=await p.evaluate(()=>{
    const fixture=Sky.Save.fresh();
    fixture.owned=Sky.D.heroes.map(hero=>hero.id);
    fixture.weaponBag=fixture.owned.map(weaponId=>({uid:'w_'+weaponId,weaponId,level:0,refine:1}));
    fixture.equippedWeapon=Object.fromEntries(fixture.weaponBag.map(item=>[item.weaponId,item.uid]));
    return fixture;
  });
  await importProgress(p,save);
  await action(p,'roster').click();
  await panel(p,'roster-tab',2).click();
  const weapons={};
  for(const id of save.owned){
    await panel(p,'hero',id).click();
    const actual=await p.locator('.pn-weapon-emblem img').evaluate(async img=>{
      await img.decode();
      const rim=img.parentElement.getBoundingClientRect(),photo=img.getBoundingClientRect();
      return {file:new URL(img.currentSrc).pathname.split('/').at(-1),size:[img.naturalWidth,img.naturalHeight],
        box:[photo.width,photo.height],fit:getComputedStyle(img).objectFit,
        center:[(photo.left+photo.right-rim.left-rim.right)/2,(photo.top+photo.bottom-rim.top-rim.bottom)/2],
        title:document.querySelector('.pn-weapon-copy h2').textContent,
        bonus:document.querySelector('.pn-weapon-bonus')?.innerText,
        linked:document.querySelector('.pn-forge-caption p')?.textContent};
    });
    assert.equal(actual.file,'weapon_'+id+'.png');
    assert(actual.box.every(value=>value>10));
    assert(actual.center.every(value=>Math.abs(value)<2),id+' weapon must be centered');
    assert.match(actual.bonus,/\+\d/);
    assert.equal(actual.linked,'本命共鸣 · 全额属性');
    if(id in weaponNames){
      assert.equal(actual.title,weaponNames[id]);
      assert.deepEqual(actual.size,[520,520]);
      if(spec.name==='desktop' || (spec.mobile && id==='h08') || (spec.file && id==='h11'))
        await screenshot(p,spec,'cinema-weapon-'+id);
    }
    weapons[id]=actual;
  }
  assert.equal(Object.keys(weapons).length,11);
  await action(p,'home').click();
  return weapons;
}

async function readCut(p,id,{fallback=false}={}){
  const cut=p.locator('.battle-cutin[data-hero="'+id+'"]');
  await cut.waitFor();
  if(!fallback)await p.waitForFunction(id=>[...document.querySelectorAll('.battle-cutin[data-hero="'+id+'"] video')]
    .some(video=>video.currentTime>.07 && !video.paused),id);
  const actual=await cut.evaluate(node=>{
    const video=node.querySelector('video');
    const {x,y,width,height}=node.getBoundingClientRect();
    const rect=document.querySelector('#stage').getBoundingClientRect();
    const cover=getComputedStyle(document.querySelector('#bleed')).backgroundImage;
    return {bounds:[x,y,width,height],stage:[rect.x,rect.y,rect.width,rect.height],media:node.dataset.media,
      video:video?{name:new URL(video.currentSrc).pathname.split('/').at(-1),
        duration:video.duration,muted:video.muted,resolution:[video.videoWidth,video.videoHeight],
        audioBytes:video.webkitAudioDecodedByteCount}:null,canvasBackground:cover,
      sides:[...document.querySelectorAll('#bleed .cinema-wing')].map(wing=>({
        matte:wing.classList.contains('cinema-matte'),mask:getComputedStyle(wing).maskImage
      }))};
  });
  assert(actual.bounds.every((value,i)=>closeTo(value,actual.stage[i],1)));
  assert(closeTo(actual.bounds[2]/actual.bounds[3],16/9,.006));
  if(!fallback){
    assert.equal(actual.media,'ultimate');
    assert.equal(actual.video.name,'ult_'+id+'.mp4');
    assert(actual.video.duration>=2.8 && actual.video.duration<=5.3);
    if(id==='h09' || id==='h11'){
      assert(closeTo(actual.video.duration,4.0417,.05),id+' plays its four-second cut-in');
      assert.deepEqual(actual.video.resolution,id==='h11'?[1284,724]:[1280,720]);
      assert(!actual.video.muted && actual.video.audioBytes>0,id+' uses its decoded dedicated voice track');
    }
  }
  return {cut,actual};
}

function measureDomain(trace,id,spec,minHold){
  const frames=trace.frames;
  const cutStart=frames.find(frame=>frame.cut?.hero===id);
  const active=frames.filter(frame=>frame.domain?.id===id && frame.domain.phase==='active');
  const fading=frames.filter(frame=>frame.domain?.id===id && frame.domain.phase==='fading');
  const fadesGone=frames.find(frame=>fading.length && frame.time>fading[0].time && !frame.domain);
  const support=supports[id];
  const hit=trace.hits.find(hit=>hit.hero===id && hit.actor[0]==='a' &&
    (support ? hit.kind===support.kind && hit.event?.count : hit.kind==='damage' && hit.finisher));
  assert(active.length && fading.length && fadesGone, id+' domain lifecycle was painted');
  const hold=fading[0].time-active[0].time;
  const fade=fadesGone.time-fading[0].time;
  assert(cutStart && frames.every(frame=>!frame.shatter && !frame.fx?.visible),'shatter and screen impact disabled');
  assert(hold>=minHold && hold<=Math.max(4000,minHold+1100),'domain active '+hold);
  assert(fade>=220 && fade<=550,'domain fade '+fade);
  assert(active.some(frame=>frame.domain.opacity>=.97));
  assert(active.some(frame=>frame.domain.zoom>1.008));
  assert(active.some(frame=>frame.hud.total && Number(frame.hud.total.replace(/,/g,''))>0));
  const source=active.find(frame=>frame.domain.size[0]>0)?.domain;
  assert.deepEqual(source?.size,[id==='h11'?1671:1672,941]);
  assert.equal(source.source,'domain_'+id+'.png');
  assert.equal(source.sizing,'cover');
  if(spec.mobile)assert(viewportEqual(source.bounds,spec.width,spec.height),'domain must fill the mobile wings');
  assert(hit);
  return {duration:hold,fade,source,cutinCount:frames.filter(frame=>frame.cut?.hero===id).length};
}

const directOpponent=(hit,actor)=>hit.kind==='damage' && !hit.periodic && !hit.auxiliary &&
  hit.source===actor && hit.target[0]!==actor[0];
const positiveOpponent=(hit,actor)=>hit.amount>0 && directOpponent(hit,actor);
const amountOf=text=>Number(text.replaceAll(',',''));
const originalHit=(hit,expected)=>({
  hp:hit.hp,shield:hit.shield,rage:hit.rage??expected.rage,status:hit.status??expected.status
});

// Compare every visual state transition to the real ordered hit ledger rather
// than recreating damage, shielding or status logic in the test.
function verifyLedger(trace,id,{actor,video=true,collapsed=false,expectedCounts,expectedTargets}={}){
  const plan=trace.plans.findIndex(row=>actor ? row.action.actor===actor : row.action.actor[0]==='a');
  assert(plan>=0,id+' original action was observed');
  const {action,initial}=trace.plans[plan];
  const hits=trace.hits.filter(hit=>hit.hero===id && hit.plan===plan);
  const events=hits.filter(hit=>hit.event);
  const chunks=events.filter(hit=>hit.event.count);
  const verified=new Set(), displayed=new Map();
  const authoritative=structuredClone(initial);
  for(const hit of hits){
    const base=action.hits[hit.index],event=hit.event;
    assert(base,id+' event has an original engine hit');
    assert.equal(hit.target,base.target);
    assert.equal(hit.entry.source,base.source);
    assert.deepEqual(hit.before,authoritative[hit.target],id+' previous visual state');
    assert(hit.after.hp>=0 && hit.after.hp<=hit.before.hp+(hit.kind==='heal'?hit.amount:0),id+' gauge in bounds');
    if(event?.count){
      assert(Number.isInteger(hit.amount) && hit.amount>0);
      assert(positiveOpponent(base,action.actor));
      assert.equal(event.index,hit.index);
      assert.equal(hit.after.hp,hit.before.hp-hit.amount,id+' display HP reduces by presented damage');
      if(hit.after.hp===0)assert(event.targetFinisher && event.commit,id+' death can only occur on the fatal part');
    }
    displayed.set(hit.index,(displayed.get(hit.index) || 0)+hit.amount);
    if(!event || event.commit){
      assert(!verified.has(hit.index),id+' each original hit commits once');
      verified.add(hit.index);
      assert.deepEqual(hit.after,originalHit(base,hit.before),id+' true HP, rage, shield and status are committed');
      assert.equal(hit.entry.status!==undefined,base.status!==undefined);
    }else{
      assert.equal(hit.entry.status,undefined,id+' synthetic hit carries no status transition');
      for(const field of ['shield','rage','status'])
        assert.deepEqual(hit.after[field],hit.before[field],id+' visual hit must preserve '+field);
    }
    authoritative[hit.target]=hit.after;
  }
  assert.equal(verified.size,action.hits.length,id+' all real hit events complete');
  assert.deepEqual(action.hits.map((hit,index)=>displayed.get(index)),action.hits.map(hit=>hit.amount),
    id+' lossless amount per original real event');
  if(!video)assert.equal(events.length,0,id+' fallback preserves the real hit stream');
  if(collapsed){
    const visibleRemainder=events.filter(hit=>hit.event.collapsed);
    assert(visibleRemainder.length && visibleRemainder.every(hit=>!hit.media && hit.time===visibleRemainder[0].time),
      id+' interruption flushes the real remainder in a single frame');
    assert(chunks.every(hit=>!!hit.media),id+' no synthetic sub-hits are continued after interruption');
  }
  const raw=action.hits.filter(hit=>positiveOpponent(hit,action.actor));
  const design=cinematics[id];
  const targetOrder=[...new Set(action.hits.filter(hit=>directOpponent(hit,action.actor)).map(hit=>hit.target))];
  if(video && !collapsed && design.shot){
    const shots=action.hits.map((hit,index)=>({hit,index})).filter(({hit})=>
      directOpponent(hit,action.actor));
    for(const [{hit,index},beat] of shots.map((shot,i)=>[shot,design.cues[i]])){
      const visible=chunks.filter(part=>part.index===index);
      const due=hit.amount>=3?[beat-60,beat-30,beat]:hit.amount===2?[beat-60,beat]:[beat];
      const events=hits.filter(part=>part.index===index);
      assert.deepEqual(events.map(part=>part.due),due,id+' shot keeps its own authored beat');
      assert.equal(visible.length,Math.min(3,hit.amount),id+' actual shot bounds its positive parts');
      assert.equal(events.at(-1).entry.crit,hit.crit,id+' raw shot keeps its critical marker on its main beat');
    }
  }
  const enemyAmounts=Object.fromEntries(raw.map(hit=>[hit.target,
    raw.filter(other=>other.target===hit.target).reduce((sum,other)=>sum+other.amount,0)]));
  const targets=Object.entries(enemyAmounts).map(([key,amount])=>{
    const target=chunks.filter(hit=>hit.target===key);
    if(video && !collapsed){
      const targetRaw=raw.filter(hit=>hit.target===key);
      const expected=design.shot?targetRaw.reduce((sum,hit)=>sum+Math.min(3,hit.amount),0):Math.min(design.cues.length,amount);
      assert.equal(target.length,expected,id+' '+key+' hit count');
      assert.deepEqual(target.map(hit=>hit.event.part),target.map((_,part)=>part));
      assert.deepEqual(target.map(hit=>hit.event.parts),target.map(()=>target.length));
      if(!design.shot){
        const cueSet=design.cues.map(beat=>beat+targetOrder.indexOf(key)*design.stagger);
        assert(target.every(hit=>cueSet.includes(hit.due)),id+' cue belongs to target sheet');
        if(target.length===design.cues.length){
          assert.deepEqual(target.map(hit=>hit.due),cueSet);
          // A single real hit preserves the largest weight at the climactic contact.
          if(targetRaw.length===1)assert.equal(target.at(-1).amount,Math.max(...target.map(hit=>hit.amount)));
        }
        assert(target.at(-1).event.targetFinisher);
      }
      assert.equal(target.reduce((sum,hit)=>sum+hit.amount,0),amount,id+' real total for '+key);
      const crits=target.filter(hit=>hit.entry.crit);
      assert.equal(crits.length,targetRaw.filter(hit=>hit.crit).length,id+' real crit marks');
      if(!design.shot)
        assert(crits.every(hit=>hit.event.part>=Math.floor(target.length/2)),id+' crits occur in the second half');
    }
    return {key,amount,final:authoritative[key],parts:target.map(hit=>({
      index:hit.index,part:hit.event.part,due:hit.due,amount:hit.amount,hp:hit.after.hp,crit:!!hit.entry.crit,
      commit:hit.event.commit,finisher:hit.event.finisher,emphasis:hit.event.emphasis,feedback:hit.feedback
    }))};
  });
  if(expectedTargets!==undefined)assert.equal(targets.length,expectedTargets,id+' real target count');
  if(id==='h06' || id==='h11')
    assert(targets.every(target=>Number(target.key.slice(1))>=3),id+' selects an actual back-row target');
  const healing=hits.filter(hit=>hit.kind==='heal' && hit.amount>0);
  if(id==='h06' && video && !collapsed){
    assert.equal(healing.length,1,'h06 presents one real heal apart from damage');
    const [heal]=healing;
    assert.equal(heal.target,action.actor);
    assert.equal(heal.due,chunks.at(-1).due+108,'h06 heal follows the final hit');
    assert(!heal.event.count,'h06 heal does not extend damage HITS');
  }
  const totals=trace.totals.filter(entry=>entry.plan===plan);
  const counter=totals.filter(entry=>entry.kind==='hits' && /^\d+ HITS?$/.test(entry.value)).map(item=>item.value);
  const values=totals.filter(entry=>entry.kind==='amount').map(item=>amountOf(item.value));
  if(video && !collapsed){
    let sum=0;
    assert.deepEqual(counter,chunks.map((_,i)=>i+1+(i===0?' HIT':' HITS')),id+' HUD updates on every computed contact');
    assert.deepEqual(values,chunks.map(hit=>sum+=hit.amount),id+' HUD total increases by each exact piece');
    if(expectedCounts!==undefined)assert.equal(chunks.length,expectedCounts);
    if(chunks.length){
      const final=chunks.at(-1);
      assert(chunks.slice(0,-1).every(hit=>!hit.finisher));
      assert(final.finisher && final.feedback.wave && final.feedback.split && final.feedback.stop>=65,
        id+' climactic contact has full weight');
      const light=chunks.filter(hit=>hit.event.emphasis==='light' && !hit.entry.crit && !hit.feedback.guardBreak);
      assert(light.length && light.every(hit=>!hit.feedback.wave && !hit.feedback.split && hit.feedback.stop<=65),
        id+' lighter contacts do not stack heavy hitstop');
    }
  }
  return {seen:hits.length,engine:action.hits.length,direct:raw.length,count:chunks.length,counter,values,targets,
    healing:healing.map(({amount,due,target,before,after})=>({amount,due,target,before,after})),
    committed:hits.filter(hit=>!hit.event || hit.event.commit).map(hit=>({
      index:hit.index,kind:hit.kind,amount:hit.amount,collapsed:!!hit.event?.collapsed,
      target:hit.target,status:hit.entry.status,source:hit.entry.source
    }))};
}

function timedHits(active,hits,id,rate){
  return hits.map(hit=>{
    assert(hit.media?.heroId===id,id+' live video at hit');
    const ms=hit.media.presentedMediaTime*1000;
    const queued=active.filter(row=>row.time<hit.time && row.media.presentedMediaTime*1000>=hit.due);
    assert(ms>=hit.due && queued.every(row=>row.media.held),id+' hit uses its cue frame or waits for a prior hitstop');
    assert(ms-hit.due<=Math.max(125,rate*90),id+' media frame offset '+(ms-hit.due));
    return {index:hit.index,due:hit.due,presented:Math.round(ms),offset:Math.round(ms-hit.due),amount:hit.amount,
      target:hit.target,finisher:hit.finisher,stateOnly:!!hit.event?.stateOnly};
  });
}

function measureSupport(trace,id,rate){
  const design=supports[id], plan=trace.plans.findIndex(row=>row.action.actor[0]==='a');
  assert(plan>=0);
  const {action,initial}=trace.plans[plan];
  const hits=trace.hits.filter(hit=>hit.plan===plan), live=trace.frames.filter(frame=>frame.media?.heroId===id);
  const effects=action.hits.map((hit,index)=>({hit,index})).filter(({hit})=>!hit.periodic && hit.kind===design.kind);
  assert.equal(effects.length,design.targets);
  const positive=effects.filter(({hit})=>hit.amount>0);
  assert.equal(positive.length,design.targets,'fixture has positive real support on each intended target');
  const applications=hits.filter(hit=>hit.event?.count), delayed=hits.filter(hit=>hit.event?.stateOnly);
  assert.equal(applications.length,positive.length,id+' one number per actual positive application');
  assert(live.some(frame=>frame.media.framesUploaded>8 && frame.media.alpha>=design.opacity*.85));
  const peakOpacity=Math.max(...live.map(frame=>frame.media.alpha));
  assert(peakOpacity<=design.opacity+.001,id+' CG light remains damped');
  assert(live.every(frame=>!frame.shatter && !frame.fx?.visible && !frame.filters.includes('chromatic')));
  for(const {hit,index} of effects){
    const seen=hits.filter(item=>item.index===index);
    const [first,second]=seen;
    const changedRage=design.rageCue && hit.target!==action.actor && hit.rage!==initial[hit.target].rage;
    assert.equal(seen.length,changedRage?2:1);
    assert.deepEqual(first.before,initial[hit.target]);
    assert(first.event.support && first.event.count && !first.event.stateOnly);
    assert.equal(first.due,design.cue);
    assert.equal(first.amount,hit.amount);
    assert.equal(first.event.commit,!changedRage);
    const original=originalHit(hit,first.before);
    assert.deepEqual(first.after,changedRage ? {...original,rage:first.before.rage} : original);
    if(changedRage){
      assert(second.event.commit && second.event.stateOnly && !second.event.count);
      assert.equal(second.amount,0);
      assert.equal(second.due,design.rageCue);
      assert.deepEqual(second.before,first.after);
      assert.deepEqual(second.after,original);
    }
    if(id==='h04')assert(Number(hit.target.slice(1))<3,'h04 shields only the current front row');
  }
  if(id==='h10')assert(delayed.length>0,'fixture proves the distinct rage wave');
  if(id==='h03')assert(applications.some(hit=>hit.before.status.breakArmor && !hit.after.status.breakArmor),
    'fixture proves h03 restores HP and cleanses on the same beat');
  const totals=trace.totals.filter(row=>row.plan===plan);
  let sum=0;
  assert.deepEqual(totals.filter(row=>row.kind==='amount').map(row=>amountOf(row.value)),
    applications.map(hit=>sum+=hit.amount));
  assert.deepEqual(totals.filter(row=>row.kind==='hits').map(row=>row.value),
    applications.map((_,i)=>i+1+' 次施加'));
  return {peakOpacity,total:sum,applications:applications.length,delayedRage:delayed.length,
    targets:applications.map(hit=>({target:hit.target,amount:hit.amount,before:hit.before,after:hit.after})),
    rage:delayed.map(hit=>({target:hit.target,before:hit.before.rage,after:hit.after.rage})),
    aligned:timedHits(live,[...applications,...delayed],id,rate)};
}

function measureVideo(trace,id,rate){
  const {frames}=trace;
  const active=frames.filter(row=>row.media?.heroId===id && !row.media.mirror);
  const visible=active.filter(row=>row.media.framesUploaded>0 && row.media.alpha>.02);
  assert(visible.length>10,id+' video was presented');
  assert(active.every(row=>row.layering?.stage && row.layering.beforeFlags),id+' video must sit below flags');
  assert(visible.some(row=>row.hud.cards===6 && row.hud.flags===12 && row.hud.total),id+' HUD above video');
  assert(active.every(row=>!row.active.some(fx=>fx.hero===id && fx.role!=='spark')),
    id+' nine-grid burst is omitted on video path');
  assert(visible.some(row=>row.media.currentTime>.3 && row.media.framesUploaded>=5));
  const uploaded=active.filter(row=>row.media.framesUploaded>0);
  assert(uploaded[0].media.alpha<=.05,id+' fade starts at first uploaded video frame');
  const smooth=t=>{
    const x=Math.max(0,Math.min(t,1));
    return x*x*(3-2*x);
  };
  // Headless Chromium can skip the only intermediate frame of an 80ms fade.
  assert(uploaded.every(({media})=>{
    const age=media.presentedMediaTime*1000;
    const intro=smooth((age-media.firstPresentedTime*1000)/80);
    const tail=1-smooth((age-2430)/420);
    return closeTo(media.alpha,intro*tail,.005);
  }),id+' fade-in and final 420ms tail follow sampled decoded times');
  assert(visible.some(row=>row.media.alpha>.96));
  assert(uploaded.some(row=>row.media.presentedMediaTime>=2.57 && row.media.alpha<.62),
    id+' reached its late opacity tail');
  assert(visible.every(row=>row.media.held || closeTo(row.media.playbackRate,rate,.05)));
  const {count:expectedCounts,targets:expectedTargets}=cinematics[id];
  const ledger=verifyLedger(trace,id,{expectedCounts,expectedTargets});
  const hits=trace.hits.filter(hit=>hit.hero===id && hit.actor[0]==='a' && hit.event?.count);
  const aligned=timedHits(active,hits,id,rate);
  assert.equal(hits.at(-1).finisher,true);
  assert(hits.every(hit=>frames.some(row=>row.time===hit.time && row.hud.float>0 && row.hud.total)),
    id+' every visual hit has same-frame text');
  assert(frames.some(row=>row.time===hits.at(-1).time && row.filters.includes('chromatic') &&
    row.filters.includes('shockwave')),id+' final visual hit has same-frame camera effects');
  const first=active[0],last=active.at(-1);
  assert(last.media.presentedMediaTime>=2.73 && last.media.presentedMediaTime<=3.05,
    id+' end media '+last.media.presentedMediaTime);
  const wall=Math.round(last.time-first.time);
  const paused=active.reduce((total,frame,i)=>total+(frame.media.held && i+1<active.length?
    active[i+1].time-frame.time:0),0);
  assert(closeTo(wall-paused,2850/rate,Math.max(350,530/rate)),id+' motion duration '+wall+'ms at '+rate+'×');
  return {rate,wall,paused:Math.round(paused),aligned,ledger,firstAlpha:visible[0].media.alpha,lastAlpha:visible.at(-1).media.alpha,
    framesUploaded:last.media.framesUploaded,lastMedia:last.media.presentedMediaTime};
}

function verifyPixels(frame,request,spec){
  const early=request.at<.3;
  assert(frame.media.currentTime>(early?.12:.3) && frame.media.framesUploaded>=(early?2:5));
  assert(closeTo(frame.media.presentedMediaTime,request.at,.12),request.label+' capture frame');
  const {pixels}=frame;
  assert(pixels.sampled.changed>=100,request.label+' empty Pixi output');
  if(request.color)assert(pixels.colors[request.color]>=12,
    request.label+' missing '+request.color+' CG pixels: '+JSON.stringify(pixels.colors));
  if(request.dark)assert(pixels.sampled.black>=1000,request.label+' need a dark source sample');
  if(spec.width*9>spec.height*16){
    assert(viewportEqual(pixels.canvas,spec.width,spec.height),request.label+' CG canvas covers viewport');
    assert.equal(pixels.feather,0,request.label+' side feather removed on wide canvas');
    if(request.wings ?? !!request.hits){
      assert(pixels.outsideStage.left>=10 && pixels.outsideStage.right>=10,
        request.label+' visible light on both sides of original stage: '+JSON.stringify(pixels));
    }
  }else{
    assert.equal(pixels.feather,1,request.label+' desktop keeps original feather');
    assert(pixels.canvas.every((value,i)=>closeTo(value,pixels.stage[i],1)),
      request.label+' desktop canvas matches the original stage');
    assert(pixels.maxDelta.edge<=3,request.label+' hard horizontal edge: '+JSON.stringify(pixels));
  }
  const [cw,ch]=pixels.canvas.slice(2),[sw,sh]=pixels.source;
  assert(pixels.crop.every((value,i)=>value>0 && value<=1 && Math.abs(pixels.offset[i])+value/2<=.5001),
    request.label+' cover bounds with no exposed edge');
  assert(closeTo(cw/(sw*pixels.crop[0]),ch/(sh*pixels.crop[1]),.002),request.label+' uniform cover scale');
  assert.equal(pixels.maxDelta.black,0,request.label+' source black stays transparent: '+JSON.stringify(pixels));
  if(request.support){
    const {opacity}=supports[frame.media.heroId];
    assert(frame.media.alpha<=opacity+.001,request.label+' limits overlay glow');
    assert(pixels.faces.length>=5,request.label+' uses opaque face-area sample points');
    assert(pixels.faces.every(face=>face.maxChange<=Math.ceil(opacity*255)+2),
      request.label+' softer composite preserves the original face pixels');
  }
}

function verifyImpactHold(trace,id,rate){
  const {frames,hits}=trace;
  const active=frames.filter(frame=>frame.media?.heroId===id);
  const held=active.filter(frame=>frame.media.held);
  assert(held.length>2,id+' stage actively holds decoded attack video');
  assert(active.every(frame=>frame.layering.contact),id+' contacts draw over the CG and below gauges');
  assert(held.every(frame=>frame.hold>0 && (!frame.media.playing || frame.media.playbackRate<.12)),
    id+' video and stage holds agree');

  const frozenPairs=active.slice(1).map((frame,i)=>[active[i],frame]).filter(([a,b])=>
    a.media.held && b.media.held && a.media.presentedMediaTime===b.media.presentedMediaTime);
  assert(frozenPairs.some(([a,b])=>a.clock===b.clock && b.time>a.time &&
    Math.abs(b.media.currentTime-a.media.currentTime)<.019 && Object.entries(b.reactions).some(([key,n])=>{
      const prior=a.reactions[key];
      return prior?.flash>0 && n.flash>0 && Math.abs(n.shakeX-prior.shakeX)>0.01;
    })),id+' stage and video freeze while the target still shakes and flashes');
  const resumes=active.slice(1).filter((frame,i)=>active[i].media.held && !frame.media.held);
  assert(resumes.length>=2,id+' motion resumes between attack holds');
  assert(resumes.every(frame=>closeTo(frame.media.playbackRate,rate,.05)));
  const contacts=hits.filter(hit=>hit.hero===id && hit.event?.count && hit.actor[0]==='a');
  assert(contacts.length>=6 && contacts.every(hit=>hit.feedback.localSpark),
    id+' every decoded CG hit receives a target spark');
  const noncritical=contacts.filter(hit=>!hit.entry.crit && !hit.finisher && hit.event.emphasis==='light');
  assert(noncritical.some(hit=>hit.feedback.stop>=55 && hit.feedback.stop<=65),id+' ordinary CG contact has a perceptible hold');
  assert.equal(contacts.at(-1).feedback.stop,120,id+' finisher uses the full 120ms hold');
  const anchor=held.at(-1).media.anchor;
  const opponents=new Set(contacts.map(hit=>hit.target));
  assert(anchor.x>.5 && anchor.targets.length>0 && anchor.targets.every(key=>opponents.has(key)),
    id+' attack overlay anchors toward actual enemy target positions');
  assert(held.some(frame=>Object.values(frame.reactions).some(unit=>unit.flash>0 && unit.scaleX<1 && unit.scaleY>1)),
    id+' target silhouette briefly compresses and rebounds');
  return {heldFrames:held.length,restoredSpeed:rate,resumes:resumes.length,anchor,
    offsets:held.at(-1).media.offset,lightStops:noncritical.map(hit=>hit.feedback.stop),
    sparks:contacts.length,heavyHold:contacts.at(-1).feedback.stop};
}

function verifyLabels(frame,request){
  assert.equal(frame.hud.combo,request.hits+' HITS');
  const labels=frame.labels.filter(label=>label.opacity>=.65);
  assert(labels.length>=(request.minLabels ?? 2),request.label+' current damage text remains visible');
  const field=frame.numberField;
  for(const label of labels){
    const b=label.bounds;
    assert(b.x>=field.x-1 && b.y>=field.y-1 && b.x+b.width<=field.x+field.width+1,
      request.label+' text stays inside safe battle area: '+JSON.stringify(label));
    for(const gauge of frame.gauges){
      const flag={x:gauge.x-gauge.width/2,y:gauge.y,width:gauge.width,height:gauge.height};
      assert(overlap(flag,b)<=4,request.label+' text avoids health bars');
    }
    for(const other of labels){
      if(other===label)continue;
      assert(overlap(other.bounds,b)<=12,request.label+' numbers remain separated: '+JSON.stringify([label,other]));
    }
  }
}

async function runDomainCinema(browser,origin,spec,{root,out,newCinema,impact,impactBaseline},helpers){
  const {action,panel,battle,geometry,startFullVfxFixture,screenshot,verifyBattleArt}=helpers;
  const context=await browser.newContext({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:spec.dpr,
    isMobile:!!spec.mobile,hasTouch:!!spec.mobile});
  const p=await context.newPage(),issues=[],requests=[];
  const shot=label=>screenshot(p,spec,label);
  const powerSave=spec.name==='power',canvas=spec.name==='canvas',light=powerSave||canvas;
  const fallback=light||spec.file,rate=spec.speed||1;
  const mainFormation=impact?impactFormation:newCinema?newFormation:formation;
  const cgHeroes=newCinema?newFormation:formation.filter(id=>id!=='h06');
  p.setDefaultTimeout(14000);
  p.on('pageerror',e=>issues.push('page: '+e.message));
  p.on('console',m=>{if(m.type()==='error')issues.push('console: '+m.text());});
  p.on('response',r=>{if(r.status()>=400)issues.push(r.status()+' '+r.url());});
  p.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')issues.push('failed: '+r.url());});
  p.on('request',r=>{
    const url=new URL(r.url());
    requests.push(decodeURIComponent(url.pathname));
    if(/^https?:$/.test(url.protocol) && (spec.file || url.origin!==origin))issues.push('external: '+r.url());
  });
  const newRequests=()=>requests.filter(url=>domainRequest.test(url)||crackRequest.test(url)||videoRequest.test(url));
  const noLayers=()=>p.waitForFunction(()=>!document.querySelector('.battle-domain,.battle-shatter'));
  const start=async opts=>{
    const unitOverrides=newCinema || (impact && !impactBaseline && !opts?.screens) ? {
      a0:{status:{freeze:0,curse:0,breakArmor:5,encourage:0,burn:0}}
    } : {};
    await startFullVfxFixture(p,{formation:mainFormation,powerSave,unitOverrides,...opts});
    await p.evaluate(installSceneProbe);
    for(let i=1;i<rate;i++)await battle(p,'speed').click();
  };
  const call=puzzle=>p.evaluate(request=>cinemaProbe.request=request,puzzle);
  const reset=()=>p.evaluate(()=>cinemaProbe.reset());
  const read=()=>p.evaluate(()=>{
    const {frames,hits,contacts,plans,states,totals,quietHits}=cinemaProbe;
    return {frames,hits,contacts,plans,states,totals,quietHits};
  });
  const cast=id=>p.locator('[data-cast="'+mainFormation.indexOf(id)+'"]:enabled').click();
  const shots={};
  async function capture(label,timeout=12000){
    await p.waitForFunction(()=>cinemaProbe.held,null,{timeout});
    try{
      shots[label]=await p.evaluate(()=>{
        const {held:frame}=cinemaProbe;
        const box=node=>{
          const {x,y,width,height}=node.getBoundingClientRect();
          return {x,y,width,height};
        };
        return {...frame,numberField:box(document.querySelector('.battle-numbers')),
          labels:[...document.querySelectorAll('.battle-float.cg-hit,.battle-float.heal,.battle-float.shield')].map(node=>({
            text:node.textContent,opacity:Number(getComputedStyle(node).opacity),target:node.dataset.target,
            part:Number(node.dataset.hitPart),kind:node.classList.contains('heal')?'heal':node.classList.contains('shield')?'shield':'damage',
            bounds:box(node)
          }))};
      });
      await shot(label);
      return shots[label];
    }finally{await p.evaluate(()=>cinemaProbe.resume());}
  }
  async function settle(route='skip'){
    const hitsBefore=await p.evaluate(()=>cinemaProbe.hits.length);
    let final=null;
    if(route==='leave')await p.evaluate(()=>Sky.ui.go('lobby'));
    else {
      if(route!=='already-skipped')await battle(p,'skip').click();
      await p.locator('.battle-result').waitFor();
      const result=await p.evaluate(()=>Sky.battlePage.inspect());
      assert.equal(result.phase,'result');
      assert(!result.vfx.activeVideo,'settlement pauses and retires the active video');
      if(spec.mobile){
        assert.equal(await p.locator('.battle-wide-cg').count(),0,'settlement restores safe-stage clipping');
        const field=await p.locator('.battle-stage').boundingBox();
        const canvas=await p.locator('.battle-stage canvas').boundingBox();
        assert(closeTo(canvas.x,field.x,1) && closeTo(canvas.width,field.width,1),
          'settlement restores the stage-sized canvas');
      }
      assert.equal(await p.locator('.battle-vfx-decoder').count(),0,'settlement releases decoder elements');
      const state=await p.evaluate(()=>cinemaProbe.states.at(-1));
      assert.deepEqual(state.actual,state.expected,'settlement copies final real state');
      final=await p.evaluate(({hitsBefore,state})=>{
        const {quietHits,plans,hits}=cinemaProbe;
        const committed=new Set(hits.filter(hit=>hit.event?.commit).map(hit=>hit.index));
        return {hitsBefore,hitsAfter:state.hits,alive:Object.values(state.actual).filter(unit=>unit.hp>0).length,
          quietHits,expectedQuietHits:plans.at(-1)?.action.hits.filter((_,index)=>!committed.has(index))};
      },{hitsBefore,state});
      await battle(p,'return').click();
      await action(p,'home').click();
    }
    await noLayers();
    const retired=await p.evaluate(()=>cinemaProbe.retired);
    assert.deepEqual(retired,{disposed:true,canvasRemoved:true,decoders:0});
    return final;
  }

  try{
    if(spec.mobile){
      const cdp=await context.newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:44,right:35,top:0,bottom:0}});
    }
    await p.goto(spec.file?pathToFileURL(path.join(root,'index.html')).href:origin+'/index.html');
    await p.locator('.route-tile').waitFor();
    if(newCinema)await p.evaluate(()=>{
      // This fixture compares the original h07 clips with their authored
      // pixel probes. The Wangshu suite covers the Flow and awakened media.
      const wangshu=Sky.chibiAnim?.h07;
      if(!wangshu)return;
      delete wangshu.ultVideo;
      delete wangshu.vfxVideo;
    });
    await p.locator('.backdrop.current').evaluate(img=>img.decode());
    await p.waitForFunction(()=>document.querySelector('.lobby-video.is-playing'));
    assert.deepEqual(newRequests(),[],'no new art requests at idle lobby startup');
    const lobbyNewRequests=newRequests().length;
    const weapons=spec.name==='desktop' && !newCinema && !impact?await verifyWeapons(p,spec,helpers):null;
    assert.deepEqual(newRequests(),[],'menus keep cinema art off the network');
    const stage=await geometry(p,spec);
    await start();
    const ready=await p.evaluate(()=>Sky.battlePage.inspect());
    assert.equal(ready.renderer,canvas?'canvas2d':'pixi-webgl');
    assert.equal(ready.cinema.supported,!light);

    const rally={};
    if(impact && !fallback){
      if(!impactBaseline){
        await p.waitForFunction(ids=>ids.every(id=>Sky.battlePage.inspect().vfx.vfxVideos?.includes(id)),
          [...Object.keys(impactMoments),'h03']);
        for(const id of [...Object.keys(impactMoments),'h03']){
          await reset();
          await cast(id);
          const {cut}=await readCut(p,id);
          await cut.locator('.battle-cut-skip').click();
          await p.locator('#bleed .battle-domain[data-hero="'+id+'"]').waitFor({state:'attached'});
          await noLayers();
          const trace=await read();
          if(supports[id]){
            const active=trace.frames.filter(frame=>frame.media?.heroId===id);
            const anchor=active.at(-1).media.anchor;
            assert(anchor.x<.5 && anchor.targets.length>0 && anchor.targets.every(target=>target.startsWith('a')),
              'support overlays focus on actual allied targets');
            assert(active.every(frame=>!frame.media.held),'healing glow has no attack hitstop');
            rally[id]={anchor,support:measureSupport(trace,id,rate)};
          }else{
            rally[id]={video:measureVideo(trace,id,rate),feedback:verifyImpactHold(trace,id,rate)};
            assert(rally[id].video.wall<2850/rate+1000,id+' hard wall-clock budget');
          }
        }
        rally.ordinary=(await read()).contacts.find(item=>!item.ultimate && !item.impact.critical)?.impact;
        if(!rally.ordinary){
          await p.waitForFunction(()=>cinemaProbe.contacts.some(item=>!item.ultimate && !item.impact.critical));
          rally.ordinary=(await read()).contacts.find(item=>!item.ultimate && !item.impact.critical).impact;
        }
        assert(rally.ordinary.hold>=45 && rally.ordinary.hold<=49,'ordinary contact adds a light 45–49ms hold');
        await settle();
        if(out && rate===1)await start({screens:true});
      }

      if(out && rate===1){
        for(const [id,at] of Object.entries(impactMoments)){
          await reset();
          await call({kind:'impact-frame',hero:id,at,baseline:!!impactBaseline});
          await cast(id);
          const {cut}=await readCut(p,id);
          await cut.locator('.battle-cut-skip').click();
          const label='impact-'+(impactBaseline?'before-':'after-')+id;
          const sample=await capture(label);
          verifyPixels(sample,{at,label},spec);
          if(!impactBaseline)assert(sample.impact?.localSpark && sample.pixels.localPixels?.brightened>=5,
            label+' matched frame paints the restored local impact at the actual chest '+JSON.stringify(sample.pixels.localPixels));
          await p.locator('#bleed .battle-domain[data-hero="'+id+'"]').waitFor({state:'attached'});
          await noLayers();
        }
        await settle();
      }

      if(!impactBaseline){
        await start();
        await call({kind:'skip-hitstop',hero:'h01'});
        await cast('h01');
        const {cut}=await readCut(p,'h01');
        await cut.locator('.battle-cut-skip').click();
        await p.locator('.battle-result').waitFor();
        const skipped=await p.evaluate(()=>cinemaProbe.skipped);
        assert(skipped?.remaining>0 && skipped.hits>0,'skip happened inside a real production hitstop');
        const result=await settle('already-skipped');
        assert.deepEqual(result.quietHits,result.expectedQuietHits,'skip flushes original queued HP/rage/ward once');
        assert.equal(result.hitsAfter,skipped.hits,'skip emits no additional hit sprites');
        rally.skipHeld={...skipped,quiet:result.quietHits.length,alive:result.alive};
      }
    }else if(fallback){
      const hero=newCinema?'h05':'h01';
      await call({kind:'fallback',hero});
      await cast(hero);
      const {cut}=await readCut(p,hero,{fallback:light});
      await cut.locator('.battle-cut-skip').click();
      await capture('cinema-fallback');
      await p.waitForFunction(hero=>cinemaProbe.hits.some(hit=>hit.hero===hero && hit.finisher),hero);
      const trace=await read();
      assert(trace.frames.every(f=>!f.media && !f.shatter && !f.fx?.visible));
      assert(trace.frames.some(f=>f.active.some(fx=>fx.hero===hero)),'the nine-grid fallback is visible');
      if(light)assert.deepEqual(newRequests(),[],'power save and Canvas2D request no heavy cinema art');
      assert(!requests.some(url=>videoRequest.test(url)),'file and light modes avoid the CG decoder');
      rally[hero]={fallback:true,ledger:verifyLedger(trace,hero,{video:false})};
      if(powerSave)assert(trace.frames.every(frame=>frame.hold===0) &&
        trace.contacts.every(hit=>hit.impact.hold===0),'power mode never pauses the battle clock');
      await settle();
    }else{
      const readyDomains=new Set(requests.filter(url=>domainRequest.test(url)).map(url=>url.split('/').at(-1)));
      assert.deepEqual([...readyDomains].sort(),mainFormation.map(id=>'domain_'+id+'.png').sort());
      await p.waitForFunction(ids=>ids.every(id=>Sky.battlePage.inspect().vfx.vfxVideos?.includes(id)),cgHeroes);
      for(const id of cgHeroes){
        await reset();
        await cast(id);
        const {cut,actual}=await readCut(p,id);
        if(spec.mobile && id==='h01'){
          assert(actual.sides.some(side=>side.matte && side.mask.includes('gradient')));
          await shot('cinema-cutin-'+id);
        }
        if(spec.name==='desktop' && id==='h01')await cut.waitFor({state:'detached',timeout:6000});
        else await cut.locator('.battle-cut-skip').click();
        await p.locator('#bleed .battle-domain[data-hero="'+id+'"]').waitFor({state:'attached'});
        await noLayers();
        await p.waitForFunction(id=>cinemaProbe.frames.at(-1)?.domain===null &&
          cinemaProbe.frames.some(frame=>frame.domain?.id===id && frame.domain.phase==='fading'),id);
        const trace=await read();
        const domain=measureDomain(trace,id,spec,2850/rate-100);
        rally[id]=supports[id] ? {cut:actual,domain,support:measureSupport(trace,id,rate)} :
          {cut:actual,domain,video:measureVideo(trace,id,rate)};
      }
      await settle();

      if(rate===1){
        await start();
        for(const id of cgHeroes){
          await reset();
          await call({kind:'video',hero:id,...videoShots[id][0]});
          await cast(id);
          const {cut}=await readCut(p,id);
          await cut.locator('.battle-cut-skip').click();
          for(const [i,shot] of videoShots[id].entries()){
            if(i)await call({kind:'video',hero:id,...shot});
            const frame=await capture(shot.label);
            verifyPixels(frame,shot,spec);
            if(shot.hits)verifyLabels({...frame,labels:frame.labels.filter(label=>label.kind==='damage' ||
              shot.heal && label.kind==='heal')},shot);
            if(shot.heal)assert(frame.labels.some(label=>label.kind==='heal' && /\+\d+/.test(label.text)),
              'h06 shows a separate green healing amount');
            if(shot.applications){
              const kind=supports[id].kind;
              const labels=frame.labels.filter(label=>label.kind===kind && label.opacity>.6);
              assert.equal(labels.length,shot.applications,'one readable support popup per real target');
              assert(labels.every(label=>label.bounds.y>=frame.numberField.y && label.bounds.x>=frame.numberField.x-1),
                'support numbers stay within the visible play area');
            }
          }
          await noLayers();
        }
        await settle();
      }

      if(spec.name==='desktop' && newCinema){
        const soloEnemy=Object.fromEntries(Array.from({length:6},(_,slot)=>['e'+slot,{hp:slot===5?20:0}]));
        await start({unitOverrides:soloEnemy});
        await cast('h05');
        const shortBurst=await readCut(p,'h05');
        await shortBurst.cut.locator('.battle-cut-skip').click();
        await p.locator('.battle-result').waitFor();
        const shortened=verifyLedger(await read(),'h05',{expectedCounts:3,expectedTargets:1});
        assert.equal(shortened.direct,1,'terminal kill does not invent three more shots');
        assert.equal(shortened.values.at(-1),20);
        rally.shortenedBurst=shortened;
        await battle(p,'return').click();
        await action(p,'home').click();

        const lowRage=Object.fromEntries(Array.from({length:5},(_,slot)=>['a'+slot,{rage:25+slot*6}]));
        await start({unitOverrides:lowRage});
        await cast('h10');
        const moonCut=await readCut(p,'h10');
        await moonCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>Sky.battlePage.inspect()?.vfx.activeVideo?.presentedMediaTime>=1.25);
        const partial=await read();
        assert.equal(partial.hits.filter(hit=>hit.event?.count).length,6);
        assert(partial.hits.every(hit=>!hit.event?.stateOnly));
        const result=await settle();
        assert.equal(result.hitsBefore,result.hitsAfter,'skip does not replay an already shown support number');
        assert.equal(result.quietHits.length,5,'skip commits remaining actual ally rage snapshots once');
        assert.deepEqual(result.quietHits,result.expectedQuietHits);
        rally.supportSkip=result;

        await start({unitOverrides:lowRage});
        await cast('h10');
        const recoveringCut=await readCut(p,'h10');
        await recoveringCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>Sky.battlePage.inspect()?.vfx.activeVideo?.presentedMediaTime>=1.25);
        const stopAt=await p.locator('.battle-vfx-decoder[src*="vfx_h10.mp4"]').evaluate(video=>{
          video.pause();return video.currentTime;
        });
        await p.waitForFunction(()=>cinemaProbe.hits.filter(hit=>hit.hero==='h10' && hit.event?.collapsed).length===5);
        const recovery=await read();
        const healed=recovery.hits.filter(hit=>hit.event?.count);
        const restored=recovery.hits.filter(hit=>hit.event?.collapsed);
        assert.equal(healed.length,6,'interruption never replays HP gains');
        assert(restored.every(hit=>hit.amount===0 && hit.after.hp===hit.before.hp && hit.after.rage>hit.before.rage));
        assert(!recovery.frames.some(frame=>frame.active.some(fx=>fx.hero==='h10')),
          'interruption does not launch a second copy of delivered healing artwork');
        rally.supportInterrupted={stopAt,healed:healed.length,restored:restored.map(hit=>({
          target:hit.target,amount:hit.amount,before:hit.before,after:hit.after
        }))};
        await settle();
      }

      if(spec.name==='desktop' && !newCinema){
        await p.evaluate(()=>{window.cinemaOriginalIds=Sky.vfxVideoIds;Sky.vfxVideoIds=Sky.vfxVideoIds.filter(id=>id!=='h06');});
        await start();
        await call({kind:'domain',hero:'h06'});
        await cast('h06');
        const {cut}=await readCut(p,'h06');
        await cut.locator('.battle-cut-skip').click();
        const sample=await capture('cg-h06-atlas-fallback');
        assert(!sample.media && sample.active.some(fx=>fx.hero==='h06'),'unconfigured h06 plays atlas');
        await settle();
        await p.evaluate(()=>{Sky.vfxVideoIds=window.cinemaOriginalIds;delete window.cinemaOriginalIds;});

        await start();
        await p.evaluate(()=>{
          const clip=[...document.querySelectorAll('.battle-vfx-decoder')]
            .find(video=>video.src.includes('/vfx_h08.mp4'));
          Object.defineProperty(clip,'readyState',{configurable:true,get:()=>1});
        });
        await call({kind:'domain',hero:'h08'});
        await cast('h08');
        const coldCut=await readCut(p,'h08');
        await coldCut.cut.locator('.battle-cut-skip').click();
        const cold=await capture('cg-h08-not-ready-fallback');
        assert(!cold.media && cold.active.some(fx=>fx.hero==='h08'),'unready original CG plays atlas');
        await settle();

        await start();
        await p.evaluate(()=>{
          const clip=document.querySelector('.battle-vfx-decoder[src*="vfx_h09.mp4"]');
          clip.requestVideoFrameCallback=()=>0;
        });
        await cast('h09');
        const firstUploadCut=await readCut(p,'h09');
        await firstUploadCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>cinemaProbe.frames.some(frame=>frame.media?.heroId==='h09'));
        await p.waitForFunction(()=>cinemaProbe.hits.some(hit=>hit.hero==='h09' && hit.finisher));
        const firstUpload=await read();
        assert(firstUpload.frames.every(frame=>!frame.media?.framesUploaded),'no fake uploaded frames');
        assert(firstUpload.frames.some(frame=>frame.active.some(fx=>fx.hero==='h09')),'first upload fallback plays the atlas');
        rally.firstUpload=verifyLedger(firstUpload,'h09',{video:false,expectedTargets:6});
        await settle();

        for(const {id,options,count,label} of [
          {id:'h08',options:{unitOverrides:{e2:{hp:0}}},count:12,label:'twoTargets'},
          {id:'h01',options:{unitOverrides:{e0:{hp:7}}},count:7,label:'lowHp'},
          {id:'h01',options:{unitOverrides:{e0:{shield:5000}}},count:0,label:'fullShield'},
          {id:'h01',options:{shield:true},count:9,label:'partialShield'},
          {id:'h02',options:{unitOverrides:{e5:{hp:0}}},count:20,label:'fiveIceTargets'},
          {id:'h09',options:{unitOverrides:{e2:{shield:5000}}},count:20,label:'shieldedFireTarget'},
          {id:'h11',options:{unitOverrides:{e4:{hp:1300}}},count:6,label:'moonExecute'}
        ]){
          await start(options);
          await cast(id);
          const {cut}=await readCut(p,id);
          await cut.locator('.battle-cut-skip').click();
          await p.locator('#bleed .battle-domain[data-hero="'+id+'"]').waitFor({state:'attached'});
          await noLayers();
          const ledger=verifyLedger(await read(),id,{expectedCounts:count});
          if(label==='fullShield'){
            assert.equal(ledger.engine,6,'three fully blocked strikes each have one real shield reflection');
            assert.deepEqual(ledger.values,[],'blocked strikes never count as damage');
          }
          if(label==='partialShield'){
            assert.equal(ledger.committed.filter(event=>event.target==='a0').length,1,'shield reflects exactly once');
            assert(ledger.targets.some(target=>target.parts.some(part=>part.feedback.guardBreak && part.feedback.stop>=65)),
              'the real shield break plays a heavy hold');
          }
          if(label==='fiveIceTargets')assert.deepEqual(ledger.targets.map(target=>target.key),['e0','e1','e2','e3','e4']);
          if(label==='shieldedFireTarget'){
            assert.deepEqual(ledger.targets.map(target=>target.key),['e0','e1','e3','e4','e5']);
            assert.equal(ledger.committed.filter(event=>event.target==='a'+formation.indexOf('h09')).length,1);
            assert(ledger.committed.some(event=>event.target==='e2' && event.amount===0 && event.status?.burn));
          }
          if(label==='moonExecute'){
            assert.equal(ledger.engine,2,'execution adds a second real strike to the same target');
            assert.deepEqual(ledger.targets.map(target=>target.key),['e4']);
            assert.deepEqual(ledger.committed.map(event=>event.index),[0,1]);
            assert.equal(ledger.committed.at(-1).status.curse,2);
          }
          rally[label]=ledger;
          await settle();
        }

        await start({shield:true});
        await cast('h01');
        const stalledCut=await readCut(p,'h01');
        await stalledCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>Sky.battlePage.inspect()?.vfx.activeVideo?.presentedMediaTime>=.48);
        const clip=await p.locator('.battle-vfx-decoder[src*="vfx_h01.mp4"]').evaluate(video=>{
          video.pause();return video.currentTime;
        });
        await p.waitForFunction(()=>cinemaProbe.hits.some(hit=>hit.hero==='h01' && hit.finisher));
        const stalled=await read();
        assert(stalled.frames.some(frame=>frame.active.some(fx=>fx.hero==='h01')));
        const interrupted=verifyLedger(stalled,'h01',{collapsed:true});
        assert(interrupted.count>=1 && interrupted.count<9,'interruption happened before the final real hit');
        rally.stalled={pausedAt:clip,ledger:interrupted};
        await settle();

        await start();
        await cast('h08');
        const skipCut=await readCut(p,'h08');
        await skipCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>Sky.battlePage.inspect()?.vfx.activeVideo?.presentedMediaTime>=.4);
        const final=await settle();
        assert(final.hitsBefore>0 && final.hitsBefore<18);
        assert.equal(final.hitsBefore,final.hitsAfter,'skip does not emit more visible hits');
        assert.equal(final.quietHits.length,3,'skip settles all three pending real target hits');
        assert.deepEqual(final.quietHits,final.expectedQuietHits,'skip commits each pending original snapshot once');
        rally.skipWhileActive=final;

        await start();
        await cast('h02');
        const iceCut=await readCut(p,'h02');
        await iceCut.cut.locator('.battle-cut-skip').click();
        await p.waitForFunction(()=>Sky.battlePage.inspect()?.vfx.activeVideo?.presentedMediaTime>=1.1);
        const iceFinal=await settle();
        assert(iceFinal.hitsBefore>0 && iceFinal.hitsBefore<24);
        assert.equal(iceFinal.hitsBefore,iceFinal.hitsAfter,'skip creates no more composite ice contacts');
        assert.equal(iceFinal.quietHits.length,6,'skip commits all six ice target snapshots once');
        assert.deepEqual(iceFinal.quietHits,iceFinal.expectedQuietHits);
        rally.iceSkip=iceFinal;

        await start({
          encounter:'arena',enemyRage:true,formation:['h01','h02','h04','h05','h06','h10']
        });
        const mirrorShot={kind:'video',hero:'h08',at:1.05,color:'cyan',mirror:true,label:'cg-h08-enemy-mirror'};
        await call(mirrorShot);
        const mirrored=await capture(mirrorShot.label,22000);
        verifyPixels(mirrored,mirrorShot,spec);
        assert.equal(mirrored.media.mirror,true);
        assert(requests.some(url=>url.endsWith('/vfx_h08.mp4')),'arena loads CG for an enemy not in formation');
        const actor=(await read()).hits.find(hit=>hit.hero==='h08' && hit.actor[0]==='e')?.actor;
        assert(actor,'mirrored video emits opponent hits');
        await p.waitForFunction(actor=>{
          const {plans,hits}=cinemaProbe;
          const plan=plans.findIndex(row=>row.action.actor===actor);
          if(plan<0)return false;
          const committed=new Set(hits.filter(hit=>hit.plan===plan && (!hit.event || hit.event.commit)).map(hit=>hit.index));
          return committed.size===plans[plan].action.hits.length;
        },actor);
        const enemy=verifyLedger(await read(),'h08',{actor,expectedCounts:18});
        rally.enemy=enemy;
        await settle('leave');
      }
    }
    const embedded=spec.file?await verifyBattleArt(p):null;
    const offlineActorPacks=requests.flatMap(url=>/\/(offline-(?:textures|poses)\.js)$/.exec(url)?.[1] || []).sort();
    assert.deepEqual(offlineActorPacks,spec.file ? ['offline-poses.js','offline-textures.js'] : []);
    assert.deepEqual(requests.filter(url=>crackRequest.test(url)),[],'disabled crack never requested');
    assert.equal(await p.locator('.battle-shatter').count(),0);
    assert.deepEqual([...new Set(issues)],[]);
    return {name:spec.name,stage,rate,renderer:ready.renderer,resolution:ready.resolution,fallback,lobbyNewRequests,
      requestedDomains:[...new Set(requests.filter(url=>domainRequest.test(url)).map(url=>url.split('/').at(-1)))].sort(),
      requestedClips:[...new Set(requests.filter(url=>videoRequest.test(url)).map(url=>url.split('/').at(-1)))].sort(),
      crackRequests:requests.filter(url=>crackRequest.test(url)).length,weapons,rally,shots,embedded,offlineActorPacks,errors:issues};
  }catch(error){
    const diagnostic=await p.evaluate(()=>({state:window.Sky?.battlePage?.inspect(),
      last:window.cinemaProbe?.frames.slice(-2),request:window.cinemaProbe?.request,held:window.cinemaProbe?.held})).catch(()=>null);
    if(out)await shot('cinema-failure').catch(()=>{});
    throw new Error(spec.name+' '+error.message+'\n'+JSON.stringify({diagnostic,issues:[...new Set(issues)]}),{cause:error});
  }finally{await context.close();}
}

module.exports={runDomainCinema};
