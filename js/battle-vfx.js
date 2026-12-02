(() => {
  'use strict';
  const Sky=window.Sky, P=window.PIXI;
  const cells=3, cell=418, size=cells*cell;
  const supportOpacity=.65;
  const emberTailMs=1300;
  const emberFlashMs=80, emberRingMs=320;
  const emberGroups=[
    {size:[4,7],lifeMs:350,delayMs:20,speed:1.4,lift:.038,gravity:.032,stretch:.004,opacity:1,textures:['hard','streak']},
    {size:[6,10],lifeMs:800,delayMs:60,speed:.8,lift:.046,gravity:.26,stretch:.0016,opacity:.88,textures:['soft','hard']},
    {size:[12,20],lifeMs:emberTailMs,delayMs:0,speed:.45,lift:.029,gravity:.026,stretch:0,opacity:.32,textures:['puff'],normal:true}
  ];
  const videoDefaults={duration:2850,beats:[260,1080,1920]};
  const comboVideo=(cues,weights,stagger)=>({
    duration:videoDefaults.duration,beats:cues,presentation:{cues,weights,stagger}
  });
  const supportVideo=(beats,applyAt,opacity,rageAt)=>({
    duration:videoDefaults.duration,beats,support:{applyAt,opacity,rageAt}
  });
  const awakenedStages=[
    {part:'slash',start:0,end:540,cue:320,width:.95,angle:-.52,direction:1},
    {part:'slash',start:460,end:1060,cue:720,width:.95,angle:.58,direction:-1},
    {part:'rift',start:880,end:1960,cue:1120,width:.79},
    {part:'ring',start:1160,end:2100,cue:1480,width:.82}
  ];
  const awakenedBeats=awakenedStages.map(stage=>stage.cue);
  const awakenedSpec={
    duration:awakenedStages.at(-1).end,beats:awakenedBeats,
    presentation:{cues:awakenedBeats,weights:[18,22,25,35],stagger:0,accent:awakenedBeats[2]}
  };
  const configuredComboVideo=({beats,weights,durationMs,fadeOutStartMs})=>({
    ...comboVideo(beats,weights,0),duration:durationMs,fadeOutStartMs
  });
  const vfxVideoSpecs={
    h01:{...videoDefaults,earlyFinish:true,presentation:{
      cues:[240,370,880,1020,1160,1300,1760,1900,2060], weights:[7,8,9,10,11,11,12,14,18],
      stagger:0, accent:1020
    }},
    h02:comboVideo([900,1200,1500,1950],[16,18,22,44],25),
    h03:supportVideo([1000,1800],1000,.34),
    h04:supportVideo([1100,1750],1750,.29),
    h05:{...videoDefaults,beats:[1000,1166,1500,1833],awakenedBeats:[1000,1166,1500,1583,1833],earlyFinish:true,presentation:{
      shotOffsets:[-60,-30,0],weights:[21,29,50],finalWeights:[17,23,60]
    }},
    h06:comboVideo([950,1120,1280,1460,1640,1850],[10,11,13,16,19,31],0),
    h07:comboVideo([950,1250,1550,2050],[16,18,22,44],25),
    h08:{...videoDefaults,beats:[200,1020,1860],presentation:{
      cues:[200,540,960,1180,1560,1880], weights:[11,12,14,15,16,32], stagger:35
    }},
    h09:comboVideo([950,1280,1600,1980],[16,18,22,44],25),
    h10:supportVideo([1000,1450,2000],1000,.34,2000),
    h11:comboVideo([208,500,916,1291,1583,2000],[11,12,13,15,17,32],35)
  };
  // Positions of the authored contact light, measured on the source frame.
  const videoContact={
    h01:[.54,.56],h05:[.73,.69],h11:[.48,.55]
  };
  const videoKeyVertex=`
    attribute vec2 aVertexPosition, aTextureCoord;
    uniform mat3 translationMatrix, projectionMatrix;
    varying mediump vec2 vUV;
    void main() {
      vec3 position = projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0);
      gl_Position = vec4(position.xy, 0.0, 1.0);
      vUV = aTextureCoord;
    }`;
  const videoKeyFragment=`
    precision mediump float;
    varying mediump vec2 vUV;
    uniform sampler2D uFrame;
    uniform vec2 uCrop, uOffset, uFocus;
    uniform float uAlpha, uMirror, uEdgeFeather, uFalloff;
    void main() {
      vec2 uv = 0.5 + (vUV - 0.5) * uCrop + uOffset;
      uv.x = mix(uv.x, 1.0 - uv.x, uMirror);
      vec3 sampleColor = texture2D(uFrame, uv).rgb;
      float peak = max(sampleColor.r, max(sampleColor.g, sampleColor.b));
      float key = smoothstep(0.035, 0.10, peak);
      float feather = smoothstep(0.0, 0.04, vUV.x) * smoothstep(0.0, 0.04, 1.0 - vUV.x);
      float edge = mix(1.0, feather, uEdgeFeather);
      vec3 light = clamp((sampleColor - 0.028) * 1.09, 0.0, 1.0);
      float coverage = max(light.r, max(light.g, light.b));
      float falloff = smoothstep(0.22, 0.61, length((vUV - uFocus) * vec2(1.0, 0.7)));
      gl_FragColor = vec4(light, coverage) * (key * edge * uAlpha * (1.0 - uFalloff * falloff));
    }`;
  const emberColors={ink:0xc18aff,ice:0x8fefff,water:0x69ebcd,light:0xffdf87,
    gear:0xffae61,blood:0xff698f,thunder:0x75bfff,fire:0xff8449};
  const groundAuraPulseMs=600, groundAuraFadeMs=240;
  const groundSyncPeriod=2000, groundSyncMs=260;
  const canvases=new Map();
  const bound=(value,min,max)=>Math.max(min,Math.min(max,value));
  const smooth=(start,end,value)=>{
    const t=bound((value-start)/(end-start),0,1);
    return t*t*(3-2*t);
  };
  function hash01(n){
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return ((n^(n>>>16))>>>0)/0x100000000;
  }
  function mixTint(tint,target,ratio){
    const channel=shift=>{
      const value=(tint>>>shift)&255;
      const channelTarget=(target>>>shift)&255;
      return Math.round(value+(channelTarget-value)*ratio);
    };
    return (channel(16)<<16)|(channel(8)<<8)|channel(0);
  }
  function groundAuraPulseTurn(p){
    // Integrate the pulse speed so the main ring keeps its angle when the boost ends.
    return 1.2*groundAuraPulseMs/1000*p*(1-p*.5);
  }
  function integerParts(amount,slots) {
    const weight=slots.reduce((sum,slot)=>sum+slot.weight,0);
    const rest=amount-slots.length;
    const shares=slots.map((slot,index)=>{
      const numerator=rest*slot.weight;
      return {index,amount:1+Math.floor(numerator/weight),remainder:numerator%weight};
    });
    const leftover=amount-shares.reduce((sum,share)=>sum+share.amount,0);
    const order=[...shares].sort((a,b)=>b.remainder-a.remainder || b.index-a.index);
    for(let i=0;i<leftover;i++)order[i].amount++;
    return shares.map(share=>share.amount);
  }

  function divideCues(positive,cues) {
    const total=positive.reduce((sum,{hit})=>sum+hit.amount,0);
    const count=Math.min(total,cues.length);
    // A low-HP target still reaches the last visual beat, with no zero-valued popups.
    const slots=Array.from({length:count},(_,i)=>cues[count===1 ? cues.length-1 :
      Math.round(i*(cues.length-1)/(count-1))]);
    const prefix=[0];
    for(const slot of slots)prefix.push(prefix.at(-1)+slot.weight);
    let used=0,damage=0;
    return positive.map(({hit},index)=>{
      damage+=hit.amount;
      const left=positive.length-index-1;
      let best=Math.max(used+1,count-(total-damage)), mismatch=Infinity;
      const ideal=prefix.at(-1)*damage/total;
      for(let end=best;end<=Math.min(count-left,used+hit.amount);end++){
        const difference=Math.abs(prefix[end]-ideal);
        if(difference<mismatch){best=end;mismatch=difference;}
      }
      const part=slots.slice(used,best);
      used=best;
      return part;
    });
  }
  const statuses=['status_shield','status_freeze','status_curse','status_heal_ring'];
  // Reuse the original sheets and apply a sprite tint at draw time. Both
  // entrances share the same donor textures and individual hit timing.
  const variants={
    h07:{atlas:'h02',projectile:'h01',tint:0xd5a7ff,layout:{groupScale:.55,stagger:65}},
    h08:{atlas:'h05',projectile:'h05',tint:0xa4deff,layout:{mode:'group',scale:.30,groupScale:.52,stagger:72}},
    h09:{atlas:'h04',projectile:'h04',tint:0xffad69,layout:{kind:'damage',mode:'group',scale:.32,groupScale:.60,stagger:68}},
    h10:{atlas:'h03',projectile:'h03',tint:0xa9e8ff,layout:{groupScale:.53}},
    h11:{atlas:'h06',projectile:'h06',tint:0xff99bb,layout:{scale:.44}},
    enemy_boss_mech:{atlas:'h05',projectile:'h05',tint:0xc2aaff,layout:{mode:'group',scale:.30,groupScale:.52}},
    enemy_vanguard:{atlas:'h04',projectile:'h04',tint:0xc4a8ff},
    enemy_caster:{atlas:'h02',projectile:'h01',tint:0xc5a1ff},
    enemy_striker:{atlas:'h06',projectile:'h05',tint:0xffb8ab}
  };

  function lightBounds(rgba,tileX,tileY){
    let left=cell-1,right=0,top=cell-1,bottom=0;
    // The outer texel of each cell is cleared by lightCanvas.
    for(let y=1;y<cell-1;y++){
      const row=((tileY+y)*size+tileX)*4+3;
      let first=1;
      while(first<cell-1 && !rgba[row+first*4])first++;
      if(first===cell-1)continue;
      if(first<left)left=first;
      if(y<top)top=y;
      bottom=y;
      let last=cell-2;
      while(last>right && !rgba[row+last*4])last--;
      if(last>right)right=last;
    }
    if(bottom===0)return {x:2,y:2,width:2,height:2};
    // Keep two transparent texels around the visible light for linear sampling.
    const x=Math.max(0,left-2), y=Math.max(0,top-2);
    return {x,y,width:Math.min(cell,right+3)-x,height:Math.min(cell,bottom+3)-y};
  }

  async function lightCanvas(url,sequence){
    if(!canvases.has(url)){
      const pending=(async()=>{
        const image=new Image();
        image.src=url;
        await image.decode();
        const width=image.naturalWidth,height=image.naturalHeight;
        if(sequence && (width!==size || height!==size))throw new Error('Unexpected VFX atlas size');
        const canvas=document.createElement('canvas');
        canvas.width=width; canvas.height=height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const pixels=ctx.getImageData(0,0,width,height), rgba=pixels.data;
        // The Pixi canvas sits over a CSS scene. Give the light an alpha channel
        // in memory so additive black cannot cover that backdrop.
        for(let i=0;i<rgba.length;i+=4){
          const peak=Math.max(rgba[i],rgba[i+1],rgba[i+2]);
          if(peak<=8){rgba[i+3]=0;continue;}
          const straight=255/peak;
          rgba[i]*=straight; rgba[i+1]*=straight; rgba[i+2]*=straight;
          rgba[i+3]*=(peak-8)/247;
        }
        ctx.putImageData(pixels,0,0);
        // Keep exact 418px UV rectangles with a transparent border for linear sampling.
        for(let edge=0;sequence && edge<=size;edge+=cell){
          ctx.clearRect(edge-1,0,2,size);
          ctx.clearRect(0,edge-1,size,2);
        }
        const bounds=sequence ? Array.from({length:cells*cells},(_,i)=>
          lightBounds(rgba,i%cells*cell,Math.floor(i/cells)*cell)) : null;
        return {canvas,bounds};
      })();
      canvases.set(url,pending);
      pending.catch(()=>canvases.delete(url));
    }
    return canvases.get(url);
  }

  function lightSprite(texture,blendMode=P.BLEND_MODES.ADD){
    const sprite=new P.Sprite(texture);
    sprite.anchor.set(.5);
    sprite.eventMode='none';
    sprite.blendMode=blendMode;
    return sprite;
  }
  function unitAnchor(n,w,h){
    // Use the body position in battle-camera space, including lunges and knockback.
    const pose=n.pose;
    const height=pose ? pose.size*Math.abs(pose.sy) : h*.204*n.magnification*n.depth;
    return {x:pose?.x ?? (n.x+n.dx)*w, y:pose?.y ?? (n.y+n.dy)*h, height};
  }

  class BattleVfx {
    constructor(layer,renderer,nodes,groundLayer,screenLayer,host){
      this.layer=layer;
      this.groundLayer=groundLayer || layer;
      this.screenLayer=screenLayer;
      this.groundAuras=new Map();
      this.opening=null;
      this.groundSyncStart=null;
      if(this.screenLayer){
        this.groundAuraLayer=new P.Container();
        this.groundAuraLayer.eventMode='none';
        this.groundLayer.addChildAt(this.groundAuraLayer,0);
      }
      this.host=host;
      this.renderer=renderer;
      this.nodes=nodes;
      this.units=Object.values(nodes);
      this.atlases=new Map();
      this.artTextures=new Map();
      this.active=new Set();
      this.embers=new Set();
      this.emberTextures=new Map();
      this.emberBurstSequence=0;
      this.flights=new Set();
      this.statuses=new Map();
      this.last=null;
      this.vfxVideos=new Map();
      this.activeVideo=null;
      this.activeParts=null;
      this.sparkSequence=0;
    }
    preloadVideoFx(id,src=Sky.art.vfxVideo?.(id),key=id){
      // Chromium gives file: video an opaque origin for WebGL. Use the
      // embedded nine-cell atlas there, without starting a doomed upload.
      if(!src || !this.screenLayer || !this.host || location.protocol==='file:' || this.vfxVideos.has(key))return;
      const video=document.createElement('video');
      video.defaultMuted=video.muted=video.playsInline=true;
      video.preload='auto';
      video.className='battle-vfx-decoder';
      video.setAttribute('aria-hidden','true');
      video.disablePictureInPicture=true;
      const entry={id,src,video,failed:false};
      video.addEventListener('error',()=>{entry.failed=true;});
      // Keep a real layout box behind the Pixi canvas. Leaving the decoder
      // detached or display:none can starve video presentation callbacks.
      this.host.append(video);
      video.src=src;
      video.load();
      this.vfxVideos.set(key,entry);
    }
    preload(heroes){
      this.ultimateKeys=['spark',...heroes];
      const pending=[];
      for(const key of new Set(this.ultimateKeys.map(id=>variants[id]?.atlas || id))){
        const layout=Sky.art.battleVfx(key);
        if(layout)pending.push(this.load(key,layout));
      }
      if(this.screenLayer)
        for(const key of new Set([...statuses,...heroes.map(id=>'proj_'+(variants[id]?.projectile || id))]))
          if(Sky.art.battleArt(key))pending.push(this.load(key,null));
      for(const id of new Set(heroes)){
        this.preloadVideoFx(id);
        if(!this.screenLayer || location.protocol==='file:')continue;
        const config=Sky.chibiAnim?.[id];
        if(config?.vfxVideo)this.preloadVideoFx(id,config.vfxVideo.src,id+':base');
        // Optional pieces can finish streaming during the first-form cut-in.
        for(const url of new Set(Object.values(config?.awakened?.vfxParts || {})))
          void this.load(url,null,url);
      }
      return Promise.all(pending);
    }
    async load(key,layout,sourceUrl){
      const offline=location.protocol==='file:';
      let base;
      try {
        const url=sourceUrl ?? (layout ? (offline ? await Sky.art.loadOfflineVfx(key) : layout.src) :
          (offline ? await Sky.art.loadOfflineBattleArt(key) : Sky.art.battleArt(key)));
        if(!url || this.disposed)return;
        const {canvas,bounds}=await lightCanvas(url,!!layout);
        if(this.disposed)return;
        const gl=sourceUrl ? this.renderer?.gl : null;
        if(sourceUrl && (!gl || gl.isContextLost() ||
          Math.max(canvas.width,canvas.height)>gl.getParameter(gl.MAX_TEXTURE_SIZE)))return;
        base=new P.BaseTexture(canvas,{mipmap:P.MIPMAP_MODES.OFF,scaleMode:P.SCALE_MODES.LINEAR});
        this.renderer?.texture.bind(base);
        if(gl && (gl.isContextLost() || gl.getError()===gl.OUT_OF_MEMORY))throw new Error('VFX texture unavailable');
        const source=offline?'embedded':sourceUrl?'webp':'png';
        if(!layout){
          const texture=new P.Texture(base);
          const fragments=[];
          if(key==='status_freeze'){
            // Cut through the transparent centre. The four pieces split apart on thaw.
            const mx=Math.floor(canvas.width/2),my=Math.floor(canvas.height/2);
            for(const y of [0,my])for(const x of [0,mx])
              fragments.push(new P.Texture(base,new P.Rectangle(x,y,x ? canvas.width-x : mx,y ? canvas.height-y : my)));
          }
          this.artTextures.set(key,{key,texture,fragments,base,source});
          return;
        }
        const frames=Array.from({length:cells*cells},(_,i)=>new P.Texture(base,new P.Rectangle(
          i%cells*cell,Math.floor(i/cells)*cell,cell,cell)));
        const orig=new P.Rectangle(0,0,cell,cell);
        const renderFrames=frames.map((frame,i)=>{
          const {x,y,width,height}=bounds[i];
          if(width===cell && height===cell)return frame;
          const trim=new P.Rectangle(x,y,width,height);
          const uv=new P.Rectangle(frame.frame.x+x,frame.frame.y+y,width,height);
          return new P.Texture(base,uv,orig,trim);
        });
        this.atlases.set(key,{key,layout,base,frames,renderFrames,source});
      }catch{
        base?.destroy();
      }
    }
    create(atlas,{actor,target=null,targets=null,role,hitIndex,due,start,scale,alpha=1,rotation=0,finisher=false,
      parent,liveClock=false}){
      const frames=atlas.renderFrames || atlas.frames;
      const sprite=lightSprite(frames[0]);
      const next=lightSprite(frames[0]);
      const {kind,anchorY}=atlas.layout;
      const support=kind==='heal' || kind==='shield';
      const opacity=alpha*(support ? supportOpacity : 1);
      const cinemaScale=kind==='damage' && this.screenLayer ? role==='group' ? 1.32 : finisher ? 1.28 : 1 : 1;
      for(const frame of [sprite,next]){
        frame.anchor.set(.5,anchorY);
        frame.tint=atlas.tint ?? 0xffffff;
        frame.visible=false;
      }
      const info={key:atlas.key,heroId:this.nodes[actor].heroId,actor,target,targets,role,hitIndex,due,
        artKey:atlas.artKey || atlas.key,tint:sprite.tint,
        source:atlas.source,startedAt:null,impactAt:null,renderedImpactAt:null,frame:null,frames:[],
        active:true,rotation,blendMode:sprite.blendMode,finisher,magnification:finisher?1.45:1,
        sub:0,blend:0,nextFrame:null,scale:0,cinemaScale,angle:rotation,alpha:0,nextAlpha:0};
      const layer=parent || (support ? this.groundLayer : this.layer);
      const targetNodes=targets ? targets.map(id=>this.nodes[id]) : [this.nodes[target]];
      const entry={atlas,frames,sprite,next,info,layer,targetNodes,start,scale:scale*cinemaScale,support,
        alpha:opacity,impactClock:null,liveClock};
      this.active.add(entry);
      // Support flare cores radiate behind the silhouette. The persistent shield
      // shell still sits in front, keeping its outline without adding a second core to the face.
      layer.addChild(sprite,next);
      return entry;
    }
    supportPlan(action,targets,legacyDue,{applyAt,rageAt}){
      const events=[], lastDue=new Map(), lastWaveByTarget=new Map();
      const nextPrimary=new Set(targets.values());
      const rageEffects=new Set(['cleanseBonus','weaponCleanseRage','awakeningRage']);
      const wave=(hit,index)=>targets.has(index) ||
        (rageAt!==undefined && hit.source===action.actor && rageEffects.has(hit.effect));
      if(rageAt!==undefined){
        action.hits.forEach((hit,index)=>{
          if(wave(hit,index))lastWaveByTarget.set(hit.target,index);
        });
      }
      action.hits.forEach((hit,index)=>{
        const primary=targets.has(index), inWave=wave(hit,index);
        const last=lastWaveByTarget.get(hit.target);
        const delayRage=inWave && last!==undefined && action.hits[last].rage!==undefined &&
          action.hits[last].rage!==this.nodes[hit.target].rage;
        const {rage,...early}=hit;
        const planned=hit.timing==='before'?0:inWave || nextPrimary.has(hit.target)?applyAt:
          Math.max((rageAt??applyAt)+36,legacyDue[index]);
        const due=Math.max(planned,lastDue.get(hit.target) ?? 0);
        if(primary)nextPrimary.delete(hit.target);
        const pending=delayRage && index===last;
        events.push({due,hit:delayRage?early:hit,index,commit:!pending,count:primary && hit.amount>0,support:true});
        lastDue.set(hit.target,due);
        if(pending){
          // Flush keeps this raw index pending until the support wave’s rage
          // has landed. Other hits reconcile with their own snapshots.
          events.push({due:rageAt,hit:{...hit,kind:'state',amount:0},index,commit:true,count:false,support:true,stateOnly:true});
          lastDue.set(hit.target,rageAt);
        }
      });
      events.sort((a,b)=>a.due-b.due || a.index-b.index);
      return {events,interrupted:false,support:true};
    }
    presentationPlan(action,targets,legacyDue,spec=vfxVideoSpecs[this.nodes[action.actor].heroId]){
      const heroId=this.nodes[action.actor].heroId;
      if(spec?.support)return this.supportPlan(action,targets,legacyDue,spec.support);
      const design=spec?.presentation;
      if(!design)return null;
      const perShot=!!design.shotOffsets;
      const groups=new Map(), events=[], commits=new Map(), starts=new Map();
      for(const [index,target] of targets){
        if(!groups.has(target))groups.set(target,{order:groups.size,positive:[]});
        const hit=action.hits[index];
        if(hit.amount>0)groups.get(target).positive.push({index,hit});
      }
      let retargeted;
      if(heroId==='h01' && groups.size>1){
        const ordered=[...groups.values()].flatMap(group=>group.positive).sort((a,b)=>a.index-b.index);
        if(ordered.length){
          const cues=design.cues.map((base,i)=>({base,due:base,weight:design.weights[i]}));
          const slots=divideCues(ordered,cues);
          retargeted=new Map(ordered.map(({index},i)=>[index,slots[i]]));
        }
      }
      for(const {order,positive} of groups.values()){
        if(!positive.length)continue;
        let divided;
        if(retargeted){
          divided=positive.map(({index})=>retargeted.get(index));
        }else if(perShot){
          // Keep a burst on each engine shot's own beat, even when targets repeat.
          divided=positive.map(entry=>{
            const weights=legacyDue[entry.index]===spec.beats.at(-1)?design.finalWeights:design.weights;
            const slots=design.shotOffsets.map((offset,i)=>{
              const due=legacyDue[entry.index]+offset;
              return {base:due,due,weight:weights[i]};
            });
            return divideCues([entry],slots)[0];
          });
        }else{
          const offset=order*design.stagger;
          const cues=design.cues.map((base,i)=>({base,due:base+offset,weight:design.weights[i]}));
          divided=divideCues(positive,cues);
        }
        const pieces=[];
        positive.forEach(({index,hit},i)=>{
          const slots=divided[i], amounts=integerParts(hit.amount,slots);
          const {shield,rage,status,...visible}=hit;
          let remaining=hit.amount;
          starts.set(index,slots[0].due);
          slots.forEach((slot,j)=>{
            const amount=amounts[j];
            const commit=j===slots.length-1;
            remaining-=amount;
            const display=commit ? {...hit,amount,crit:perShot && !!hit.crit} :
              {...visible,amount,hp:hit.hp+remaining,crit:false};
            pieces.push({due:slot.due,beatAt:slot.base,hit:display,index,commit,count:true,
              emphasis:slot.base===design.accent?'accent':'light'});
            if(commit)commits.set(index,slot.due);
          });
        });
        // Preserve the number of actual criticals, placing their presentation marks
        // on the target's closing beats without changing the real hit snapshots.
        const criticals=perShot ? 0 : positive.filter(({hit})=>hit.crit).length;
        if(criticals)for(const event of pieces.slice(-criticals))event.hit.crit=true;
        pieces.forEach((event,part)=>{
          event.part=part;
          event.parts=pieces.length;
          event.targetFinisher=part===pieces.length-1 && (!perShot || event.hit.hp===0);
        });
        events.push(...pieces);
      }
      const lastForTarget=new Map(), upcoming=new Map(), nextStart=[];
      for(let i=action.hits.length-1;i>=0;i--){
        const target=action.hits[i].target;
        nextStart[i]=upcoming.get(target);
        if(starts.has(i))upcoming.set(target,starts.get(i));
      }
      action.hits.forEach((hit,index)=>{
        if(commits.has(index)){
          lastForTarget.set(hit.target,commits.get(index));
          return;
        }
        const previous=lastForTarget.get(hit.target);
        const group=groups.get(hit.target);
        let due;
        if(hit.timing==='before')due=0;
        else if(targets.has(index)){
          if(perShot)due=legacyDue[index];
          else if(design.stagger)due=design.cues.at(-1)+group.order*design.stagger;
          else{
            const following=group.positive.find(entry=>entry.index>index);
            const next=following ? starts.get(following.index) : null;
            if(next!==null)due=Math.min(next,previous===undefined?Math.max(0,next-60):previous+24);
            else due=previous===undefined?legacyDue[index]:previous+24;
          }
        }else{
          const predecessor=commits.get(index-1);
          due=predecessor===undefined?legacyDue[index]:predecessor+(hit.kind==='heal'?108:24);
        }
        // In particular, two reflected hits update the same caster. Their HP
        // snapshots must stay in engine order, even if a target was fully shielded.
        due=Math.max(previous ?? 0,Math.min(due,nextStart[index] ?? spec.duration-1,spec.duration-1));
        commits.set(index,due);
        lastForTarget.set(hit.target,due);
        events.push({due,hit,index,commit:true,count:false,emphasis:'light'});
      });
      events.sort((a,b)=>a.due-b.due || a.index-b.index);
      const finisher=events.findLast(event=>event.count);
      if(finisher){
        finisher.finisher=true;
        finisher.targetFinisher=true;
        finisher.emphasis='final';
      }
      return {events,interrupted:false};
    }
    plan(action,clock,speed=1){
      const actor=this.nodes[action.actor];
      this.pulseGroundAura(action.actor,clock);
      const variant=variants[actor.heroId];
      const donor=this.atlases.get(variant?.atlas || actor.heroId);
      if(!donor)return null;
      const atlas=variant ? {...donor,key:actor.heroId,artKey:donor.key,tint:variant.tint,
        layout:{...donor.layout,...variant.layout}} : donor;
      const {kind,impactFrame,frameMs,stagger}=atlas.layout;
      const targets=new Map();
      action.hits.forEach((hit,index)=>{
        const target=this.nodes[hit.target];
        if(target && !hit.auxiliary && !hit.periodic && hit.kind===kind &&
          (kind==='damage' ? target.side!==actor.side : target.side===actor.side))
          targets.set(index,hit.target);
      });
      if(!targets.size)return null;
      const firstHit=targets.keys().next().value;
      const windup=impactFrame*frameMs;
      let attackNumber=0,lastHit=windup;
      const atlasDue=action.hits.map((hit,index)=>{
        if(targets.has(index))lastHit=windup+attackNumber++*stagger;
        return hit.timing==='before'?0:targets.has(index)?lastHit:lastHit+(hit.kind==='heal'?108:36);
      });
      const keys=[...new Set(targets.values())];
      const anchor={x:0,y:0,groundY:0,targets:keys};
      for(const key of keys){
        const node=this.nodes[key], y=node.y ?? .58;
        anchor.x+=(node.x ?? .5)/keys.length;
        anchor.y+=(y-.09*(node.magnification ?? 1)*(node.depth ?? 1))/keys.length;
        anchor.groundY+=y/keys.length;
      }
      if(actor.form==='awakened' && this.playPartsFx(actor,anchor)){
        const due=action.hits.map(hit=>hit.timing==='before'?0:awakenedSpec.beats.at(-1));
        return {due,duration:awakenedSpec.duration,firstHit,byHit:new Map(),targets,partsVfx:actor.heroId,
          presentation:this.presentationPlan(action,targets,due,awakenedSpec)};
      }
      const configured=actor.form!=='awakened' && Sky.chibiAnim?.[actor.heroId]?.vfxVideo;
      const entries=[
        [this.vfxVideos.get(actor.heroId+':base'),configured && configuredComboVideo(configured)],
        [this.vfxVideos.get(actor.heroId),vfxVideoSpecs[actor.heroId] || videoDefaults]
      ];
      for(const [videoEntry,spec] of entries){
        if(!spec || !videoEntry || videoEntry.failed || videoEntry.video.readyState<2 || videoEntry.video.seeking)continue;
        const hitIndices=[...targets.keys()];
        const beats=hitIndices.length>spec.beats.length && spec.awakenedBeats || spec.beats;
        const hitTimeMap=new Map();
        if(spec.earlyFinish && hitIndices.length<=beats.length){
          hitIndices.forEach((index,i)=>hitTimeMap.set(index,beats[i]));
        }else if(hitIndices.length===1){
          hitTimeMap.set(hitIndices[0],beats[beats.length-1]);
        }else{
          hitIndices.forEach((index,i)=>{
            const t=i*(beats.length-1)/(hitIndices.length-1);
            const before=Math.floor(t), after=Math.ceil(t);
            hitTimeMap.set(index,Math.round(beats[before]+(beats[after]-beats[before])*(t-before)));
          });
        }
        let prevHit=beats[0];
        const due=action.hits.map((hit,index)=>{
          if(hitTimeMap.has(index)){prevHit=hitTimeMap.get(index);return prevHit;}
          return prevHit+(hit.kind==='heal'?108:36);
        });
        const plan={due,duration:spec.duration,firstHit,byHit:new Map(),targets,videoVfx:actor.heroId};
        const live=this.playVideoFx(videoEntry,actor.side==='enemy',clock,spec,speed,anchor);
        if(live){
          plan.presentation=this.presentationPlan(action,targets,due,spec);
          live.fallback=(time,elapsed)=>{
            if(plan.presentation && !live.framesUploaded){
              plan.videoVfx=null;
              plan.presentation=null;
              plan.due=atlasDue;
              plan.duration=atlasDue.at(-1)+380;
              this.planAtlas(action,time-elapsed,atlas,plan);
              return;
            }
            const remaining=new Map([...targets].filter(([index])=>!live.completed.has(index)));
            if(plan.presentation){
              plan.presentation.interrupted=true;
              // The UI reconciles original snapshots in one frame. Give only
              // the uncommitted original hit indices a matching atlas peak.
              plan.due=due.map((value,index)=>live.completed.has(index)?value:elapsed);
            }
            this.planAtlas(action,time-elapsed,atlas,{...plan,targets:remaining},time);
          };
          return plan;
        }
      }
      return this.planAtlas(action,clock,atlas,{due:atlasDue,duration:atlasDue.at(-1)+380,firstHit,byHit:new Map(),targets});
    }
    playPartsFx(actor,anchor){
      const parts=Sky.chibiAnim?.[actor.heroId]?.awakened?.vfxParts;
      if(!this.screenLayer || !this.partsReady(parts) || this.renderer.gl.isContextLost())return false;
      this.stopVideoFx();
      this.stopPartsFx();
      const layers=awakenedStages.map(stage=>{
        const {part}=stage,source=parts[part];
        const sprite=lightSprite(this.artTextures.get(source).texture);
        sprite.visible=false;
        (part==='ring'?this.groundLayer:this.layer).addChild(sprite);
        return {...stage,source,sprite};
      });
      this.activeParts={heroId:actor.heroId,mirror:actor.side==='enemy',anchor,layers,elapsed:0};
      return true;
    }
    partsReady(parts){
      return !!parts && awakenedStages.every(({part})=>this.artTextures.has(parts[part]));
    }
    setPartsElapsed(elapsed){
      if(this.activeParts)this.activeParts.elapsed=elapsed;
    }
    stopPartsFx(){
      if(!this.activeParts)return;
      for(const {sprite} of this.activeParts.layers)sprite.destroy();
      this.activeParts=null;
    }
    drawPartsFx(w,h){
      const active=this.activeParts;
      if(!active)return;
      const {anchor,layers,elapsed,mirror}=active,face=mirror?-1:1;
      const cx=anchor.x*w,cy=anchor.y*h;
      for(const stage of layers){
        const {part,start,end,cue,width,sprite}=stage,age=elapsed-start;
        sprite.visible=elapsed>=start && elapsed<end;
        if(!sprite.visible)continue;
        const unit=h*width/sprite.texture.width;
        if(part==='slash'){
          const travel=smooth(start+30,cue+100,elapsed)-.5;
          sprite.position.set(cx+stage.direction*face*travel*h*.49,cy+travel*h*.31);
          sprite.scale.set(face*unit*(.38+.62*smooth(start,cue-45,elapsed)),unit*stage.direction);
          sprite.rotation=stage.angle*face;
          sprite.alpha=smooth(start,start+82,elapsed)*(1-smooth(cue+85,end,elapsed));
        }else if(part==='rift'){
          const lead=1-(1-bound(age/90,0,1))**3;
          const settle=1.18-.15*smooth(start+90,1540,elapsed);
          const decay=1-smooth(1540,end,elapsed);
          const scale=unit*(.22+(settle-.22)*lead);
          const shake=h*.006*lead*decay;
          sprite.position.set(cx+shake*(Math.sin(age*.19)+.27*Math.sin(age*.41)),
            cy+shake*.65*Math.sin(age*.23));
          sprite.scale.set(face*scale,scale);
          sprite.rotation=face*.012*Math.sin(age*.14)*lead*decay;
          sprite.alpha=smooth(start,start+70,elapsed)*decay;
        }else{
          const growth=1-(1-bound(age/420,0,1))**2;
          const scale=unit*(.25+1.30*growth);
          sprite.position.set(cx,anchor.groundY*h);
          sprite.scale.set(scale,.42*scale);
          sprite.rotation=-age*.0021;
          sprite.alpha=smooth(start,start+92,elapsed)*(1-smooth(1660,end,elapsed));
        }
      }
    }
    planAtlas(action,clock,atlas,plan,minClock=-Infinity){
      const {mode,impactFrame,frameMs,scale,groupScale,alpha=1,groupAlpha=.86,impactHold=0}=atlas.layout;
      const {due,byHit,targets}=plan;
      const firstHit=targets.keys().next().value;
      const lastIndex=[...targets.keys()].at(-1);
      const windup=impactFrame*frameMs;
      const add=(index,role,target,keys,magnification,alpha)=>{
        const finisher=index===lastIndex && role!=='group';
        const entry=this.create(atlas,{actor:action.actor,target,targets:keys,role,hitIndex:index,finisher,
          due:due[index],start:Math.max(minClock,clock+due[index]-windup),scale:magnification,alpha});
        // One explosion starts at the final contact and outlives the atlas.
        entry.emberPending=finisher && !!this.screenLayer;
        if(!byHit.has(index))byHit.set(index,[]);
        byHit.get(index).push(entry);
        plan.duration=Math.max(plan.duration,due[index]+(atlas.frames.length-impactFrame)*frameMs+impactHold);
      };
      if(mode==='single'){
        for(const [index,target] of targets)add(index,mode,target,null,scale,index===lastIndex?alpha:alpha*.75);
      }
      else{
        if(mode==='group' && firstHit!==undefined)
          add(firstHit,'group',null,[...new Set(targets.values())],groupScale,groupAlpha);
        for(const [index,target] of targets)add(index,mode==='projectile'?'projectile':'target',target,null,scale,alpha);
      }
      return plan;
    }
    playVideoFx(entry,mirror,clock,spec,speed,anchor){
      this.stopPartsFx();
      this.stopVideoFx();
      const {video}=entry;
      if(!video.videoWidth || !video.videoHeight || video.currentTime>.04)return null;
      let resource,texture,geometry,shader,mesh;
      try{
        // The generic image resource uploads HTMLVideoElement directly
        // without relying on Pixi's shared video ticker or readiness events.
        resource=new P.BaseImageResource(video);
        const base=new P.BaseTexture(resource,{mipmap:P.MIPMAP_MODES.OFF,scaleMode:P.SCALE_MODES.LINEAR});
        texture=new P.Texture(base);
        this.renderer.texture.bind(base);
        geometry=new P.Geometry()
          .addAttribute('aVertexPosition',[0,0,1,0,1,1,0,1],2)
          .addAttribute('aTextureCoord',[0,0,1,0,1,1,0,1],2)
          .addIndex([0,1,2,0,2,3]);
        shader=P.Shader.from(videoKeyVertex,videoKeyFragment,{
          uFrame:texture,uCrop:new Float32Array([1,1]),uOffset:new Float32Array(2),uFocus:new Float32Array([.5,.5]),
          uAlpha:0,uMirror:mirror?1:0,uEdgeFeather:1,uFalloff:spec.support?.28:.22
        });
        mesh=new P.Mesh(geometry,shader);
        mesh.eventMode='none';
        mesh.visible=false;
        this.screenLayer.addChild(mesh);
        const session={entry,video,mirror,spec,heroId:entry.id,resource,texture,geometry,shader,mesh,
          clock,anchor,start:performance.now(),lastFrameAt:null,heldAt:null,mediaTime:0,firstMediaTime:null,pendingTime:null,
          framesUploaded:0,alpha:0,completed:new Set(),failed:false};
        this.activeVideo=session;
        if(video.requestVideoFrameCallback){
          const present=(now,frame)=>{
            if(this.activeVideo!==session)return;
            session.pendingTime=frame.mediaTime;
            session.callback=video.requestVideoFrameCallback(present);
          };
          session.callback=video.requestVideoFrameCallback(present);
        }
        this.resumeVideo(session,speed);
        return session;
      }catch{
        entry.failed=true;
        if(this.activeVideo?.entry===entry)this.stopVideoFx();
        else{
          mesh?.destroy();
          shader?.destroy();
          geometry?.destroy();
          texture?.destroy(true);
          resource?.destroy();
        }
        return null;
      }
    }
    resumeVideo(session,speed){
      const {video}=session;
      video.playbackRate=speed;
      video.play().catch(error=>{
        // A second contact can pause a queued play() before it resolves.
        if(this.activeVideo===session && session.heldAt===null && error.name!=='AbortError')session.failed=true;
      });
    }
    setVideoHeld(held,now,speed){
      const active=this.activeVideo;
      if(!active?.framesUploaded)return false;
      if(held && active.heldAt===null){
        active.heldAt=now;
        active.video.pause();
      }else if(!held && active.heldAt!==null){
        active.lastFrameAt+=Math.max(0,now-active.heldAt);
        active.heldAt=null;
        this.resumeVideo(active,speed);
      }
      return active.heldAt!==null;
    }
    markVideoHit(index){
      this.activeVideo?.completed.add(index);
    }
    stopVideoFx(){
      const session=this.activeVideo;
      if(!session)return;
      this.activeVideo=null;
      const {video,callback,mesh,geometry,shader,texture,resource}=session;
      if(callback!==undefined)video.cancelVideoFrameCallback(callback);
      video.pause();
      if(!video.error && video.currentTime>0)video.currentTime=0;
      mesh.destroy();
      geometry.destroy();
      shader.destroy();
      texture.destroy(true);
      resource.destroy();
      this.screenLayer.visible=false;
    }
    videoElapsed(now,speed,elapsed=0,clock=this.activeVideo?.clock){
      const active=this.activeVideo;
      if(!active)return null;
      if(active.heldAt!==null)return active.mediaTime*1000;
      const {entry,video,texture,spec}=active;
      if(video.playbackRate!==speed)video.playbackRate=speed;
      const frame=video.requestVideoFrameCallback ? active.pendingTime : video.currentTime;
      if(frame!==null && video.readyState>=2 && (!active.framesUploaded || frame>active.mediaTime)){
        try{
          if(this.renderer.gl.isContextLost())throw new Error('video texture context lost');
          texture.update();
          this.renderer.texture.bind(texture.baseTexture);
          active.mediaTime=frame;
          active.firstMediaTime ??= frame;
          active.lastFrameAt=now;
          active.framesUploaded++;
        }catch{
          active.failed=entry.failed=true;
        }
      }
      const played=video.currentTime*1000;
      const visual=active.mediaTime*1000;
      if(active.framesUploaded && visual>=spec.duration-85 && played>=spec.duration)return spec.duration;
      const stalled=now-(active.lastFrameAt ?? active.start)>(active.framesUploaded?450:620);
      if(entry.failed || active.failed || stalled || video.ended){
        this.stopVideoFx();
        active.fallback?.(clock,elapsed);
        return null;
      }
      return visual;
    }
    drawVideoFx(w,h){
      const active=this.activeVideo;
      if(!active || !active.framesUploaded)return;
      const {mesh,shader,video,mediaTime,spec,anchor,mirror}=active;
      const width=this.renderer.screen.width;
      const aspect=width*video.videoHeight/(h*video.videoWidth);
      const stageLeft=-this.screenLayer.x;
      const x=(stageLeft+anchor.x*w)/width, y=anchor.y;
      const zoom=1.07+Math.min(.12,Math.abs(x-.5)*.42);
      const cropX=Math.min(1,aspect)/zoom, cropY=Math.min(1,1/aspect)/zoom;
      const [sourceX,sourceY]=videoContact[active.heroId] || [.5,.54];
      const lead=spec.support?.7:.64;
      const rangeX=(1-cropX)/2,rangeY=(1-cropY)/2;
      // Keep all four sampled edges inside the original texture, including
      // the extended mobile canvas. Mirror the authored focal point as well.
      const aimedX=bound(((mirror?1-sourceX:sourceX)-.5-(x-.5)*cropX)*lead,-rangeX,rangeX);
      const aimedY=bound((sourceY-.5-(y-.5)*cropY)*lead,-rangeY,rangeY);
      const age=mediaTime*1000;
      // Follow the dark-crown slash in from its authored top-right corner,
      // then ease the framing toward the victim as the blade passes through.
      const entry=active.heroId==='h11'?1-smooth(250,470,age):0;
      const offsetX=aimedX*(1-entry)+(mirror?-rangeX:rangeX)*entry;
      const offsetY=aimedY*(1-entry)-rangeY*entry;
      shader.uniforms.uCrop.set([cropX,cropY]);
      shader.uniforms.uOffset.set([offsetX,offsetY]);
      shader.uniforms.uFocus.set([x,y]);
      shader.uniforms.uEdgeFeather=width>w?0:1;
      mesh.scale.set(width,h);
      // A cold decoder can first present after media time zero. Start the
      // entrance from that real frame but keep the exit anchored to the clip.
      const fadeInAge=(mediaTime-active.firstMediaTime)*1000;
      const support=spec.support;
      const glow=support ? support.opacity*(.78+.22*Math.max(...spec.beats.map(beat=>
        1-smooth(0,230,Math.abs(age-beat))))) : 1;
      const fadeOutStart=spec.fadeOutStartMs ?? spec.duration-420;
      active.alpha=shader.uniforms.uAlpha=glow*smooth(0,80,fadeInAge)*(1-smooth(fadeOutStart,spec.duration,age));
      this.screenLayer.visible=mesh.visible=active.alpha>.002;
    }
    impact(entries,clock,time){
      for(const entry of entries || []){
        if(entry.info.key==='h01')
          for(const other of this.active)
            if(other!==entry && other.info.key==='h01' && other.info.target===entry.info.target &&
                other.impactClock!==null && other.fadeAt===undefined)other.fadeAt=clock;
        entry.impactClock=clock;
        entry.info.impactAt=time;
        if(entry.info.role!=='spark')this.last=entry.info;
      }
    }
    spark(actor,target,index,due,clock,time,{layer,heavy=false,covered=false,feedbackClock,tint,
      scale=covered?(heavy?.72:.55):1,alpha=covered?(heavy?.94:.82):1}={}){
      this.landBasic(actor,target,index);
      const spark=this.atlases.get('spark');
      if(!spark)return false;
      const atlas=tint===undefined?spark:{...spark,tint};
      // Vary successive contacts without tying a replay to its wall-clock start time.
      const direction=this.nodes[target].x>=this.nodes[actor].x?1:-1;
      const rotation=(hash01(++this.sparkSequence)-.5)*.44-direction*.32;
      const start=feedbackClock ?? clock;
      const entry=this.create(atlas,{actor,target,role:'spark',hitIndex:index,due,start,scale:atlas.layout.scale*scale,
        rotation,alpha,parent:layer,liveClock:feedbackClock!==undefined});
      this.impact([entry],start,time);
      return true;
    }
    launchBasic(action,clock,firstHitDue){
      if(this.disposed || action.kind!=='basic')return;
      const actor=this.nodes[action.actor],key='proj_'+actor.heroId;
      const variant=variants[actor.heroId],artKey=variant ? 'proj_'+variant.projectile : key;
      if(!this.artTextures.has(artKey))return;
      action.hits.forEach((hit,index)=>{
        if(hit.kind!=='damage' || hit.auxiliary || hit.periodic || this.nodes[hit.target].side===actor.side)return;
        const offset=index*36;
        this.flights.add({key,artKey,index,tint:variant?.tint ?? 0xffffff,actor:actor.key,target:hit.target,
          start:clock+80+offset,end:clock+firstHitDue+offset,sprite:null,origin:null,progress:0});
      });
    }
    removeFlight(flight){
      flight.sprite?.destroy();
      this.flights.delete(flight);
    }
    landBasic(actor,target,index){
      for(const flight of this.flights)
        if(flight.actor===actor && flight.target===target && flight.index===index)this.removeFlight(flight);
    }
    drawFlights(clock,w,h){
      for(const flight of this.flights){
        if(clock>=flight.end){this.removeFlight(flight);continue;}
        if(clock<flight.start)continue;
        const art=this.artTextures.get(flight.artKey);
        if(!art)continue;
        const actor=this.nodes[flight.actor],target=this.nodes[flight.target];
        if(!flight.sprite){
          const origin=unitAnchor(actor,w,h),dir=actor.side==='ally'?1:-1;
          flight.origin={x:(origin.x+dir*origin.height*.16)/w,y:(origin.y-origin.height*.50)/h};
          flight.sprite=lightSprite(art.texture);
          flight.sprite.tint=flight.tint;
          // Anchor at the leading tip. The tail stays behind the contact point on both sides.
          flight.sprite.anchor.set(.89,.5);
          this.layer.addChild(flight.sprite);
        }
        const end=unitAnchor(target,w,h),sx=flight.origin.x*w,sy=flight.origin.y*h;
        const dx=end.x-sx,dy=end.y-end.height*.48-sy;
        const t=bound((clock-flight.start)/(flight.end-flight.start),0,1),arc=h*.035;
        const sprite=flight.sprite;
        sprite.position.set(sx+dx*t,sy+dy*t-arc*Math.sin(Math.PI*t));
        sprite.rotation=Math.atan2(dy-Math.PI*arc*Math.cos(Math.PI*t),dx);
        sprite.scale.set(h*.205/art.texture.width*(.83+.17*t));
        sprite.alpha=.72+.25*Math.min(1,t*6);
        flight.progress=t;
      }
    }
    addState(key,n,clock){
      const art=this.artTextures.get(key);
      if(!art)return null;
      const id=key+':'+n.key,ground=key==='status_curse' || key==='status_heal_ring';
      const view=new P.Container(),sprite=lightSprite(art.texture);
      view.eventMode='none';
      view.addChild(sprite);
      (ground?this.groundLayer:this.layer).addChild(view);
      const state={id,key,target:n.key,n,art,ground,view,sprite,start:clock,ending:null,pieces:[]};
      this.statuses.set(id,state);
      return state;
    }
    syncState(key,n,enabled,clock){
      const state=this.statuses.get(key+':'+n.key);
      if(enabled && !state)this.addState(key,n,clock);
      else if(enabled && state.ending!==null){
        state.start=clock; state.ending=null;
        for(const piece of state.pieces)piece.destroy();
        state.pieces.length=0; state.sprite.visible=true;
      }else if(!enabled && state && state.ending===null){
        state.ending=clock;
        if(key==='status_freeze'){
          state.sprite.visible=false;
          for(const texture of state.art.fragments){
            const piece=lightSprite(texture);
            state.view.addChild(piece);
            state.pieces.push(piece);
          }
        }
      }
    }
    healRing(target,clock){
      const n=this.nodes[target];
      if(!n || this.disposed)return;
      const existing=this.statuses.get('status_heal_ring:'+target);
      if(existing){existing.start=clock;existing.ending=null;}
      else this.addState('status_heal_ring',n,clock);
    }
    removeState(state){
      state.view.destroy({children:true});
      this.statuses.delete(state.id);
    }
    setOpeningProgress(elapsed,clock=null){
      if(elapsed===null){
        if(this.opening){
          this.opening.floor?.destroy();
          this.clearOpeningLights(this.opening);
        }
        this.opening=null;
        this.groundSyncStart=clock;
        return;
      }
      if(!this.screenLayer || this.disposed)return;
      this.opening ||= {elapsed,floor:null,lightsLayer:null,beamTexture:null,lights:new Map()};
      this.opening.elapsed=elapsed;
    }
    clearOpeningLights(opening){
      opening.lightsLayer?.destroy({children:true});
      opening.beamTexture?.destroy(true);
      opening.lightsLayer=null;
      opening.beamTexture=null;
      opening.lights.clear();
    }
    makeOpeningBeam(){
      const canvas=document.createElement('canvas');
      canvas.width=64; canvas.height=192;
      const ctx=canvas.getContext('2d');
      const across=ctx.createLinearGradient(0,0,64,0);
      across.addColorStop(0,'#fff0');
      across.addColorStop(.22,'#ffffff52');
      across.addColorStop(.50,'#ffffffe6');
      across.addColorStop(.78,'#ffffff52');
      across.addColorStop(1,'#fff0');
      ctx.fillStyle=across;
      ctx.fillRect(0,0,64,192);
      const height=ctx.createLinearGradient(0,0,0,192);
      height.addColorStop(0,'#fff0');
      height.addColorStop(.32,'#ffffff37');
      height.addColorStop(.72,'#ffffffaa');
      height.addColorStop(1,'#fff');
      ctx.globalCompositeOperation='destination-in';
      ctx.fillStyle=height;
      ctx.fillRect(0,0,64,192);
      return new P.Texture(new P.BaseTexture(canvas,{mipmap:P.MIPMAP_MODES.OFF,scaleMode:P.SCALE_MODES.LINEAR}));
    }
    drawOpeningGround(w,h){
      const opening=this.opening,t=opening.elapsed;
      if(!opening.floor){
        opening.floor=new P.Graphics();
        opening.floor.eventMode='none';
        opening.floor.blendMode=P.BLEND_MODES.ADD;
        this.groundAuraLayer.addChildAt(opening.floor,0);
      }
      const floor=opening.floor;
      if(opening.width!==w || opening.height!==h){
        opening.width=w; opening.height=h;
        floor.clear();
        floor.lineStyle(Math.max(.8,h*.00135),0xeecf8a,.78);
        floor.drawEllipse(w*.5,h*.72,w*.451,h*.172);
        floor.drawEllipse(w*.5,h*.72,w*.423,h*.151);
        floor.lineStyle(Math.max(.65,h*.00112),0xdbaa65,.69);
        for(let row=0;row<6;row++){
          const depth=row/5, y=h*(.559+.302*depth**1.25);
          const rx=w*(.033+.033*depth),ry=h*(.018+.009*depth);
          for(let col=-6;col<=6;col++){
            const x=w*.5+(col+(row%2)*.5)*rx*1.55;
            floor.moveTo(x-rx,y).lineTo(x,y-ry).lineTo(x+rx,y).lineTo(x,y+ry).lineTo(x-rx,y);
            if((row+col+6)%3===0){
              floor.moveTo(x-rx*.16,y).lineTo(x+rx*.16,y);
              floor.moveTo(x,y-ry*.36).lineTo(x,y+ry*.36);
            }
          }
        }
      }
      const entry=bound(t/300,0,1);
      floor.alpha=.18*(1-(1-entry)**2)*(1-smooth(1900,2200,t));
      if(t>=1400 && t<1900){
        this.drawOpeningLights(opening,w,h,t-1400);
      }else if(opening.lightsLayer){
        this.clearOpeningLights(opening);
      }
    }
    drawOpeningLights(opening,w,h,age){
      if(!opening.lightsLayer){
        opening.lightsLayer=new P.Container();
        opening.lightsLayer.eventMode='none';
        this.groundAuraLayer.addChildAt(opening.lightsLayer,1);
        opening.beamTexture=this.makeOpeningBeam();
      }
      const lift=1-(1-bound(age/155,0,1))**2;
      const spread=1-(1-bound(age/350,0,1))**2;
      const fade=1-smooth(270,500,age);
      for(const n of this.units){
        const aura=this.groundAuras.get(n.key);
        if(n.hp<=0 || !aura?.view)continue;
        let light=opening.lights.get(n.key);
        if(!light){
          const beam=lightSprite(opening.beamTexture), wheel=lightSprite(aura.sprite.texture);
          const wheelView=new P.Container();
          beam.anchor.set(.5,1);
          beam.tint=wheel.tint=aura.sprite.tint;
          wheelView.eventMode='none';
          wheelView.addChild(wheel);
          opening.lightsLayer.addChild(wheelView,beam);
          light={beam,wheel,wheelView};
          opening.lights.set(n.key,light);
        }
        const {beam,wheel,wheelView}=light, body=unitAnchor(n,w,h);
        beam.position.set(body.x,body.y-body.height*.012);
        beam.width=body.height*(.83-.39*smooth(130,500,age));
        beam.height=body.height*1.67*lift;
        beam.alpha=.75*lift*fade;
        const size=body.height*(.4+.75*spread)/wheel.texture.width;
        wheelView.position.set(body.x,body.y-body.height*.31);
        wheelView.scale.set(size,size*.42);
        wheelView.alpha=.47*lift*fade;
        wheel.rotation=n.slot*.62+age*.0044;
      }
    }
    pulseGroundAura(actorKey,clock){
      if(!this.screenLayer || this.disposed || !(this.nodes[actorKey]?.hp>0))return;
      const aura=this.groundAuras.get(actorKey);
      if(!aura){
        this.groundAuras.set(actorKey,{pulseStart:clock,pulseTurn:0});
        return;
      }
      if(aura.pulseStart!==null){
        const p=bound((clock-aura.pulseStart)/groundAuraPulseMs,0,1);
        aura.pulseTurn+=groundAuraPulseTurn(p);
      }
      aura.pulseStart=clock;
    }
    drawGroundAuras(clock,w,h){
      const opening=this.opening;
      if(opening && !opening.revealAt){
        const order=this.units.filter(n=>n.hp>0).sort((a,b)=>unitAnchor(a,w,h).x-unitAnchor(b,w,h).x);
        opening.revealAt=new Map(order.map((n,i)=>[n.key,300+i*60]));
      }
      const age=this.groundSyncStart===null ? -1 : clock-this.groundSyncStart;
      const pSync=opening ? (opening.elapsed-1900)/200 : age>=groundSyncPeriod ? (age%groundSyncPeriod)/groundSyncMs : -1;
      const syncPulse=pSync>0 && pSync<1 ? Math.sin(Math.PI*pSync) : 0;
      const syncPulseScale=1+.08*syncPulse;
      for(const n of this.units){
        const ally=n.side==='ally';
        let aura=this.groundAuras.get(n.key);
        if(!aura?.view){
          if(n.hp<=0){this.groundAuras.delete(n.key);continue;}
          const artKey=ally?'status_heal_ring':'status_curse';
          const art=this.artTextures.get(artKey);
          if(!art)continue;
          const view=new P.Container(),sprite=lightSprite(art.texture),ring=lightSprite(art.texture),inner=lightSprite(art.texture);
          view.eventMode='none';
          const tint=ally ? mixTint(emberColors[Sky.D.hero(n.heroId).element] ?? emberColors.light,0xffffff,.55) :
            n.boss?0xffb8cf:0xd8b8ff;
          sprite.tint=ring.tint=inner.tint=tint;
          ring.visible=false;
          view.addChild(ring,sprite,inner);
          this.groundAuraLayer.addChild(view);
          aura=Object.assign(aura ?? {pulseStart:null,pulseTurn:0},{artKey,view,sprite,ring,inner,ending:null});
          this.groundAuras.set(n.key,aura);
        }

        const {view,sprite,ring,inner,pulseStart,pulseTurn}=aura;
        aura.ending=n.hp>0 ? null : aura.ending ?? clock;
        const release=aura.ending===null ? 0 : smooth(0,groundAuraFadeMs,clock-aura.ending);
        if(release>=1){
          view.destroy({children:true});
          this.groundAuras.delete(n.key);
          continue;
        }

        const revealAge=opening ? opening.elapsed-(opening.revealAt.get(n.key) ?? Infinity) : Infinity;
        const reveal=1-(1-bound(revealAge/220,0,1))**3;
        aura.revealed=view.visible=revealAge>=0;
        aura.syncPulseScale=syncPulseScale;
        const body=unitAnchor(n,w,h);
        const baseScale=body.height*(n.boss?1.08:.92)/sprite.texture.width*(.44+.56*reveal);
        view.position.set(body.x,body.y-body.height*.015);
        view.scale.set(baseScale,baseScale*.36);
        view.alpha=(.38+.62*(n.flag?.alpha ?? 1))*(1-release)*reveal;

        const phase=n.slot*1.1;
        const direction=ally?1:-1;
        const rotation=phase+.20*clock/1000;
        const breath=.035*Math.sin(clock*Math.PI*2/2400+phase);
        const pulseAge=pulseStart===null ? -1 : clock-pulseStart;
        const p=aura.pulseProgress=bound(pulseAge/groundAuraPulseMs,0,1);
        const pulsing=pulseAge>=0 && p<1;
        const left=1-p;
        sprite.rotation=rotation+direction*(pulseTurn+groundAuraPulseTurn(p));
        const mainScale=syncPulseScale*(pulsing ? 1+.32*Math.sin(Math.PI*p) : 1);
        sprite.scale.set(mainScale);
        sprite.alpha=bound((ally?.24:.22)+breath+.16*syncPulse+(pulsing ? .44*left**1.4 : 0),0,.78);
        inner.rotation=phase+.8-.35*clock/1000;
        inner.scale.set(.68*mainScale);
        inner.alpha=.65*sprite.alpha;
        ring.visible=pulsing;
        if(pulsing){
          ring.scale.set(1+.75*(1-left**2.4));
          ring.rotation=rotation+direction*(pulseTurn-.9*p);
          ring.alpha=.65*left**1.6;
        }
      }
    }
    drawStates(clock,w,h){
      for(const n of this.units){
        this.syncState('status_shield',n,n.hp>0 && n.shield>0,clock);
        this.syncState('status_freeze',n,n.hp>0 && n.status?.freeze>0,clock);
        this.syncState('status_curse',n,n.hp>0 && (n.status?.curse>0 || n.status?.breakArmor>0),clock);
      }
      for(const state of this.statuses.values()){
        const {n,key,sprite,view,ground}=state;
        const age=Math.max(0,clock-state.start);
        const heal=key==='status_heal_ring',freeze=key==='status_freeze',shield=key==='status_shield';
        if(heal && age>=190 && state.ending===null)state.ending=state.start+190;
        const duration=heal?460:freeze?220:180;
        const release=state.ending===null?0:bound((clock-state.ending)/duration,0,1);
        if(release>=1){this.removeState(state);continue;}
        const body=unitAnchor(n,w,h);
        const period=freeze?400:1250;
        const breath=Math.sin(age*Math.PI*2/period+n.slot);
        const size=ground ? (heal?.98+Math.min(age/360,1)*.47:1.14) :
          freeze ? .94 : 1.16+.022*breath+.13*release;
        const scale=body.height*size/state.art.texture.width;
        // Keep the ice below the chest, even as the upper fragments spread on thaw.
        const lift=ground ? .015 : freeze ? .255-.07*release : .48;
        const scaleY=freeze ? body.height*.57/state.art.texture.height : ground ? scale*.36 : scale;
        view.position.set(body.x,body.y-body.height*lift);
        // Rotate inside the flattened parent to keep the ellipse level with the stage.
        view.scale.set(scale,scaleY);
        if(ground)sprite.rotation=age*Math.PI*2/(heal?2600:7200);
        const intensity=heal?.84:ground?.72:shield?.65:.76;
        const flash=!ground && release>0?.35*Math.max(0,1-release*2):0;
        const entry=heal?.6+.4*bound(age/80,0,1):.35+.65*bound(age/140,0,1);
        const illumination=.38+.62*(n.flag?.alpha ?? 1);
        const opacity=heal || shield ? supportOpacity : 1;
        view.alpha=bound(intensity+breath*.055+flash,0,1)*entry*(1-release)*illumination*opacity;
        if(state.pieces.length){
          for(const piece of state.pieces){
            const frame=piece.texture.frame,dx=frame.x ? 1 : -1,dy=frame.y ? 1 : -1;
            const width=state.art.texture.width;
            piece.position.set(frame.x+frame.width/2-width/2+dx*release*width*.17,
              frame.y+frame.height/2-state.art.texture.height/2+dy*release*width*.06+release*release*width*.10);
            piece.rotation=dx*dy*release*.17;
          }
        }
      }
    }
    position(entry,clock,w,h){
      const {info,sprite,next,atlas,targetNodes}=entry;
      const {ground,impactFrame,frameMs}=atlas.layout;
      const actor=this.nodes[info.actor];
      let x=0,y=0;
      for(const n of targetNodes){
        const body=unitAnchor(n,w,h);
        x+=body.x;
        y+=ground?body.y:body.y-body.height*.48;
      }
      x/=targetNodes.length; y/=targetNodes.length;
      const buildup=bound((clock-entry.start)/Math.max(1,impactFrame*frameMs),0,1);
      let direction=1;
      if(info.role==='projectile'){
        direction=actor.side==='ally' ? -1 : 1;
        if(entry.impactClock===null){
          const origin=unitAnchor(actor,w,h), ax=origin.x, ay=origin.y-origin.height*.50;
          x=ax+(x-ax)*buildup;
          y=ay+(y-ay)*buildup-Math.sin(buildup*Math.PI)*h*.025;
        }
      }
      let scale=h*entry.scale/cell, rotation=info.rotation;
      if(entry.impactClock===null){
        scale*=(1-.055*buildup)*(info.finisher ? 1+.45*smooth(0,1,buildup) : 1);
        rotation-=direction*.018*Math.sin(buildup*Math.PI);
      }else{
        const age=Math.max(0,clock-entry.impactClock);
        const settle=smooth(80,(atlas.frames.length-impactFrame)*frameMs,age);
        const amplitude=entry.support ? .10 : info.role==='spark' ? .24 : .16;
        const rebound=amplitude*Math.exp(-age/90)*(.46+Math.sin(age/30));
        scale*=info.magnification*(1+rebound+settle*.11);
        rotation+=direction*(.027*Math.sin(age/42)*Math.exp(-age/118)+settle*.085);
      }
      sprite.position.set(x,y); next.position.set(x,y);
      sprite.scale.set(direction*scale,scale); next.scale.set(direction*scale,scale);
      sprite.rotation=next.rotation=rotation;
      info.scale=scale; info.angle=rotation;
    }
    emberTextureFor(kind){
      const cached=this.emberTextures.get(kind);
      if(cached)return cached;
      const canvas=document.createElement('canvas');
      const size=kind==='ring' ? 96 : kind==='soft' ? 24 : 32;
      const width=canvas.width=kind==='streak' ? 64 : size;
      const height=canvas.height=kind==='streak' ? 16 : size;
      const ctx=canvas.getContext('2d');
      if(kind==='streak'){
        const along=ctx.createLinearGradient(0,0,width,0);
        along.addColorStop(0,'#fff0');
        along.addColorStop(.23,'#ffffff78');
        along.addColorStop(.50,'#fff');
        along.addColorStop(.77,'#ffffff78');
        along.addColorStop(1,'#fff0');
        ctx.fillStyle=along;
        ctx.fillRect(0,0,width,height);

        const across=ctx.createLinearGradient(0,0,0,height);
        across.addColorStop(0,'#fff0');
        across.addColorStop(.25,'#ffffff48');
        across.addColorStop(.50,'#fff');
        across.addColorStop(.75,'#ffffff48');
        across.addColorStop(1,'#fff0');
        ctx.globalCompositeOperation='destination-in';
        ctx.fillStyle=across;
        ctx.fillRect(0,0,width,height);
      }else if(kind==='ring'){
        ctx.beginPath();
        ctx.arc(size/2,size/2,size*.45,0,2*Math.PI);
        ctx.lineWidth=1.75;
        ctx.strokeStyle='#fff';
        ctx.stroke();
      }else if(kind==='puff'){
        for(let i=0;i<7;i++){
          const seed=i*31+5;
          const x=9+14*hash01(seed), y=9+14*hash01(seed+11);
          const radius=4+5*hash01(seed+23);
          const glow=ctx.createRadialGradient(x,y,0,x,y,radius);
          glow.addColorStop(0,'#ffffffce');
          glow.addColorStop(.42,'#ffffff80');
          glow.addColorStop(1,'#fff0');
          ctx.fillStyle=glow;
          ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
        }
      }else{
        const r=size/2, glow=ctx.createRadialGradient(r,r,0,r,r,r);
        glow.addColorStop(0,'#fff');
        if(kind==='hard'){
          glow.addColorStop(.35,'#fff');
          glow.addColorStop(.50,'#ffffff00');
        }else{
          glow.addColorStop(.26,'#ffffffe8');
          glow.addColorStop(.55,'#ffffff64');
        }
        glow.addColorStop(1,'#ffffff00');
        ctx.fillStyle=glow;
        ctx.fillRect(0,0,width,height);
      }
      const base=new P.BaseTexture(canvas,{mipmap:P.MIPMAP_MODES.OFF,scaleMode:P.SCALE_MODES.LINEAR});
      const texture=new P.Texture(base);
      this.emberTextures.set(kind,texture);
      return texture;
    }
    spawnEmbers(entry,time,w,h){
      entry.emberPending=false;
      const {info,sprite}=entry;
      const element=Sky.D.hero(info.heroId).element;
      const count=entry.support ? 14 : entry.atlas.layout.mode==='group' ? 22 : 18;
      entry.emberBurst=this.createEmberBurst({key:info.key,actor:info.actor,hitIndex:info.hitIndex,element,
        tint:entry.atlas.tint,count,layer:entry.layer,x:sprite.x/w,y:sprite.y/h,time});
    }
    triggerImpactBurst(actor,target,element,heavy,time,{x,y,chest,color}){
      if(this.disposed || !this.renderer || !this.screenLayer)return false;
      const tint=this.nodes[actor].form==='awakened'?color:undefined;
      this.createEmberBurst({key:'basic-impact',actor,target,element:tint===undefined?element:undefined,tint,count:heavy?20:10,
        layer:this.layer,x,y:y-chest,time,scale:heavy?.56:.47,crossFlash:!heavy});
      return true;
    }
    createEmberBurst({key,actor,target,hitIndex=0,element,tint=emberColors[element] ?? emberColors.light,
      count,layer,x,y,time,scale=1,crossFlash=false}){
      const sequence=++this.emberBurstSequence;
      const view=new P.Container();
      view.eventMode='none';
      const slot=this.nodes[actor].slot;
      const shift=(1+slot)*.63+hitIndex*.41;
      const seed=(Math.imul(sequence,0x9e3779b1)+Math.imul(slot,0x85ebca6b)+Math.imul(hitIndex,0xc2b2ae35))>>>0;
      const highlightTint=element==='ink' ? 0xe8c8ff : mixTint(tint,0xffffff,.35);
      const darkTint=element==='ink' ? 0x7a4bb8 : mixTint(tint,0,.42);
      const core=lightSprite(this.emberTextureFor('soft'));
      const ring=crossFlash ? null : lightSprite(this.emberTextureFor('ring'),P.BLEND_MODES.NORMAL);
      if(ring)ring.tint=highlightTint;
      const cross=crossFlash ? [-.65,Math.PI/2-.65].map((angle,i)=>{
        const gleam=lightSprite(this.emberTextureFor('streak'));
        gleam.tint=i?0xffffff:highlightTint;
        gleam.rotation=angle;
        return gleam;
      }) : null;
      const fast=crossFlash?count:Math.round(count*.55), medium=crossFlash?0:Math.round(count*.30);
      const counts=[fast,medium,count-fast-medium];
      const tints=[[0xffffff,highlightTint],[highlightTint,darkTint],[darkTint,darkTint]];
      let index=0;
      const groups=emberGroups.map((settings,i)=>{
        const {size:[min,max],delayMs,textures,normal}=settings;
        const [from,to]=tints[i];
        const particles=Array.from({length:counts[i]},()=>{
          const n=index++;
          const h1=hash01(n*7+13+seed), h2=hash01(n*11+57+seed);
          const angle=shift+n*2.39996+(2*h1-1)*1.8;
          const spread=.35+h2*.95;
          const size=min+(max-min)*hash01(n*17+331+seed);
          const kind=textures[Math.floor(hash01(n*13+971+seed)*textures.length)];
          const light=lightSprite(this.emberTextureFor(kind),normal?P.BLEND_MODES.NORMAL:undefined);
          light.visible=false;
          light.tint=from;
          return {light,x:Math.cos(angle)*spread,y:Math.sin(angle)*spread,delay:target?0:delayMs*(n*31%94)/94,size};
        });
        return {settings,from,to,particles,visible:0};
      });
      // Keep translucent dust and the ring behind the additive layers.
      for(let i=groups.length-1;i>=0;i--){
        for(const {light} of groups[i].particles)view.addChild(light);
      }
      if(ring)view.addChildAt(ring,counts[2]);
      view.addChild(core);
      if(cross)view.addChild(...cross);
      view.scale.set(scale);
      const burst={key,actor,target,count,tint,visible:0,view,core,ring,cross,groups,
        x,y,startedAt:time,lifeMs:crossFlash?emberGroups[0].lifeMs:emberTailMs,atlasEndedAt:null,remainingMs:null};
      this.embers.add(burst);
      layer.addChild(view);
      return burst;
    }
    drawEmbers(time,w,h){
      for(const burst of this.embers){
        const {atlasEndedAt,startedAt,core,ring,cross,groups,lifeMs}=burst;
        const age=time-startedAt;
        const tail=atlasEndedAt===null ? 0 : bound((time-atlasEndedAt)/emberTailMs,0,1);
        // A tail ends when its last dust puff expires, within the atlas tail limit.
        const remaining=Math.min(lifeMs-age,emberTailMs*(1-tail));
        burst.remainingMs=atlasEndedAt===null && !burst.target ? null : Math.max(0,remaining);
        if(remaining<=0){this.removeEmbers(burst);continue;}
        const envelope=1-smooth(0,1,tail);
        const unit=h/720;
        burst.view.position.set(burst.x*w,burst.y*h);
        const flash=Math.max(0,1-age/emberFlashMs), shock=Math.max(0,1-age/emberRingMs);
        core.visible=flash>0;
        if(core.visible){
          core.scale.set(unit*(44+174*(1-flash**3))/core.texture.width);
          core.alpha=flash**1.6;
        }
        if(cross)for(const [i,gleam] of cross.entries()){
          gleam.visible=core.visible;
          gleam.scale.set(unit*(i?1.36:2.32)*(1.2-.2*flash),unit*.50*flash);
          gleam.alpha=flash**1.35;
        }
        if(ring){
          ring.visible=shock>0;
          if(ring.visible){
            ring.scale.set(unit*(32+218*(1-shock**2.4))/ring.texture.width);
            ring.alpha=.72*shock**1.5;
          }
        }
        burst.visible=0;
        for(const group of groups){
          const {settings:{lifeMs,speed,lift,gravity,stretch,opacity},from,to,particles}=group;
          const radialX=.16*speed, radialY=.102*speed;
          group.visible=0;
          for(const {light,x,y,delay,size} of particles){
            const ms=age-delay;
            const k=1-ms/lifeMs;
            if(k<=0 || (burst.target ? ms<0 : ms<=0)){light.visible=false;continue;}
            const t=ms/1000;
            const decay=Math.exp(-3.5*t), travel=1-decay;
            light.position.set(h*x*(.039+radialX*travel),h*(y*(.029+radialY*travel)-lift*t+.5*gravity*t*t));
            let elongation=1;
            if(stretch){
              // Differentiate the same path to align and stretch the spark along its motion.
              const vx=h*x*radialX*3.5*decay;
              const vy=h*(y*radialY*3.5*decay-lift+gravity*t);
              elongation+=Math.min(Math.hypot(vx,vy)*stretch,3.2);
              light.rotation=Math.atan2(vy,vx);
            }
            const pixels=unit*size*(.35+.65*k);
            light.scale.set(pixels*elongation/light.texture.width,pixels/light.texture.height);
            const ignition=smooth(0,.045,t);
            light.alpha=envelope*opacity*(burst.target?.64+.36*ignition:ignition)*Math.min(1,1.8*k);
            if(from!==to)light.tint=mixTint(from,to,1-k);
            light.visible=true;
            group.visible++;
          }
          burst.visible+=group.visible;
        }
      }
    }
    removeEmbers(burst){
      burst.view.destroy({children:true,texture:false,baseTexture:false});
      this.embers.delete(burst);
    }
    draw(clock,time,w,h,speed,feedbackClock=clock){
      if(this.disposed)return;
      if(this.screenLayer){
        this.drawGroundAuras(clock,w,h);
        if(this.opening)this.drawOpeningGround(w,h);
        this.drawStates(clock,w,h);
        this.drawFlights(clock,w,h);
        this.drawVideoFx(w,h);
        this.drawPartsFx(w,h);
      }
      for(const entry of this.active){
        const effectTime=entry.liveClock?feedbackClock:clock;
        if(effectTime<entry.start)continue;
        const {atlas,frames,sprite,next,info,impactClock}=entry;
        const {impactFrame,frameMs,impactHold=0}=atlas.layout;
        const phase=(impactClock===null ? effectTime-entry.start : Math.max(0,effectTime-impactClock-impactHold))/frameMs;
        const localFrame=impactClock===null ? bound(Math.floor(phase),0,impactFrame-1) : Math.floor(phase);
        const frame=impactClock===null ? localFrame : impactFrame+localFrame;
        const fade=entry.fadeAt===undefined?1:1-bound((effectTime-entry.fadeAt)/82,0,1);
        if(frame>=atlas.frames.length || !fade){
          this.remove(entry,time);
          continue;
        }
        const sub=bound(phase-localFrame,0,1-Number.EPSILON);
        const last=frame===atlas.frames.length-1;
        // Never crossfade an unreached impact into the preceding cell. After the hit
        // the authored hold leaves sub at zero until the original frame clock resumes.
        const canBlend=!!this.screenLayer && !last && (impactClock!==null || frame+1<impactFrame);
        const blend=canBlend ? smooth(.36,1,sub) : 0;
        const alpha=entry.alpha*fade*(last ? 1-smooth(.04,1,sub) : 1);
        info.sub=sub; info.blend=blend; info.nextFrame=canBlend ? frame+1 : null;
        sprite.alpha=info.alpha=alpha*(1-blend);
        next.alpha=info.nextAlpha=alpha*blend;
        if(info.startedAt===null)info.startedAt=time;
        if(frame!==info.frame){
          info.frame=frame;
          info.frames.push(frame);
          sprite.texture=frames[frame];
          if(canBlend)next.texture=frames[frame+1];
        }
        sprite.visible=true;
        next.visible=blend>0;
        this.position(entry,effectTime,w,h);
        if(entry.emberPending && impactClock!==null)
          this.spawnEmbers(entry,time,w,h);
      }
      this.drawEmbers(time,w,h);
    }
    presented(time){
      for(const {atlas,info} of this.active)
        if(info.frame===atlas.layout.impactFrame && info.renderedImpactAt===null)
          info.renderedImpactAt=time;
    }
    remove(entry,time){
      entry.sprite.destroy();
      entry.next.destroy();
      if(entry.emberBurst && time!==undefined)entry.emberBurst.atlasEndedAt=time;
      entry.info.active=false;
      this.active.delete(entry);
    }
    clear(){
      this.setOpeningProgress(null);
      this.stopVideoFx();
      this.stopPartsFx();
      for(const entry of this.active)this.remove(entry);
      for(const burst of this.embers)this.removeEmbers(burst);
      for(const texture of this.emberTextures.values())texture.destroy(true);
      this.emberTextures.clear();
      for(const flight of this.flights)this.removeFlight(flight);
      for(const state of this.statuses.values())this.removeState(state);
      for(const {view} of this.groundAuras.values())view?.destroy({children:true});
      this.groundAuras.clear();
    }
    inspect(){
      const ready=this.ultimateKeys?.filter(id=>this.atlases.has(variants[id]?.atlas || id)) || [];
      const live=this.activeVideo;
      const activeVideo=live ? {heroId:live.heroId,mirror:live.mirror,currentTime:live.video.currentTime,
        presentedMediaTime:live.mediaTime,firstPresentedTime:live.firstMediaTime,framesUploaded:live.framesUploaded,alpha:live.alpha,
        playing:!live.video.paused,held:live.heldAt!==null,playbackRate:live.video.playbackRate,
        source:live.entry.src,duration:live.spec.duration,fadeOutStart:live.spec.fadeOutStartMs ?? live.spec.duration-420,
        anchor:live.anchor,crop:[...live.shader.uniforms.uCrop],offset:[...live.shader.uniforms.uOffset]} : null;
      const active=this.activeParts;
      const partsFx=active ? {heroId:active.heroId,elapsed:active.elapsed,mirror:active.mirror,
        layers:active.layers.map(({part,source,start,end,cue,sprite})=>({part,source,start,end,cue,
          visible:sprite.visible,alpha:sprite.visible?sprite.alpha:0,x:sprite.x,y:sprite.y,
          scaleX:sprite.scale.x,scaleY:sprite.scale.y,rotation:sprite.rotation,blendMode:sprite.blendMode
        }))} : null;
      const partsReady=this.ultimateKeys?.filter(id=>this.partsReady(Sky.chibiAnim?.[id]?.awakened?.vfxParts)) ?? [];
      return {ready,active:[...this.active].map(entry=>entry.info),last:this.last,
        vfxVideos:[...new Set([...this.vfxVideos.values()].filter(v=>!v.failed && v.video.readyState>=2).map(v=>v.id))],
        activeVideo,partsFx,partsReady,
        embers:[...this.embers].map(({key,actor,target,count,visible,tint,startedAt,atlasEndedAt,remainingMs,core,ring,groups})=>
          ({key,actor,target,count,visible,tint,startedAt,atlasEndedAt,remainingMs,layers:[
            {id:'L1',count:1,visible:Number(core.visible)},
            {id:'L2',count:Number(!!ring),visible:Number(!!ring?.visible)},
            ...groups.map((group,i)=>({id:'L'+(i+3),count:group.particles.length,visible:group.visible}))
          ]})),
        artReady:[...this.artTextures.keys()],
        projectiles:[...this.flights].filter(f=>f.sprite).map(f=>({key:f.key,actor:f.actor,target:f.target,
          progress:f.progress,rotation:f.sprite.rotation,x:f.sprite.x,y:f.sprite.y,
          artKey:f.artKey,tint:f.tint,source:this.artTextures.get(f.artKey).source,blendMode:f.sprite.blendMode})),
        statuses:[...this.statuses.values()].map(s=>({key:s.key,target:s.target,phase:s.ending===null?'active':'release',
          rotation:s.sprite.rotation,perspective:s.view.scale.y/s.view.scale.x,source:s.art.source,blendMode:s.sprite.blendMode,
          x:s.view.x,y:s.view.y,layer:s.ground?'ground':'over'})),
         groundAuras:[...this.groundAuras].filter(([,aura])=>aura.view).map(([key,aura])=>{
           const {artKey,view,sprite,ring,inner,pulseProgress,syncPulseScale,revealed}=aura;
           return {key,artKey,alpha:view.alpha*sprite.alpha,scale:view.scale.x*sprite.scale.x,
             perspective:view.scale.y/view.scale.x,rotation:sprite.rotation,
             pulsing:ring.visible,pulseProgress,layer:'ground',innerRotation:inner.rotation,syncPulseScale,revealed};
         })};
    }
    destroy(){
      this.disposed=true;
      this.clear();
      this.groundAuraLayer?.destroy();
      this.groundAuraLayer=null;
      for(const entry of this.vfxVideos.values()){
        const {video}=entry;
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.remove();
      }
      this.vfxVideos.clear();
      for(const {base,frames,renderFrames=frames} of this.atlases.values()){
        for(let i=0;i<frames.length;i++){
          if(renderFrames[i]!==frames[i])renderFrames[i].destroy();
          frames[i].destroy();
        }
        base.destroy();
      }
      this.atlases.clear();
      for(const {base,texture,fragments} of this.artTextures.values()){
        for(const piece of fragments)piece.destroy();
        texture.destroy(); base.destroy();
      }
      this.artTextures.clear();
    }
  }
  Sky.BattleVfx=BattleVfx;
})();
