(() => {
  'use strict';
  const Sky = window.Sky = window.Sky || {};
  const P = window.PIXI;
  const tau = Math.PI * 2;
  const palette = {ink: 0xc18aff, ice: 0x8fefff, water: 0x69ebcd, light: 0xffdf87, gear: 0xffae61,
    blood: 0xff698f, thunder: 0x75bfff, fire: 0xff8449};
  const melee = new Set(['h01','h06','h08','h10','h11','enemy_vanguard']);
  const isMelee = id => melee.has(id) || Sky.chibiAnim?.[id]?.melee === true;
  const activeAnimation = n => n?.form==='awakened' && n.anim?.awakened ? n.anim.awakened : n?.anim;
  const awakenedTint = n => n?.form==='awakened' ? Sky.chibiAnim?.[n.heroId]?.awakened?.tint : undefined;
  const execution = new Set(['h01','h06','h11']);
  const imageCache = new Map();
  // Width, height and midpoint between the boots in the standing PNG.
  // Weapons and trailing capes often shift the centre of the image away from the feet.
  const stances = {
    h01:[1079,1081,.54], h02:[1028,1193,.49], h03:[946,1198,.57],
    h04:[1033,1239,.59], h05:[1240,1239,.52], h06:[1125,1239,.585],
    h07:[1016,1194,.50], h08:[1013,1272,.60], h09:[994,1243,.52],
    h10:[1073,1237,.49], h11:[884,1216,.52], enemy_boss_mech:[1282,1237,.54],
    enemy_vanguard:[1192,1152,.47], enemy_caster:[1156,1248,.50], enemy_striker:[1243,1102,.46]
  };
  // The scythe can extend lower than a boot or higher than the head. Calibrate
  // each current pose from the boot midpoint, lowest sole and eye line.
  const standingEyes={h01:.316,h02:.283};
  const actionStances={
    h01_windup:[441,591,.492,.972,.430],
    h01_atk:[548,528,.405,.930,.367],
    h01_hurt:[517,551,.525,.968,.355],
    h02_windup:[519,741,.498,.978,.278],
    h02_atk:[711,735,.496,.978,.287],
    h02_hurt:[605,733,.521,.978,.286]
  };
  const actionStates=['windup','atk','hurt'];
  const poseWindupMs=90, hurtPoseMs=240, landingMs=265, hitFlashMs=65, contactMs=235;
  const tallActorScale=1.42;
  const impactFlashMs=80, returnFlashMs=110, impactRingMs=240;
  const sceneLights={
    battle:{rim:0x8cc8ff,direction:[-.65,-.76],shade:0x101b38,dust:0xa8d3ff},
    battle_ch2:{rim:0xffcc84,direction:[-.82,-.57],shade:0x312039,dust:0xffd59b},
    battle_boss:{rim:0xcbadff,direction:[-.48,-.87],shade:0x1c1537,dust:0xd5beff}
  };
  const clamp = n => Math.max(0, Math.min(1, n));
  const ultimateStyles={
    h01:'melee',h06:'melee',h08:'melee',h11:'melee',
    h02:'ranged',h05:'ranged',h07:'ranged',h09:'ranged',
    h04:'shield',h03:'support',h10:'support'
  };
  const ultimateStyle=id=>ultimateStyles[id];
  const ease=(from,to,value)=>{
    const x=clamp((value-from)/Math.max(1,to-from));
    return x*x*(3-2*x);
  };
  function sampleUltimate(motion,time){
    const {style,dir,targetDX,targetDY,first,last,duration,contactAt,contactIndex=0}=motion;
    const t=Math.max(0,Math.min(time,duration));
    const firstHit=Math.max(1,Math.min(first,duration));
    const lastHit=Math.max(firstHit,Math.min(last,duration));
    const recoverAt=lastHit+Math.min(160,(duration-lastHit)*.35);
    const landAt=lastHit+Math.min(310,(duration-lastHit)*.70);
    const retreat=ease(recoverAt,duration,t), land=ease(recoverAt,landAt,t);
    const launch=ease(firstHit*.42,firstHit*.94,t);
    const crouch=ease(0,firstHit*.42,t)*(1-ease(firstHit*.44,firstHit*.74,t));
    const advance=launch*(1-retreat), airborne=launch*(1-land);
    const age=contactAt===undefined ? Infinity : Math.max(0,t-contactAt);
    const recoil=Math.exp(-age/62), parity=contactIndex%2 ? -1 : 1;
    const landingAge=t-landAt;
    const landing=landingAge>=0 ? Math.sin(landingAge*.053)*Math.exp(-landingAge/69)*(1-retreat) : 0;
    const alpha=ease(0,Math.min(180,firstHit*.66),t)*(1-ease(landAt,duration,t));
    const phase=t<firstHit*.42?'windup':t<firstHit?'launch':t<=recoverAt?'strike':t<landAt?'land':'return';
    const pose={dx:0,dy:0,lift:0,tilt:0,sx:1,sy:1,weaponAngle:0,weaponScale:1.45,
      weaponAlpha:alpha,weaponX:.26,weaponY:-.65,trail:0,groundWave:null,phase};
    if(style==='melee'){
      const span=(contactIndex%3===2 ? 220 : contactIndex%2===1 ? 198 : 164)*Math.PI/180;
      const stroke=Number.isFinite(age) ? parity*span*(ease(-38,98,age)-.5) : -.82-.56*crouch;
      pose.dx=targetDX*.83*advance-dir*.022*crouch+dir*.012*recoil*airborne;
      pose.dy=targetDY*.83*advance;
      pose.lift=airborne*(.135+.012*Math.sin(t/145));
      pose.tilt=dir*(.32*advance-.15*crouch+.19*parity*recoil*airborne);
      pose.sx=1+.115*crouch-.08*airborne+.09*landing;
      pose.sy=1-.16*crouch+.10*airborne-.12*landing;
      pose.weaponX=.30+.11*airborne;
      pose.weaponY=-.62-.15*airborne;
      pose.weaponAngle=stroke*(1-retreat);
      pose.weaponScale=1.44+.16*airborne+.04*recoil;
      pose.trail=Math.max(crouch*.30,airborne*(.42+.58*recoil));
    }else if(style==='ranged'){
      const charge=ease(firstHit*.17,firstHit*.89,t);
      const aim=Number.isFinite(age)?1-ease(42,205,age):0;
      pose.dx=-dir*(.051*advance+.015*recoil*airborne);
      pose.dy=-.013*advance;
      pose.lift=airborne*(.085+.010*Math.sin(t/158));
      pose.tilt=dir*(-.22*advance-.18*recoil*airborne+.23*aim*airborne);
      pose.sx=1+.055*crouch-.04*airborne+.08*landing;
      pose.sy=1-.075*crouch+.075*airborne-.115*landing;
      pose.weaponX=.23+.25*aim;
      pose.weaponY=-.62-.37*charge*(1-aim);
      pose.weaponAngle=(-1.20*charge-1.42*Math.sin(charge*Math.PI)+1.32*aim)*(1-retreat);
      pose.weaponScale=1.40+.14*charge+.10*recoil;
      pose.trail=airborne*(.28+.72*Math.max(aim,recoil));
    }else if(style==='shield'){
      const jump=ease(firstHit*.38,firstHit*.72,t)*(1-ease(firstHit*.80,firstHit,t));
      const impact=Number.isFinite(age)?1-ease(60,340,age):0;
      pose.dx=targetDX*advance-dir*.009*impact;
      pose.dy=targetDY*advance;
      pose.lift=.154*jump;
      pose.tilt=dir*(.27*impact+.10*advance-.19*jump);
      pose.sx=1+.08*crouch+.16*recoil;
      pose.sy=1-.12*crouch+.08*jump-.19*recoil;
      pose.weaponX=.34+.11*impact;
      pose.weaponY=-.63-.48*jump+.27*impact;
      pose.weaponAngle=-1.16*jump+.35*impact;
      pose.weaponScale=1.45+.20*Math.max(jump,impact);
      pose.trail=.65*jump+.35*impact;
      if(age<410)pose.groundWave=age/410;
    }else{
      const orbit=t*Math.PI*2/Math.max(480,Math.min(850,firstHit));
      pose.dx=dir*.019*Math.sin(orbit)*airborne;
      pose.dy=-.012*advance;
      pose.lift=airborne*(.09+.022*Math.sin(orbit*.60));
      pose.tilt=dir*.22*Math.sin(orbit)*airborne;
      pose.sx=1+.072*Math.sin(orbit+.3)*airborne+.06*landing;
      pose.sy=1-.055*Math.sin(orbit+.3)*airborne-.09*landing;
      pose.weaponX=.20+.45*Math.cos(orbit)*airborne;
      pose.weaponY=-.68+.28*Math.sin(orbit)*airborne;
      pose.weaponAngle=(orbit-1.15)*(1-retreat);
      pose.weaponScale=1.43+.15*airborne+.05*recoil;
      pose.trail=airborne*(.62+.38*recoil);
    }
    if(t>=duration)return {...pose,dx:0,dy:0,lift:0,tilt:0,sx:1,sy:1,weaponAlpha:0,trail:0,groundWave:null};
    return pose;
  }
  // Normalized grip, relative size and a neutral rotation for the original PNG.
  const weaponGrips={
    h01:[.36,.58,.78,0], h02:[.30,.66,.72,.18], h03:[.50,.51,.72,.05], h04:[.47,.45,.70,0],
    h05:[.50,.63,.68,-.12], h06:[.50,.49,.72,0], h07:[.32,.66,.73,.12], h08:[.22,.73,.75,0],
    h09:[.37,.61,.79,.13], h10:[.78,.17,.74,Math.PI], h11:[.33,.64,.78,0]
  };
  const bodyTrailMs=210, weaponTrailCount=4, atlasHitDelay=80;
  const shockwaveMs=260, chromaticMs=100;
  const bloomThreshold=.62, bloomStrength=.55;
  // Filter coordinates describe the captured rectangle in CSS pixels. inputSize
  // and inputClamp are supplied by Pixi for the actual DPR and pooled texture.
  const impactFragment=`
    precision highp float;
    varying vec2 vTextureCoord;
    uniform sampler2D uSampler;
    uniform vec4 inputSize, inputClamp, outputFrame;
    uniform vec2 uCenter, uSplitCenter, uSplitExtentInv;
    uniform float uRadius, uWidth, uAmplitude, uGlint, uSplit, uImpactGrade;
    uniform float uBloomThreshold, uBloomStrength;

    void main() {
      vec2 uv = vTextureCoord;
      vec2 pixel = uv * inputSize.xy;
      float band = 0.0;
      float edge = 0.0;
      if (uAmplitude > 0.0) {
        vec2 delta = pixel + outputFrame.xy - uCenter;
        float radiusSquared = dot(delta, delta);
        float inner = max(0.0, uRadius - uWidth);
        float outer = uRadius + uWidth;
        if (radiusSquared >= inner * inner && radiusSquared < outer * outer) {
          float distance = sqrt(radiusSquared);
          float ring = (distance - uRadius) / uWidth;
          band = 1.0 - smoothstep(0.15, 1.0, abs(ring));
          vec2 room = min(pixel, outputFrame.zw - pixel);
          edge = smoothstep(1.0, 15.0, min(room.x, room.y));
          float bend = sin(ring * 3.14159) * band * edge * uAmplitude;
          uv -= delta / max(distance, 1.0) * bend * inputSize.zw;
        }
      }
      uv = clamp(uv, inputClamp.xy, inputClamp.zw);
      vec4 color = texture2D(uSampler, uv);
      if (uSplit > 0.0) {
        vec2 d = (pixel + outputFrame.xy - uSplitCenter) * uSplitExtentInv;
        float ellipse = dot(d, d);
        if (ellipse < 1.0) {
          float room = min(uv.x - inputClamp.x, inputClamp.z - uv.x) * inputSize.x;
          float weight = (1.0 - smoothstep(0.38, 1.0, ellipse)) * smoothstep(0.0, 9.0, room);
          vec2 split = vec2(uSplit * weight * inputSize.z, 0.0);
          color.r = mix(color.r, texture2D(uSampler, clamp(uv + split, inputClamp.xy, inputClamp.zw)).r, 0.78);
          color.b = mix(color.b, texture2D(uSampler, clamp(uv - split, inputClamp.xy, inputClamp.zw)).b, 0.78);
          color.a = max(color.a, max(color.r, color.b));
        }
      }
      // The backdrop is a CSS layer. A faint specular glint keeps the ripple
      // visible in transparent space, while the captured actors actually refract.
      float glint = band * band * uGlint * edge * (1.0 - color.a);
      if (uImpactGrade > 0.0) {
        float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(0.0001, color.a);
        float silver = smoothstep(0.19, 0.78, luma) * color.a;
        color.rgb = mix(color.rgb, vec3(silver), uImpactGrade);
      }
      vec4 result = color + vec4(vec3(0.72, 0.88, 1.0) * glint, glint);
      if (uBloomStrength > 0.0) {
        vec2 stepUV = inputSize.zw * 2.4;
        vec3 bloom = vec3(0.0);
        for (int y = -1; y <= 1; ++y) {
          for (int x = -1; x <= 1; ++x) {
            vec2 offset = vec2(float(x), float(y)) * stepUV;
            vec3 sampleLight = texture2D(uSampler, clamp(uv + offset, inputClamp.xy, inputClamp.zw)).rgb;
            float luma = dot(sampleLight, vec3(0.299, 0.587, 0.114));
            bloom += sampleLight * max(0.0, luma - uBloomThreshold);
          }
        }
        vec3 bloomOut = bloom * (uBloomStrength / 9.0);
        result.rgb += bloomOut;
        result.a = clamp(result.a + max(bloomOut.r, max(bloomOut.g, bloomOut.b)), 0.0, 1.0);
      }
      gl_FragColor = result;
    }`;

  class CameraImpulses {
    constructor(layer, renderer) {
      this.layer=layer;
      this.area=new P.Rectangle();
      const create=()=>new P.Filter(undefined,impactFragment,{
        uCenter:new Float32Array(2),uSplitCenter:new Float32Array(2),uSplitExtentInv:new Float32Array(2),
        uRadius:0,uWidth:1,uAmplitude:0,uGlint:0,uSplit:0,uImpactGrade:0,
        uBloomThreshold:bloomThreshold,uBloomStrength:0
      });
      this.shockwaveFilter=create();
      this.chromaticFilter=create();
      // Both variants share the same program. Compile before the first impact.
      renderer.shader.bind(this.shockwaveFilter,true);
    }
    shockwave(time,targets,ground) {
      this.wave={time,targets,ground};
    }
    chromatic(time,target) {
      this.split={time,target};
    }
    draw(time,w,h,dpr,cam,offsetX=0,grade=0) {
      if(!this.wave && !this.split && !grade){this.detach();return;}
      if(this.wave && time-this.wave.time>=shockwaveMs)this.wave=null;
      if(this.split && time-this.split.time>=chromaticMs)this.split=null;
      if(!this.wave && !this.split && !grade){this.detach();return;}

      // Fuse simultaneous effects in one full-density pass. Each filter can also
      // run independently, with its inactive branch skipped inside the shader.
      const filter=this.wave ? this.shockwaveFilter : this.chromaticFilter;
      const u=filter.uniforms;
      u.uImpactGrade=grade;
      u.uBloomThreshold=bloomThreshold;
      u.uBloomStrength=bloomStrength;
      if(this.wave) {
        const wave=this.wave, t=clamp((time-wave.time)/shockwaveMs);
        if(wave.targets) {
          let x=0,y=0;
          for(const target of wave.targets) {
            const point=target.pose;
            x+=point ? point.x/w : target.x+target.dx;
            const height=point ? point.size/h : .204*target.magnification*target.depth;
            y+=(point ? point.y/h : target.y+target.dy)-(wave.ground?0:height*.48);
          }
          wave.originX=x/wave.targets.length;
          wave.originY=y/wave.targets.length;
          wave.targets=null;
        }
        const strength=wave.ground?.72:1;
        wave.x=wave.originX*w*cam.zoom+cam.x;
        u.uCenter[0]=wave.x+offsetX;
        wave.y=u.uCenter[1]=wave.originY*h*cam.zoom+cam.y;
        wave.radius=u.uRadius=h*(.018+.29*(1-(1-t)**1.25));
        wave.amplitude=u.uAmplitude=4.2*strength*(1-t)**1.45;
        u.uWidth=Math.max(8,h*.026);
        u.uGlint=.11*strength*(1-t)**1.5;
        wave.progress=t;
      }else u.uAmplitude=u.uGlint=0;
      if(this.split) {
        const target=this.split.target, pose=target.pose;
        const size=pose?.size ?? h*.204*target.magnification*target.depth;
        const width=pose?.width ?? size;
        // Only the contact and its surrounding flare need the two extra samples.
        // Keep the rest of the camera clear, including unrelated faces.
        u.uSplitCenter[0]=(pose?.x ?? (target.x+target.dx)*w)*cam.zoom+cam.x+offsetX;
        u.uSplitCenter[1]=((pose?.y ?? (target.y+target.dy)*h)-size*.48)*cam.zoom+cam.y;
        u.uSplitExtentInv[0]=1/(Math.max(width*.86+24,h*.18)*cam.zoom);
        u.uSplitExtentInv[1]=1/(Math.max(size*.79+20,h*.18)*cam.zoom);
        const t=clamp((time-this.split.time)/chromaticMs);
        this.split.offset=u.uSplit=4.2*Math.exp(-4.2*t)*(1-t);
        this.split.progress=t;
      }else u.uSplit=0;
      filter.resolution=dpr;
      this.area.x=offsetX;
      this.area.width=w;
      this.area.height=h;
      if(this.current!==filter) {
        if(this.current)this.current.uniforms.uBloomStrength=0;
        this.layer.filterArea=this.area;
        this.layer.filters=[filter];
        this.current=filter;
      }
    }
    detach() {
      if(!this.current)return;
      this.current.uniforms.uBloomStrength=0;
      this.layer.filters=null;
      this.layer.filterArea=null;
      this.current=null;
    }
    inspect() {
      const {wave,split}=this, active=[];
      if(wave)active.push('shockwave');
      if(split)active.push('chromatic');
      return {active,shockwave:wave ? {x:wave.x,y:wave.y,radius:wave.radius,amplitude:wave.amplitude,
        progress:wave.progress,duration:shockwaveMs} : null,
        chromatic:split ? {offset:split.offset,progress:split.progress,duration:chromaticMs} : null,
        bloom:wave || split ? {threshold:bloomThreshold,strength:bloomStrength} : null};
    }
    destroy() {
      this.detach();
      this.wave=this.split=null;
      this.shockwaveFilter.destroy();
      this.chromaticFilter.destroy();
    }
  }

  // Flash inside the original silhouette, including thin hair and transparent weapons.
  if (P) {
    class ActorShader extends P.BatchShaderGenerator {
      generateSampleSrc(count) {return super.generateSampleSrc(count).replace(/vTextureCoord/g,'uv');}
    }
    class ActorGeometry extends P.BatchGeometry {
      constructor() {
        super();
        this.addAttribute('aActorOptics',this._buffer,4,false,P.TYPES.FLOAT);
      }
    }
    class ActorBatch extends P.BatchRenderer {
      constructor(renderer) {
        super(renderer);
        this.geometryClass=ActorGeometry;
        this.vertexSize=10;
        this.rim=new Float32Array(3);
      }
      setShaderGenerator() {
        const vertex=P.BatchRenderer.defaultVertexSrc
          .replace('attribute float aTextureId;','attribute float aTextureId; attribute vec4 aActorOptics; varying vec4 vActorOptics;')
          .replace('vTextureId = aTextureId;','vTextureId = aTextureId; vActorOptics = aActorOptics;');
        this.shaderGenerator=new ActorShader(vertex,`
          precision highp float;
          varying vec2 vTextureCoord; varying vec4 vColor; varying float vTextureId;
          varying vec4 vActorOptics;
          uniform sampler2D uSamplers[%count%];
          uniform vec3 uRim;
          vec4 actorPixel(vec2 uv){vec4 color; %forloop% return color;}
          void main(){
            vec2 uv=vTextureCoord;
            float foot=vActorOptics.y;
            if(foot>0.0){
              float height=clamp((foot-uv.y)/foot,0.0,1.0);
              float sway=smoothstep(0.18,0.97,height);
              uv.x-=vActorOptics.x*sway;
              uv.y+=vActorOptics.x*0.19*sway*height;
              uv=clamp(uv,vec2(0.0),vec2(1.0));
            }
            vec4 base=actorPixel(uv);
            if(foot>0.0 && base.a>.025){
              // In-silhouette light preserves premultiplied alpha. The one
              // adjacent sample measures only the key-light-facing edge.
              vec2 nearUv=clamp(uv+vActorOptics.zw,vec2(0.0),vec2(1.0));
              float edge=smoothstep(.07,.67,base.a-actorPixel(nearUv).a);
              float solid=smoothstep(.14,.82,base.a);
              float contact=smoothstep(foot-.102,foot-.015,uv.y);
              base.rgb=base.rgb*(1.0-.125*contact);
              base.rgb=mix(base.rgb,uRim*base.a,edge*solid*.29*(1.0-.79*contact));
            }
            if(vColor.r >= vColor.a*.02){gl_FragColor=base*vColor;return;}
            vec2 hit=vColor.gb/max(vColor.a,.001);
            vec3 gleam=hit.y<.25 ? vec3(1.0) : hit.y<.75 ? vec3(1.0,.97,.86) : vec3(1.0,.91,1.0);
            gl_FragColor=vec4(mix(base.rgb,gleam*base.a,hit.x),base.a)*vColor.a;
          }`);
      }
      contextChange() {
        super.contextChange();
        this._shader.uniforms.uRim=this.rim;
      }
      setRim(rgb) {
        this.rim.set([(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255]);
      }
      packInterleavedGeometry(sprite,buffer,indices,offset,index) {
        const {uint32View:colors,float32View:values}=buffer;
        const start=offset/this.vertexSize, texture=sprite.texture.baseTexture;
        const tint=P.Color.shared.setValue(sprite._tintRGB)
          .toPremultiplied(Math.min(sprite.worldAlpha,1),texture.alphaMode>0);
        const uvs=sprite.uvs, points=sprite.vertexData;
        const optics=sprite.actorOptics;
        for(let i=0;i<points.length;i+=2) {
          values[offset++]=points[i]; values[offset++]=points[i+1];
          values[offset++]=uvs[i]; values[offset++]=uvs[i+1];
          colors[offset++]=tint; values[offset++]=texture._batchLocation;
          values[offset++]=optics[0]; values[offset++]=optics[1];
          values[offset++]=optics[2]; values[offset++]=optics[3];
        }
        for(const corner of sprite.indices)indices[index++]=start+corner;
      }
    }
    P.extensions.add({name:'skyBattleActors',type:P.ExtensionType.RendererPlugin,ref:ActorBatch});
  }

  function getImage(url) {
    if (!imageCache.has(url)) {
      const image = new Image();
      const loading = new Promise((resolve, reject) => {
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('无法读取战斗星灵原图'));
      });
      imageCache.set(url, loading);
      loading.catch(() => imageCache.delete(url));
      image.src = url;
    }
    return imageCache.get(url);
  }

  // The two painters use the same world coordinates. Canvas2D keeps battle playable
  // when the browser or operating system has disabled WebGL.
  class Paint {
    constructor(graphics, ctx) { this.g = graphics; this.ctx = ctx; }
    color(value, alpha) {
      return 'rgba(' + ((value >> 16) & 255) + ',' + ((value >> 8) & 255) + ',' + (value & 255) + ',' + alpha + ')';
    }
    ellipse(x, y, rx, ry, color, alpha, stroke = 0) {
      if (alpha <= 0 || rx <= 0 || ry <= 0) return;
      if (this.g) {
        this.g.lineStyle(stroke, color, alpha);
        if (!stroke) this.g.beginFill(color, alpha);
        this.g.drawEllipse(x, y, rx, ry);
        if (!stroke) this.g.endFill();
      } else {
        const c = this.ctx;
        c.beginPath(); c.ellipse(x,y,rx,ry,0,0,tau);
        if (stroke) { c.strokeStyle = this.color(color,alpha); c.lineWidth = stroke; c.stroke(); }
        else { c.fillStyle = this.color(color,alpha); c.fill(); }
      }
    }
    path(points, color, alpha, width = 0) {
      if (alpha <= 0) return;
      if (this.g) {
        const g = this.g;
        g.lineStyle(width,color,alpha);
        if (!width) g.beginFill(color,alpha);
        g.moveTo(points[0],points[1]);
        for(let i = 2; i < points.length; i += 2) g.lineTo(points[i],points[i+1]);
        if (!width) {g.closePath(); g.endFill();}
      } else {
        const c = this.ctx;
        c.beginPath(); c.moveTo(points[0],points[1]);
        for (let i = 2; i < points.length; i += 2) c.lineTo(points[i],points[i+1]);
        if (width) { c.strokeStyle = this.color(color,alpha); c.lineWidth = width; c.stroke(); }
        else { c.closePath(); c.fillStyle = this.color(color,alpha); c.fill(); }
      }
    }
  }
  function bounds(slot, side) {
    const row = slot % 3, front = slot < 3;
    const x = (front ? .386 : .225) - row * .062;
    const rearInset=front?0:(row+1)*.012;
    return {x: side === 'ally' ? x : 1-x-rearInset, y:(front ? .545 : .512)+row*.142,depth:[.88,.96,1.04][row]};
  }
  function polygon(cx,cy,rx,ry,sides,angle=0) {
    const points = [];
    for(let i = 0; i <= sides; i++) {
      const a = angle + i*tau/sides;
      points.push(cx+Math.cos(a)*rx,cy+Math.sin(a)*ry);
    }
    return points;
  }
  class BattleCamera {
    constructor() {this.reset();}
    reset() {
      this.zoom=this.backdropZoom=1;
      this.x=this.y=this.focus=this.kickX=this.kickY=this.rebound=0;
      this.aim={x:.5,y:.5}; this.kick=null; this.move=null; this.zoomImpact=null;
    }
    frame(aim,time) {
      const target=aim?1:0;
      this.move={from:this.focus,to:target,start:time,ms:aim?250:260};
      if(aim)this.aim=aim;
    }
    strike(dir,power,time,coalesce=false,ultimate) {
      if(coalesce && this.kick?.start===time && this.kick.power>power)return;
      this.kick={dir,power,start:time};
      if(ultimate!==undefined)this.zoomImpact={start:time,power,ultimate};
    }
    update(time,w,h,left,right,top=Infinity,bottom=-Infinity) {
      if(this.move){
        const m=this.move,t=clamp((time-m.start)/m.ms);
        this.focus=m.from+(m.to-m.from)*t*t*(3-2*t);
        if(t===1)this.move=null;
      }
      let dx=0,dy=0;
      if(this.kick){
        const {start,dir,power}=this.kick, t=clamp((time-start)/190);
        const wave=Math.cos(t*tau*2.5)*Math.exp(-4*t)*(1-t);
        dx=dir.x*w*power*wave; dy=(dir.y+.25)*h*power*wave;
        if(t===1)this.kick=null;
      }

      // Keep the basic foreground punch and give ultimate impacts a separate lens spring.
      this.rebound=0;
      let punch=0;
      if(this.zoomImpact){
        const {start,power,ultimate}=this.zoomImpact;
        const t=clamp((time-start)/(ultimate?210:190/3)), decay=(1-t)**2;
        if(ultimate)this.rebound=Math.min(1,power/.0192)*decay*(.095*Math.sin(t*tau)-.026*Math.cos(t*tau));
        else punch=.04*(power/.009)*decay;
        if(t===1)this.zoomImpact=null;
      }
      this.backdropZoom=Math.max(1,1+.06*this.focus+this.rebound);
      const overflow=this.kick?9:0;
      const edge=5, gutter=Math.max(6,w*.007,overflow+edge);
      // Share the inset when the lineup fills the view. Keep room for the kick
      // without making the zoom limit depend on the current shake direction.
      const inset=Math.max(6,w*.007,edge+overflow/2);
      const width=right-left, height=bottom-top;
      const widthLimit=width>0 ? (w-2*inset)/width : Infinity;
      const heightLimit=height>0 ? (h-2*inset)/height : Infinity;
      this.zoom=Math.min(this.backdropZoom+punch,widthLimit,heightLimit);
      const insetX=Math.min(gutter,(w-width*this.zoom)/2), insetY=Math.min(gutter,(h-height*this.zoom)/2);
      const minX=insetX-left*this.zoom, maxX=w-insetX-right*this.zoom;
      const minY=insetY-top*this.zoom, maxY=h-insetY-bottom*this.zoom;
      const desiredX=(1-this.zoom)*this.aim.x*w+(.5-this.aim.x)*.16*this.focus*w;
      const desiredY=(1-this.zoom)*this.aim.y*h+(.51-this.aim.y)*.12*this.focus*h;
      const framedX=Math.max(minX,Math.min(maxX,desiredX));
      const framedY=Math.max(minY,Math.min(maxY,desiredY));
      const reachX=Math.min(overflow,insetX-edge), reachY=Math.min(overflow,insetY-edge);
      this.x=Math.max(minX-reachX,Math.min(maxX+reachX,framedX+dx));
      this.y=Math.max(minY-reachY,Math.min(maxY+reachY,framedY+dy));
      this.kickX=dx; this.kickY=dy;
    }
  }
  class BattleScene {
    constructor(host, units, powerSave, scene=document.getElementById('bleed')?.dataset.scene) {
      this.host = host;
      this.powerSave = powerSave;
      const hasBoss=units.some(unit=>unit.boss);
      this.nodes = units.map(u => {
        const sourceFacing=u.heroId.startsWith('enemy_') ? 'left' : 'right';
        const mirror=sourceFacing!==(u.side==='enemy' ? 'left' : 'right');
        const position=bounds(u.slot,u.side);
        // Keep both upper guards readable around the mech's wide wings.
        if(hasBoss && u.side==='enemy'){
          if(u.slot===0){position.x-=.058;position.y-=.026;}
          if(u.slot===3)position.x+=.020;
        }
        return {...position,key:u.key,slot:u.slot,side:u.side,heroId:u.heroId,sourceFacing,mirror,
          boss:u.boss,magnification:u.boss ? 1.52 : 1,hp:u.hp,maxHp:u.maxHp,shield:u.shield,rage:u.rage,
          status:{...u.status},form:'base',sprite:null,dx:0,dy:0,actionLift:0};
      });
      this.byKey = Object.fromEntries(this.nodes.map(n => [n.key,n]));
      this.nodes.sort((a,b) => a.y-b.y);
      this.camera = new BattleCamera();
      this.feedbackClock=0;
      this.hitstopRemaining=0;
      this.basicWindupMs=80;
      this.basicHitMs=255;
      this.trails=[];
      this.bursts=[];
      this.impactRings=[];
      this.lastReturnPulse=null;
      this.landings=[];
      this.focus = null;
      this.effects = [];
      this.textures = new Map();
      this.actionTextures = new Map();
      this.rigTextures = new Set();
      this.animTextures = new Map();
      this.ratio = window.devicePixelRatio || 1;
      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('aria-label','星盘战台，左方我队六个阵位，右方敌队六个阵位');
      this.domLayer = document.createElement('div');
      this.domLayer.className = 'battle-dom-units';
      this.domLayer.style.transformOrigin='0 0';
      this.rim=document.createElement('div');
      this.rim.setAttribute('aria-hidden','true');
      this.rim.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0';
      this.impactFlash=document.createElement('div');
      this.impactFlash.className='battle-impact-flash';
      this.impactFlash.setAttribute('aria-hidden','true');
      this.impactFlash.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:2;background:#fff;opacity:0';
      this.flashStart=null;
      this.flashPeak=0;
      this.flashDuration=impactFlashMs;
      host.append(this.domLayer,this.canvas,this.impactFlash);
      const backdrop=document.querySelector('#bleed[data-page="battle"]');
      this.backdrop=powerSave?null:backdrop;
      (backdrop || host).append(this.rim);
      // Avoid consuming two WebGL contexts just to test support. Renderer's exception
      // uses a fresh canvas, since a canvas cannot switch its context type.
      try {
        P.BaseTexture.defaultOptions.mipmap = P.MIPMAP_MODES.ON;
        P.BaseTexture.defaultOptions.scaleMode = P.SCALE_MODES.LINEAR;
        this.app = new P.Application({view:this.canvas, width:2,height:2, resolution:window.devicePixelRatio || 1,
          backgroundAlpha:0, autoDensity:true, antialias:true, powerPreference:'high-performance',
          autoStart:false, sharedTicker:false, eventMode:'none'});
        this.battleCamera = new P.Container();
        // Keep the screen CG between the world and the camera-aligned contact pass.
        this.cameraScales=[];
        const scaleLayer=parent=>{
          if(powerSave)return parent;
          const layer=new P.Container();
          parent.addChild(layer);
          this.cameraScales.push(layer);
          return layer;
        };
        const world=scaleLayer(this.battleCamera);
        this.groundFxLayer = new P.Container();
        this.unitLayer = new P.Container();
        this.unitLayer.sortableChildren=true;
        this.overFxLayer = new P.Container();
        this.flags = new P.Container();
        this.groundRings=new P.Graphics();
        this.sparks=new P.Graphics();
        this.sparks.blendMode=P.BLEND_MODES.ADD;
        this.groundFxLayer.addChild(this.groundRings);
        this.groundInk=new Paint(this.groundRings,null);
        this.sparkInk=new Paint(this.sparks,null);
        this.overlay = new P.Graphics();
        this.overFxLayer.addChild(this.overlay,this.sparks);
        world.addChild(this.groundFxLayer,this.unitLayer,this.overFxLayer);
        this.app.stage.addChild(this.battleCamera);
        if(!powerSave){
          this.screenFxLayer = new P.Container();
          this.screenFxLayer.eventMode='none';
          this.screenFxLayer.visible=false;
          this.contactFxLayer=new P.Container();
          this.contactFxLayer.eventMode='none';
          this.performerLayer=new P.Container();
          this.contactSpace=scaleLayer(this.contactFxLayer);
          this.contactSpace.addChild(this.performerLayer,this.sparks);
          this.app.stage.addChild(this.screenFxLayer,this.contactFxLayer);
        }
        this.vfx=new Sky.BattleVfx(this.overFxLayer,this.app.renderer,this.byKey,this.groundFxLayer,this.screenFxLayer,host);
        this.app.stage.addChild(this.flags);
        this.app.ticker.maxFPS = powerSave ? 30 : 60;
        this.ink = new Paint(this.overlay,null);
      } catch (err) {
        const fresh = this.canvas.cloneNode(false);
        this.canvas.replaceWith(fresh); this.canvas = fresh;
        this.ctx = fresh.getContext('2d');
        this.shadowInk = this.ink = new Paint(null,this.ctx);
        if(P)this.vfx=new Sky.BattleVfx(new P.Container(),null,this.byKey,new P.Container());
      }
      if(this.app && !powerSave){
        const key=Object.hasOwn(sceneLights,scene) ? scene : 'battle';
        this.lighting={key,...sceneLights[key],ao:.125};
        this.app.renderer.plugins.skyBattleActors.setRim(this.lighting.rim);
        this.impulses=new CameraImpulses(this.battleCamera,this.app.renderer);
      }
      this.resize();
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(host);
    }
    get hasCinema() {return !!this.screenFxLayer && !this.disposed;}
    resize() {
      this.w = this.host.clientWidth;
      this.h = this.host.clientHeight;
      if (!this.w || !this.h) return;
      this.ratio = window.devicePixelRatio || 1;
      if (this.app) {
        this.fitRenderSurface(true);
      } else {
        this.canvas.width = Math.round(this.w*this.ratio);
        this.canvas.height = Math.round(this.h*this.ratio);
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = 'high';
      }
    }
    fitRenderSurface(reposition=false) {
      const wide=!!this.vfx?.activeVideo?.framesUploaded && innerWidth*9>innerHeight*16 && innerWidth>this.w;
      const width=wide?innerWidth:this.w;
      const {renderer,stage}=this.app;
      const resized=renderer.screen.width!==width || renderer.screen.height!==this.h || renderer.resolution!==this.ratio;
      if(!resized && !reposition)return;

      // Only the screen CG uses the wide drawing buffer. Keep camera effects
      // and health gauges at their original safe-stage coordinates and clip.
      const left=wide?this.host.getBoundingClientRect().left:0;
      if(resized){
        renderer.resolution=this.ratio;
        renderer.resize(width,this.h);
      }
      this.canvas.style.left=wide?-left+'px':'';
      this.host.classList.toggle('battle-wide-cg',wide);
      stage.x=left;
      if(!this.screenFxLayer)return;
      this.screenFxLayer.x=-left;
      if(wide){
        if(!this.stageClip){
          this.stageClip=new P.Graphics();
          stage.addChild(this.stageClip);
        }
        this.stageClip.clear().beginFill(0xffffff).drawRect(0,0,this.w,this.h).endFill();
      }
      this.battleCamera.mask=this.contactFxLayer.mask=this.flags.mask=wide?this.stageClip:null;
      if(this.stageClip)this.stageClip.renderable=false;
    }
    footMark(ink,enemy) {
      if(enemy) {
        // Fade the crimson spill into the ground beyond the brighter perimeter.
        for(let step=0;step<6;step++) {
          ink.ellipse(0,0,129-step*5,22-step*1.75,0xfb3159,.045+step*.011);
        }
      }
      if(this.lighting){
        const [x,y]=this.lighting.direction,shade=this.lighting.shade;
        for(let step=0;step<4;step++){
          const reach=48-step*7;
          ink.ellipse(-x*reach,-y*reach*.24,117-step*9,17-step*2,shade,.08+step*.046);
        }
        ink.ellipse(0,0,81,9.8,shade,.34);
        ink.ellipse(0,0,57,6.2,0x0b0b21,.51);
      }else{
        ink.ellipse(0,0,100,12,0x20172f,.45);
        ink.ellipse(0,0,66,7.4,0x171123,.47);
      }
      if(enemy){
        ink.ellipse(0,0,101,14.2,0x691330,.92,6);
        ink.ellipse(0,0,101,14.2,0xff536e,.97,3.7);
        ink.ellipse(0,0,91,10.9,0xffa3ab,.72,1.6);
      }
    }
    async actorImage(id,state,url,offline) {
      const key=state==='idle' ? id : id+'_'+state;
      const calibration=state==='idle' ? stances[id] : actionStances[key];
      const raw=await getImage(url);
      const w=raw.naturalWidth,h=raw.naturalHeight;
      const matched=calibration && w===calibration[0] && h===calibration[1];
      const packed=(!calibration || matched) && (await offline)?.[key];
      const image=packed ? await getImage(packed).catch(()=>raw) : raw;
      const padded=h>64 && (matched || state!=='idle' && !calibration);
      const footX=matched ? calibration[2] : state==='idle' ? .5 : stances[id]?.[2] ?? .5;
      const footY=matched && state!=='idle' ? calibration[3] : padded ? 1-16/h : .985;
      const eye=matched && state!=='idle' ? calibration[4] : standingEyes[id] ?? .30;
      const heightFactor=padded ? .972/(1-32/h) : 1;
      return {id,key,state,image,w,h,footX,footY,eye,heightFactor,direct:location.protocol==='file:' && image===raw};
    }
    async rigImages(id) {
      const parts=await Promise.all(['body','back','weapon'].map(async part=>{
        const url=await Sky.art.loadRig(id,part);
        if(!url)return null;
        const image=await getImage(url).catch(()=>null);
        return image ? {image,path:Sky.art.rig(id,part)} : null;
      }));
      return {body:parts[0],back:parts[1],weapon:parts[2]};
    }
    rigTexture(image) {
      const base=new P.BaseTexture(image,{mipmap:P.MIPMAP_MODES.ON,scaleMode:P.SCALE_MODES.LINEAR,anisotropicLevel:8});
      const texture=new P.Texture(base);
      this.rigTextures.add(texture);
      this.app.renderer.texture.bind(base);
      return texture;
    }
    createRig(n,model,art) {
      const root=new P.Container(),bodyPivot=new P.Container(),backLayer=new P.Container(),weaponPivot=new P.Container();
      root.eventMode='none';
      const bodySprite=new P.Sprite(model.texture);
      bodySprite.anchor.set(model.footX,model.footY);
      bodySprite.pluginName='skyBattleActors';
      bodySprite.actorOptics=new Float32Array(4);
      let backSprite=null,weaponSprite=null,weaponArc=null,weaponTrails=[];
      if(art.back?.texture){
        backSprite=new P.Sprite(art.back.texture);
        backLayer.addChild(backSprite);
      }
      if(art.weapon?.texture && n.grip){
        const [gx,gy]=n.grip;
        weaponSprite=new P.Sprite(art.weapon.texture);
        weaponSprite.anchor.set(gx,gy);
        if(!this.powerSave){
          const color=n.weaponColor;
          weaponArc=new P.Graphics();
          weaponArc.blendMode=P.BLEND_MODES.ADD;
          weaponPivot.addChild(weaponArc);
          weaponTrails=Array.from({length:weaponTrailCount},()=>{
            const trail=new P.Sprite(art.weapon.texture);
            trail.anchor.set(gx,gy);
            trail.tint=color;
            trail.blendMode=P.BLEND_MODES.ADD;
            trail.visible=false;
            return trail;
          });
        }
        weaponPivot.addChild(...weaponTrails,weaponSprite);
      }
      weaponPivot.visible=false;
      this.shadowShapes ||= {};
      if(!this.shadowShapes[n.side]){
        const shape=new P.Graphics();
        this.footMark(new Paint(shape,null),n.side==='enemy');
        this.shadowShapes[n.side]=shape;
      }
      n.shadow=this.shadowShapes[n.side].clone();
      n.sprite=bodySprite;
      n.rig={root,bodyPivot,backLayer,backSprite,bodySprite,weaponPivot,weaponSprite,weaponTrails,weaponArc};
      bodyPivot.addChild(backLayer,bodySprite,weaponPivot);
      root.addChild(n.shadow,bodyPivot);
      root.zIndex=n.y*this.h;
      this.unitLayer.addChild(root);
    }
    async animImages(id,maxSize) {
      const entry=Sky.chibiAnim?.[id];
      if(!entry?.idle || !maxSize)return null;
      const loadForm=async (spec,states)=>{
        if(!states.every(state=>spec?.[state]))return null;
        const assets=states.map(state=>{
          const meta=spec[state];
          return {state,meta,w:meta.cols*meta.cellW,h:meta.rows*meta.cellH};
        });
        if(!assets.every(({meta,w,h})=>meta.frames>0 && meta.frames<=meta.cols*meta.rows &&
          meta.heightRatio>0 && w>0 && w<=maxSize && h>0 && h<=maxSize))return null;
        const sheets=await Promise.all(assets.map(async ({state,meta,w,h})=>{
          const image=new Image();
          image.src=meta.src;
          try{await image.decode();}catch{return null;}
          return image.naturalWidth===w && image.naturalHeight===h ? {image,meta,state} : null;
        }));
        return sheets.every(Boolean) ? sheets : null;
      };
      const [base,awakened]=await Promise.all([
        loadForm(entry,entry.atk?['idle','atk']:['idle']),
        loadForm(entry.awakened,['idle','atk'])
      ]);
      return base ? {base,awakened} : null;
    }
    cacheAnimation(id,sheets,standing) {
      const {texture,gl}=this.app.renderer, entry=Sky.chibiAnim[id];
      const referenceScale=entry.scale || tallActorScale;
      const referenceHeight=(sheets.base[0].meta.footY-standing.eye)*referenceScale;
      const cacheForm=(source,spec,formKey)=>{
        if(!source)return null;
        const {scale=referenceScale,tint,ultVideo,vfxParts}=spec;
        const form={scale,tint,ultVideo,vfxParts};
        const idle=source[0].meta;
        try{
          for(const {image,meta,state} of source){
            const {cols,cellW:w,cellH:h,footX,footY,heightRatio}=meta;
            const heightScale=idle.heightRatio/heightRatio;
            // Keep the eye-to-sole height constant across both sheets and forms.
            const eye=footY-referenceHeight/(scale*heightScale);
            const base=new P.BaseTexture(image,{mipmap:P.MIPMAP_MODES.OFF,scaleMode:P.SCALE_MODES.LINEAR});
            const frames=[],key=state==='idle'?formKey:formKey+'_atk';
            form[state]={...meta,frames,base};
            texture.bind(base);
            if(gl.isContextLost() || gl.getError()===gl.OUT_OF_MEMORY)throw new Error('Animation texture unavailable');
            for(let frame=0;frame<meta.frames;frame++){
              const rect=new P.Rectangle((frame%cols)*w,Math.floor(frame/cols)*h,w,h);
              frames.push({...standing,key,state,frame,w,h,footX,footY,eye,heightScale,src:meta.src,
                texture:new P.Texture(base,rect)});
            }
          }
        }catch{
          this.destroyAnimationForm(form);
          return null;
        }
        return form;
      };
      const anim=cacheForm(sheets.base,entry,id);
      if(!anim)return null;
      anim.awakened=cacheForm(sheets.awakened,entry.awakened,id+'_awakened');
      this.animTextures.set(id,anim);
      return anim;
    }
    destroyAnimationForm(form) {
      for(const state of ['idle','atk']){
        const sheet=form?.[state];
        if(!sheet)continue;
        for(const {texture} of sheet.frames)texture.destroy();
        sheet.base.destroy();
      }
    }
    async load() {
      const heroes=[...new Set(this.nodes.map(n=>n.heroId))];
      const gl=this.app?.renderer.gl;
      const maxAnimSize=gl && /^https?:$/.test(location.protocol) ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 0;
      const offlineTextures=this.app ? Sky.art.loadOfflineTextures() : null;
      let offlinePoses;
      const effectsReady=this.vfx?.preload(heroes);
      const catalog=Sky.art.loadPoses();
      const sources=await Promise.all(heroes.map(async id=>{
        const idleReady=this.actorImage(id,'idle',Sky.art(id,'chibi'),offlineTextures);
        const rigReady=this.rigImages(id);
        const animReady=this.animImages(id,maxAnimSize);
        const [idle,art,sheets]=await Promise.all([idleReady,rigReady,animReady,catalog]);
        if(this.disposed)return null;
        const anim=sheets ? this.cacheAnimation(id,sheets,idle) : null;
        // Legacy poses are needed when decoding or GPU upload rejects the replacement.
        const needsPoses=!art.body && !anim;
        const models=needsPoses ? await Promise.all(actionStates.map(state=>{
          const url=Sky.art.pose(id,state);
          if(!url)return null;
          if(this.app)offlinePoses??=Sky.art.loadOfflinePoses();
          return this.actorImage(id,state,url,offlinePoses).catch(()=>null);
        })) : [];
        return {models:[idle,...models.filter(Boolean)],art,anim};
      }));
      if (this.disposed) return;
      for(const {models,art,anim} of sources) {
        const idle=models[0],id=idle.id;
        for(const model of models){
          if(this.app && !model.direct){
            const base=new P.BaseTexture(model.image,{mipmap:P.MIPMAP_MODES.ON,scaleMode:P.SCALE_MODES.LINEAR,anisotropicLevel:8});
            model.texture=new P.Texture(base);
            (model===idle ? this.textures : this.actionTextures).set(model.key,model.texture);
            // The first attack shouldn't have to upload a newly switched pose.
            if(model!==idle)this.app.renderer.texture.bind(base);
          }
          if(model!==idle){
            // Normalize the eye-to-sole body, not the full accessory silhouette.
            model.heightFactor=idle.heightFactor*(idle.footY-idle.eye)/(model.footY-model.eye);
          }
        }
        if(this.app && !anim)for(const part of Object.values(art))if(part)part.texture=this.rigTexture(part.image);
        const poses=Object.fromEntries(models.map(model=>[model.state,model]));
        let rigBody=null;
        if(art.body && !anim){
          const {image,texture}=art.body,w=image.naturalWidth,h=image.naturalHeight;
          const footY=h>64?1-16/h:.985;
          rigBody={...idle,key:id+'_body',image,texture,w,h,footX:.5,footY,direct:false,
            heightFactor:idle.heightFactor*(idle.footY-idle.eye)/Math.max(.5,footY-idle.eye)};
        }
        for(const n of this.nodes.filter(n=>n.heroId===id)) {
          n.poses=poses;
          n.anim=anim;
          n.rigArt=art;
          n.rigBody=rigBody;
          if(n.side==='ally' && (anim || rigBody))n.magnification*=anim?.scale ?? tallActorScale;
          n.grip=weaponGrips[id];
          n.weaponColor=palette[Sky.D.hero(id).element] || palette.light;
          n.model=anim?.idle.frames[0] || rigBody || idle;
          if(n.model.texture)this.createRig(n,n.model,art);
          else if(this.app && idle.direct){
            const body=document.createElement('div');
            body.className='battle-file-unit '+n.side;
            const shadow=document.createElement('i');
            const portrait=idle.image.cloneNode();
            const weapon=art.weapon?.image.cloneNode();
            portrait.alt='';
            body.append(shadow,portrait);
            if(weapon){weapon.alt='';weapon.hidden=true;body.append(weapon);}
            this.domLayer.append(body);
            n.dom={body,shadow,portrait,weapon};
          }
        }
      }
      for(const n of this.nodes) {
        if(this.app) {
          n.flag=new P.Graphics();
          n.flagInk=new Paint(n.flag,null);
          this.flags.addChild(n.flag);
        }
      }
      this.ready = true;
      this.render(performance.now(),0);
      await effectsReady;
    }
    setOpeningProgress(elapsed,clock) {
      this.vfx?.setOpeningProgress(elapsed,clock);
    }
    planUltimate(action,clock,speed) {
      this.ultimatePlan=this.vfx?.plan(action,clock,speed);
      return this.ultimatePlan;
    }
    videoElapsed(now,speed,elapsed,clock) {
      return this.vfx?.videoElapsed(now,speed,elapsed,clock) ?? null;
    }
    state(units) {
      for(const u of units) Object.assign(this.byKey[u.key],{hp:u.hp,shield:u.shield,rage:u.rage,status:{...u.status}});
    }
    setForm(actorKey,form) {
      const n=this.byKey[actorKey];
      if(!n || n.form===form || form!=='awakened' || !Sky.chibiAnim?.[n.heroId]?.awakened)return false;
      n.form=form;
      n.awakenedAt=this.feedbackClock;
      if(n.anim?.awakened)n.magnification*=n.anim.awakened.scale/n.anim.scale;
      return true;
    }
    attackSound(key) {return isMelee(this.byKey[key].heroId)?'slash':'cast';}
    advanceClock(delta,wallDelta=delta) {
      // Contact glints and camera feedback use real time at every battle speed.
      this.feedbackClock+=wallDelta;
      const held=Math.min(delta,this.hitstopRemaining);
      this.hitstopRemaining-=held;
      return delta-held;
    }
    basicAttack(actorKey) {
      const n=this.byKey[actorKey], fallback=Sky.chibiAnim?.[n?.heroId]?.atk;
      return activeAnimation(n)?.atk || (fallback?.beats?.length>=2 ? fallback : null);
    }
    basicDuration(actorKey) {
      return this.basicAttack(actorKey)?.durationMs;
    }
    basicHitTime(actorKey) {
      const atk=this.basicAttack(actorKey);
      return atk ? Math.round(atk.durationMs*atk.hitProgress) : this.basicHitMs;
    }
    beginAction(action,clock,duration,firstHit=this.basicHitTime(action.actor)) {
      this.actionStart=clock; this.trailIndex=0;
      this.action=action;
      this.openingImpact=true;
      const n=this.byKey[action.actor];
      const primary=action.hits.filter(hit=>!hit.auxiliary && !hit.periodic && hit.kind!=='state');
      this.impactHit=this.hasCinema && action.kind==='ultimate' ?
        action.hits.findLastIndex(hit=>hit.kind==='damage' && hit.amount>0 && !hit.auxiliary && !hit.periodic &&
          this.byKey[hit.target]?.side!==n.side) : -1;
      const style=action.kind==='ultimate' && ultimateStyle(n.heroId);
      if(style){
        const target=this.byKey[primary[0]?.target], dir=n.side==='ally'?1:-1;
        const x=style==='shield'?.5-dir*.05:target?.x ?? n.x+dir*.14;
        const y=style==='shield'?.644:target?.y ?? n.y;
        this.ultimateMotion={node:n,style,dir,target,targetDX:x-n.x,targetDY:y-n.y,elapsed:0,
          contactIndex:-1,plan:this.ultimatePlan};
        // The live rig shares the battle camera above the CG, below the hit sparks and HUD.
        if(n.rig && this.performerLayer)this.performerLayer.addChild(n.rig.root);
        this.moveUltimate(0,duration || this.ultimatePlan?.duration || 610,clock);
      }
      if(!primary.length)return;
      if(action.kind==='basic')this.vfx?.launchBasic(action,clock,firstHit);
      if(action.kind==='ultimate' && !this.powerSave){
        const targets=[...new Set(primary.map(hit=>this.byKey[hit.target]))];
        const cx=targets.reduce((sum,t)=>sum+t.x,0)/targets.length;
        const cy=targets.reduce((sum,t)=>sum+t.y,0)/targets.length;
        this.camera.frame({x:(n.x+cx*2)/3,y:(n.y+cy*2)/3-.11},this.feedbackClock);
      }
    }
    setUltimateCues(motion,duration) {
      const plan=motion.plan, events=plan?.presentation?.events;
      const primary=hit=>!hit.auxiliary && !hit.periodic && hit.timing!=='before' && hit.kind!=='state';
      const cues=events ? events.filter(event=>primary(event.hit)).map(event=>event.due) :
        this.action.hits.flatMap((hit,i)=>primary(hit)?[plan?.due[i] ?? atlasHitDelay+108*i]:[]);
      motion.events=events;
      motion.duration=duration;
      motion.first=cues[0] ?? Math.min(170,duration*.36);
      motion.last=cues.at(-1) ?? duration*.58;
    }
    moveUltimate(elapsed,duration,clock) {
      const motion=this.ultimateMotion;
      if(!motion)return;
      const {node,plan}=motion;
      let pose;
      if(plan?.presentation?.interrupted){
        motion.recovery ||= {start:elapsed,pose:node.rigPose || sampleUltimate(motion,motion.elapsed)};
        const {start,pose:from}=motion.recovery;
        const rest=1-ease(start,duration,elapsed);
        pose={...from,dx:from.dx*rest,dy:from.dy*rest,lift:from.lift*rest,tilt:from.tilt*rest,
          sx:1+(from.sx-1)*rest,sy:1+(from.sy-1)*rest,weaponAlpha:from.weaponAlpha*rest,
          trail:from.trail*rest,groundWave:null,phase:'return'};
      }else{
        if(duration!==motion.duration || motion.events!==plan?.presentation?.events)this.setUltimateCues(motion,duration);
        if(motion.turn){
          const {start,dx,dy,target}=motion.turn;
          const progress=ease(start,start+142,elapsed);
          motion.targetDX=dx+(target.x-node.x-dx)*progress;
          motion.targetDY=dy+(target.y-node.y-dy)*progress;
          if(progress===1)motion.turn=null;
        }
        pose=sampleUltimate(motion,elapsed);
      }
      motion.elapsed=elapsed;
      motion.clock=clock;
      if(this.powerSave){
        pose={...pose,dx:pose.dx*.42,dy:pose.dy*.42,lift:pose.lift*.38,tilt:pose.tilt*.54,trail:0,groundWave:null};
      }else if(motion.style==='melee' && node.rig && !motion.recovery){
        const gap=Math.min(38,motion.first*.13);
        while(this.trailIndex<4){
          const at=motion.first*.68-(3-this.trailIndex)*gap;
          if(elapsed<at)break;
          this.trailIndex++;
          if(elapsed-at<bodyTrailMs)this.bodyGhost(node,sampleUltimate(motion,at),clock-(elapsed-at));
        }
      }
      node.dx=pose.dx;
      node.dy=pose.dy-pose.lift;
      node.actionLift=pose.lift;
      node.rigPose=pose;
    }
    rigContact(actor,target,hit,due,meta) {
      const motion=this.ultimateMotion,event=meta.presentation;
      if(motion?.node.key!==actor || hit.source!==actor || hit.auxiliary || hit.periodic ||
        event?.stateOnly || event?.collapsed || hit.kind==='state')return;
      const beat=event?.beatAt ?? due;
      if(beat===motion.lastBeat)return;
      motion.lastBeat=beat;
      motion.contactAt=motion.elapsed;
      motion.contactIndex++;
      if(motion.style==='melee' && motion.target!==target){
        motion.target=target;
        motion.turn={start:motion.elapsed,dx:motion.targetDX,dy:motion.targetDY,target};
      }
      this.moveUltimate(motion.elapsed,motion.duration,motion.clock);
    }
    elapsedAction(actor,target,progress,dash,elapsed=progress*430) {
      const n=this.byKey[actor],dest=this.byKey[target];
      if(!n || !dest || !dash)return;
      const dir=n.side==='ally'?1:-1, close=isMelee(n.heroId);
      const atk=this.basicAttack(actor);
      if(atk){
        const duration=atk.durationMs,t=progress*duration;
        const returnAt=Math.min(.98,Math.max(.84,atk.beats?.at(-1)?.at ?? 0));
        const step=close ? ease(0,duration*.14,t)*(1-ease(duration*returnAt,duration,t)) : 0;
        n.dx=(dest.x-dir*(atk.stopOffset ?? .14)-n.x)*step;
        n.dy=(dest.y-n.y)*step;
        n.actionLift=0;
        n.basicPose={progress,phase:progress<.14?'launch':progress<returnAt?'strike':'return',tilt:0,sx:1,sy:1};
        return;
      }
      const windup=this.basicWindupMs;
      const pull=Math.sin(clamp(elapsed/windup)*Math.PI*.5)*.013;
      if(elapsed<windup){
        const load=clamp(elapsed/windup);
        n.dx=-dir*pull; n.dy=n.actionLift=0;
        n.basicPose={phase:'windup',tilt:-dir*.16*load,sx:1+.06*load,sy:1-.08*load,weaponAngle:-.85*load};
        return;
      }
      const lunge=clamp((elapsed-windup)/135);
      const reach=1-2**(-9*lunge);
      const back=clamp((elapsed-this.basicHitMs)/(430-this.basicHitMs));
      const settle=(1-back)**2*(1-2*back);
      const stretch=reach*(1-back);
      n.basicPose={phase:elapsed<this.basicHitMs?'launch':'return',tilt:dir*.23*stretch,
        sx:1-.05*stretch,sy:1+.085*stretch,weaponAngle:-.85+1.58*stretch};
      if(close){
        const step=reach*settle;
        n.dx=((dest.x-n.x)*.82*step)-dir*pull*(1-reach);
        n.actionLift=Math.sin(lunge*Math.PI)*.035;
        n.dy=(dest.y-n.y)*.78*step-n.actionLift;
      }else{
        const recoil=clamp((elapsed-windup)/130);
        n.dx=dir*(.024*Math.sin(recoil*Math.PI)-pull*(1-recoil));
        n.actionLift=.009*Math.sin(recoil*Math.PI);
        n.dy=-n.actionLift;
      }
      while(n.rig && !this.powerSave && this.trailIndex<2){
        const at=Math.max(windup+8,poseWindupMs)+this.trailIndex*32;
        if(elapsed<at)break;
        this.trailIndex++;
        if(elapsed-at>=bodyTrailMs)continue;
        const t=(at-windup)/135, launch=1-2**(-9*t);
        const drift=Math.sin(t*Math.PI);
        this.bodyGhost(n,{dx:close?(dest.x-n.x)*.82*launch-dir*.013*(1-launch):dir*.024*drift,
          dy:close?(dest.y-n.y)*.78*launch:0,lift:drift*(close?.035:.009),tilt:dir*.19*launch,sx:.96,sy:1.07},
          this.actionStart+at);
      }
    }
    bodyGhost(n,pose,start) {
      const model=n.anim ? this.actorModel(n,start,Infinity) :
        n.rigBody || (n.poses.atk?.texture ? n.poses.atk : n.poses.idle);
      const ghost=new P.Sprite(model.texture);
      const scale=this.h*.204*n.magnification*n.depth*model.heightFactor*(model.heightScale ?? 1)/model.h;
      ghost.eventMode='none';
      ghost.anchor.set(model.footX,model.footY);
      ghost.scale.set((n.mirror?-1:1)*pose.sx*scale,pose.sy*scale);
      ghost.blendMode=P.BLEND_MODES.ADD;
      ghost.tint=palette[Sky.D.hero(n.heroId).element] || palette.light;
      ghost.rotation=pose.tilt;
      ghost.position.set((n.x+pose.dx)*this.w,(n.y+pose.dy-pose.lift)*this.h);
      ghost.zIndex=(n.y+pose.dy)*this.h-1;
      const parent=n.rig.root.parent;
      parent.addChildAt(ghost,parent.getChildIndex(n.rig.root));
      this.trails.push({sprite:ghost,start,node:n});
    }
    resetMotion(clearEffects=false) {
      if(this.focus && !this.powerSave){
        this.previousFocus=this.focus;
        this.camera.frame(null,this.feedbackClock);
      }
      this.focus=null;
      this.action=null;
      const performer=this.ultimateMotion?.node;
      if(performer){
        if(performer.rig && this.performerLayer)this.unitLayer.addChild(performer.rig.root);
        performer.shadowFlight=performer.shadowReturn=performer.lastGround=null;
      }
      this.ultimateMotion=null;
      for(const trail of this.trails)trail.sprite.destroy();
      this.trails.length=0;
      this.ultimatePlan=null;
      this.vfx?.stopVideoFx();
      this.vfx?.stopPartsFx();
      if(clearEffects){
        this.effects.length=0;
        this.landings.length=0;
        this.bursts.length=0; this.lastImpact=null; this.hitstopRemaining=0;
        this.impactRings.length=0; this.lastReturnPulse=null;
        this.flashStart=null; this.flashPeak=0; this.flashDuration=impactFlashMs;
        this.impactFlash.style.opacity=0;
        this.camera.reset(); this.previousFocus=null;
        this.rim.style.opacity=0; this.rimStart=null;
        this.groundRings?.clear(); this.sparks?.clear();
        this.overlay?.clear();
        this.setOpeningProgress(null);
        this.vfx?.destroy();
        this.impulses?.destroy();
        this.impulses=null;
      }
      for(const n of this.nodes){
        n.dx=n.dy=n.actionLift=0;
        n.rigPose=n.basicPose=null;
        if(n.rig)n.rig.weaponPivot.visible=!n.anim && !!n.rigBody && !!n.rig.weaponSprite;
        if(clearEffects)n.reaction=n.shadowFlight=n.shadowReturn=n.landing=null;
      }
    }
    applyHitState(hit) {
      const n = this.byKey[hit.target];
      if(!n)return null;
      if(hit.hp!==undefined)n.hp=hit.hp;
      if(hit.shield!==undefined)n.shield=hit.shield;
      if(hit.rage!==undefined)n.rage=hit.rage;
      if(hit.status)n.status={...hit.status};
      return n;
    }
    impactContact(n,color) {
      const size=n.pose?.size ?? this.h*.204*n.depth*n.magnification;
      return {
        x:(n.pose?.x ?? (n.x+n.dx)*this.w)/this.w,
        y:(n.pose?.y ?? (n.y+n.dy)*this.h)/this.h,
        chest:size*.49/this.h,color
      };
    }
    startImpactFlash(start,peak,duration) {
      const sameFrame=this.flashStart===start;
      this.flashPeak=sameFrame ? Math.max(this.flashPeak,peak) : peak;
      this.flashDuration=sameFrame ? Math.max(this.flashDuration,duration) : duration;
      this.flashStart=start;
      this.impactFlash.style.opacity=String(this.flashPeak);
    }
    returnPulse(actorKey,targetKey) {
      if(this.powerSave || this.disposed)return;
      const actorNode=this.byKey[actorKey], anchor=this.byKey[targetKey] || actorNode, start=this.feedbackClock;
      const flashAlpha=.34, ringScale=1.55, power=.0155;
      const color=awakenedTint(actorNode) ?? palette[Sky.D.hero(actorNode?.heroId)?.element] ?? palette.light;
      const contact=anchor ? this.impactContact(anchor,color) : {x:.5,y:.58,chest:0,color};
      this.startImpactFlash(start,flashAlpha,returnFlashMs);
      this.impactRings.push({...contact,start,heavy:true,scale:ringScale});
      this.camera.strike({x:actorNode?.side==='enemy'?-.85:.85,y:-.35},power,start);
      this.lastReturnPulse={actor:actorKey,target:anchor?.key ?? null,at:start,flashAlpha,flashDuration:returnFlashMs,ringScale,power};

      // Cutins can finish between battle ticks. Present the handoff without advancing the action clock.
      this.render(performance.now(),this.actionStart);
    }
    impactPulse(n,hit,clock,{attacker,ultimate,index,meta,entries,contact,finisher,heavy,guardBreak,split,accent,quietSupport}) {
      const result={hold:0,pulseClock:null,flashAlpha:0,flashDuration:impactFlashMs,ringTriggered:false};
      if(this.powerSave || hit.periodic || meta.presentation?.collapsed)return result;

      const damage=hit.kind==='damage';
      if(this.impulses && ultimate && !quietSupport && !hit.auxiliary &&
        (damage ? n.side!==attacker.side : n.side===attacker.side)) {
        const plan=this.ultimatePlan;
        const screenHit=damage && index===this.impactHit;
        const videoBeat=!!plan?.videoVfx && plan.targets.has(index);
        const shock=split ? heavy : this.openingImpact || heavy || screenHit || videoBeat;
        const color=split ? shock : heavy || screenHit || videoBeat ||
          (this.openingImpact && execution.has(attacker.heroId));
        if(shock) {
          const group=entries?.find(entry=>entry.info.role==='group');
          this.impulses.shockwave(clock,group ? group.info.targets.map(key=>this.byKey[key]) : [n],
            !damage && hit.kind==='heal');
        }
        if(damage && color)this.impulses.chromatic(clock,n);
        this.openingImpact=false;
      }

      if(!damage && (!finisher || quietSupport))return result;
      const start=this.feedbackClock;
      const scale=meta.basicBeat && heavy ? 1.35 : 1;
      this.impactRings.push({...contact,start,heavy:heavy || finisher,scale});
      if(meta.basicBeat && heavy)this.impulses?.shockwave(clock,[n],false);
      result.pulseClock=start;
      result.ringTriggered=true;
      if(meta.sharedBeat)return result;

      result.flashAlpha=meta.basicBeat ? (heavy?.24:.12) : heavy || finisher ? .28 : ultimate ? .18 : .10;
      this.startImpactFlash(start,result.flashAlpha,impactFlashMs);
      if(heavy){
        this.rimStart=start;
        this.rim.style.boxShadow='inset 0 0 '+(finisher || hit.crit ? 3.2 : 1.9)+'cqw #'+contact.color.toString(16).padStart(6,'0');
      }

      const progression=meta.beats>1?clamp((meta.beat-1)/(meta.beats-1)):0;
      const requested=meta.basicBeat ? (heavy?85:38+Math.round(8*progression)) :
        !damage?100:finisher?120:guardBreak?100:hit.crit?90:accent?85:
          split?55+Math.round(10*progression):45+Math.round(4*progression);
      result.hold=Math.min(requested,meta.holdLimit ?? Infinity);
      this.hitstopRemaining=Math.max(this.hitstopRemaining,result.hold);
      return result;
    }
    hit(actor,hit,element,ultimate,clock,effectClock,index,due,meta={}) {
      const previousShield=this.byKey[hit.target]?.shield || 0;
      const n=this.applyHitState(hit);
      if(!n)return;
      if(ultimate)this.rigContact(actor,n,hit,due,meta);
      if(hit.kind==='state'){
        if(ultimate && meta.presentation?.commit!==false)this.vfx?.markVideoHit(index);
        return;
      }
      if(hit.periodic)
        this.effects.push({actor:hit.source || actor,target:n.key,element:'fire',periodic:true,start:clock,duration:330});
      const damage=hit.kind==='damage', plan=ultimate ? this.ultimatePlan : null;
      const finisher=ultimate && !!meta.finisher;
      const presentation=meta.presentation;
      const quietSupport=presentation?.support && !damage;
      const split=presentation?.count && !presentation.collapsed && !presentation.support;
      const light=meta.basicBeat ? meta.emphasis==='light' : split && presentation.emphasis==='light';
      const accent=split && presentation.emphasis==='accent';
      const guardBreak=damage && previousShield>0 && hit.shield===0;
      const heavy=damage && !hit.periodic && !presentation?.collapsed &&
        (meta.basicBeat ? meta.emphasis==='heavy' : finisher || accent || hit.crit || guardBreak);
      // A deferred rage update keeps its ledger open after the heal has played.
      const painted=presentation?.support || presentation?.commit!==false;
      if(plan?.videoVfx && painted)this.vfx.markVideoHit(index);
      if(presentation?.stateOnly)return;
      const entries=plan?.byHit.get(index);
      const attacker=this.byKey[actor];
      const tint=damage && hit.source===actor && !hit.periodic ? awakenedTint(attacker) : undefined;
      const contact=this.impactContact(n,tint ?? palette[element] ?? palette.light);
      const {hold,...pulse}=this.impactPulse(n,hit,clock,
        {attacker,ultimate,index,meta,entries,contact,finisher,heavy,guardBreak,split,accent,quietSupport});
      if(damage){
        const source=this.byKey[hit.source] || attacker;
        const dx=(n.x-source.x)*this.w,dy=(n.y-source.y)*this.h,dist=Math.hypot(dx,dy)||1;
        const dir={x:dx/dist,y:dy/dist};
        const strength=meta.basicBeat ? (heavy?1.15:.55) : hit.periodic?.34:heavy?1:light?.69:.82;
        const hue=meta.basicBeat ? 'white' : hit.crit || guardBreak ? 'gold' : ['h01','h11'].includes(source.heroId) ? 'plum' : 'white';
        n.reaction={dir,start:this.feedbackClock,motionStart:effectClock,strength,hue};
        if(meta.basicBeat && !this.powerSave)n.reaction.flashPeak=pulse.flashAlpha;
        const basicBurst=meta.basicBeat && !this.powerSave &&
          this.vfx?.triggerImpactBurst(source.key,n.key,element,heavy,clock,contact);
        const sparks=this.powerSave?0:basicBurst?(heavy?20:10):heavy?14:hit.periodic?3:light?5:8;
        this.lastImpact={actor,target:n.key,critical:!!hit.crit,finisher:finisher || !!meta.basicFinisher,guardBreak,heavy,hold,sparks,
          localSpark:!this.powerSave,beat:meta.beat,beats:meta.beats,...pulse};
        if(!this.powerSave){
          const strong=finisher || hit.crit;
          const power=meta.basicBeat ? (heavy?.0135:meta.beat===1?.005:.006) :
            strong?.0192:heavy?.0136:light?.0037:ultimate?.0077:.0056;
          if(!hit.periodic && (!meta.sharedBeat || strong) && !presentation?.collapsed)
            this.camera.strike(dir,power,this.feedbackClock,!!presentation,ultimate);
          if(!basicBurst)this.bursts.push({...contact,start:this.feedbackClock,dir,count:sparks,heavy,periodic:!!hit.periodic});
        }
        if(basicBurst)return;
      }else{
        if(hit.kind==='heal' && (!quietSupport || hit.amount>0))this.vfx?.healRing(n.key,effectClock);
        if(finisher && pulse.flashAlpha>0){
          this.camera.strike({x:this.byKey[actor].side==='ally'?.70:-.70,y:-.52},.009,this.feedbackClock,false,true);
          this.lastImpact={actor,target:n.key,critical:false,finisher,hold,sparks:0,beat:meta.beat,beats:meta.beats,...pulse};
        }
      }
      if(plan)this.vfx.impact(entries,effectClock,clock);
      const covered=plan && (plan.targets.has(index) || !damage);
      const effectActor=hit.source || actor;
      const screenContact=!!(plan?.videoVfx || plan?.partsVfx);
      const spark=damage && !hit.periodic && (!covered || screenContact) && (!ultimate || plan || hit.auxiliary) &&
        this.vfx?.spark(effectActor,n.key,index,due,effectClock,clock,{heavy,covered:screenContact,
          layer:screenContact?this.contactSpace:undefined,feedbackClock:this.feedbackClock,tint});
      if(!covered && !spark && !hit.periodic){
        const fallbackUltimate=ultimate && !plan;
        this.effects.push({actor:effectActor,target:n.key,element,tint,ultimate:fallbackUltimate,
          start:clock,duration:fallbackUltimate?625:325});
      }
    }
    effect(p,e,time) {
      const actor=this.byKey[e.actor], target=this.byKey[e.target];
      const w=this.w,h=this.h, x=(target.x+target.dx)*w,y=(target.y+target.dy-.10)*h;
      const t=clamp((time-e.start)/e.duration), fade=1-t, color=e.tint ?? palette[e.element] ?? palette.light;
      const dir=actor.side==='ally' ? 1 : -1, cx=(actor.x+actor.dx)*w,cy=(actor.y+actor.dy-.1)*h;
      const r=h*(e.ultimate ? .19 : .07), k=t*r;
      if(e.periodic){
        for(let i=0;i<3;i++){
          const xx=x+(i-1)*r*.40,yy=y-t*r*.8+(i%2)*r*.36;
          p.path([xx-r*.11,yy+r*.32,xx,yy+r*.11,xx+r*.09,yy-r*.30,xx+r*.18,yy+r*.03],
            color,fade,h*.004*fade);
        }
      } else if (!e.ultimate) {
        p.path([x-dir*r*.7,y+r*.4,x+dir*r*.5*fade,y-r*.35],e.tint ?? 0xffefc5,fade,h*.005*fade);
      } else if (e.element==='ice') {
        for(let i=0;i<6;i++) {
          const xx=x+(i-2.5)*r*.24, yy=y-r*(1.7+Math.sin(i)*.5)*(1-t);
          p.path([xx-r*.12,yy-r*.5,xx+r*.045,yy-r*.27,xx+r*.04,yy+r*.13,xx-r*.06,yy-r*.025],color,fade*.9);
          p.path([xx-r*.12,yy-r*.5,xx+r*.04,yy+r*.13],0xeaffff,fade,h*.002);
        }
      } else if (e.element==='ink') {
        // The curved ribbons taper at both ends. A slender silver core follows
        // the same blade while the shorter trail opens into seven ink petals.
        const sweep=.65+.60*t, petals=.38+.80*Math.sin(t*Math.PI*.8);
        for(let j=0;j<2;j++) {
          const edge=[],inner=[],spine=[];
          for(let i=0;i<=18;i++) {
            const f=i/18, wgt=Math.sin(f*Math.PI),xx=x+dir*(f-.5)*r*(2.25+j*.30)*sweep;
            const yy=y+r*((f-.48)*.76-wgt*(.58+j*.19)+(j-.5)*.33)+r*.13*t;
            edge.push(xx,yy);
            inner.unshift(xx,yy+r*wgt*(j?.085:.16)*fade);
            if(i>1&&i<18) spine.push(xx,yy+r*wgt*.02);
          }
          p.path([...edge,...inner],j?0xc089fd:0x7d39ce,fade*(j?.83:.9));
          p.path(spine,j?0xf5d6ff:0xe5b8ff,fade*.94,h*.0028);
        }
        for(let j=0;j<7;j++) {
          const a=-Math.PI*.92+j*Math.PI*.14, length=r*(.36+(j%2)*.14)*petals;
          const vx=Math.cos(a)*length, vy=Math.sin(a)*length, px=-vy*.18,py=vx*.18;
          const baseY=y+r*.18;
          p.path([x,baseY,x+vx*.26+px,baseY+vy*.26+py,x+vx*.66+px,baseY+vy*.66+py,
            x+vx,baseY+vy,x+vx*.62-px,baseY+vy*.62-py,x+vx*.30-px,baseY+vy*.30-py],j%2?0xca85ff:0x9050ed,fade*.61);
          p.path([x,baseY,x+vx*.46,baseY+vy*.46,x+vx,baseY+vy],0xf2d4ff,fade*.78,h*.0018);
        }
      } else if (e.element==='blood') {
        for(let j=0;j<3;j++) {
          const path=[];
          for(let i=0;i<=13;i++) {
            const f=i/13, xx=(f-.5)*r*2;
            path.push(x+dir*xx, y+(j-1)*r*.25+Math.sin(f*Math.PI)*r*.5+(f-.5)*r*.6);
          }
          p.path(path,color,fade*.85,h*.012*fade+h*.002);
        }
      } else if (e.element==='light') {
        p.path(polygon(x,y,r*(.5+t*.3),r*(.72+t*.2),6,-Math.PI/2),color,fade,h*.006);
        p.path(polygon(x,y,r*.42,r*.54,4,0),0xffffdd,fade*.9,h*.003);
        p.path([x-r*.5,y,x+r*.5,y,x,y,x,y-r*.88],color,fade,h*.007);
      } else if (e.element==='gear') {
        const end=Math.min(1,t*3+.35);
        for(let j=-1;j<=1;j++) {
          const off=j*r*.09;
          p.path([cx+(x-cx)*Math.max(0,end-.6),cy+(y-cy)*Math.max(0,end-.6)+off,cx+(x-cx)*end,cy+(y-cy)*end+off],color,fade,h*.008);
        }
        p.path(polygon(x,y,r*.47,r*.47,8,t*2),0xffe2a4,fade,h*.003);
      } else {
        for(let i=0;i<3;i++) {
          const rr=r*((i+1)/4+t*.7);
          p.ellipse(x,y+r*.3,rr,rr*.34,color,fade,h*.004);
        }
        for (let i=0;i<2;i++) {
          const a=t*tau*.65+i*Math.PI, fx=x+Math.cos(a)*r*.57,fy=y+Math.sin(a)*r*.24;
          p.path([fx-r*.14,fy,fx,fy-r*.055,fx+r*.085,fy,fx,fy+r*.04],0xffdf83,fade);
          p.path([fx-r*.10,fy,fx-r*.19,fy-r*.065,fx-r*.18,fy+r*.05],0xffdf83,fade);
        }
      }
      if (e.ultimate) {
        const groundY=(target.y+target.dy)*h;
        const ringR=r*(.18+1.04*Math.sqrt(t));
        p.ellipse(x,groundY,ringR,ringR*.26,color,fade*.83,h*.005);
        p.ellipse(x,groundY,ringR*.90,ringR*.234,0xffedc8,fade*.68,h*.002);
        for(let i=0;i<8;i++) {
          const a=i*tau/8+.18;
          const sx=x+Math.cos(a)*ringR*.94,sy=groundY+Math.sin(a)*ringR*.245;
          const size=r*(i%2 ? .035 : .055)*fade;
          p.path([sx,sy-size,sx+size*.48,sy,sx,sy+size,sx-size*.48,sy],i%2?color:0xffe5af,fade*.86);
        }
        const flash=Math.max(0,1-t/.43);
        if(flash>0){
          const core=r*(.10+.18*flash);
          p.ellipse(x,y,core,core*.65,color,flash*.21);
          p.path([x-core*1.6,y,x-core*.11,y-core*.16,x,y-core*1.33,x+core*.12,y-core*.16,
            x+core*1.6,y,x+core*.12,y+core*.13,x,y+core,x-core*.11,y+core*.14],0xfffbeb,flash*.94);
        }
      }
      const count=this.powerSave ? 4 : e.ultimate ? 46 : 9;
      const spray=e.ultimate?r*Math.pow(t,.68):k;
      for(let i=0;i<count;i++) {
        const a=i*2.39996 + target.slot*.69, speed=.46+(i%7)*.18;
        const xx=x+Math.cos(a)*spray*speed, yy=y+Math.sin(a)*spray*speed+t*t*r*.24;
        const l=h*(i%5===0 ? .021 : .009)*fade;
        const dx=Math.cos(a)*l,dy=Math.sin(a)*l;
        if(e.ultimate && i%3===0){
          p.path([xx+dx,yy+dy,xx-dy*.26,yy+dx*.26,xx-dx*.6,yy-dy*.6,xx+dy*.26,yy-dx*.26],0xfff8e7,fade);
        }else p.path([xx,yy,xx-dx,yy-dy],color,fade*.95,h*.0034*fade+.25);
      }
      p.ellipse(x,y,Math.max(0.1,k*.58),Math.max(0.1,k*.58),color,fade*.56,h*.0035*fade+.3);
    }
    flagGeometry(ink,n,x,y,alpha) {
      const bw=this.w*48/1280,bh=Math.max(2,this.h*4/720);
      const col=n.side==='ally'?0x71e4b9:0xf490a3;
      const left=x-bw*.5, right=x+bw*.5, top=y-bh*.5, bottom=y+bh*.5, edge=bh*.22;
      ink.path([left-edge,top-edge,right+edge,top-edge,right+edge,bottom+edge,left-edge,bottom+edge],0x162034,alpha);
      if(n.hp){
        const end=left+bw*clamp(n.hp/n.maxHp);
        ink.path([left,top,end,top,end,bottom,left,bottom],col,alpha);
        ink.path([left,top+edge*.56,end,top+edge*.56],0xf4fff9,.72*alpha,edge);
      }
      if(n.shield>0){
        const end=left+bw*clamp((n.hp+n.shield)/n.maxHp);
        const start=end-bw*clamp(n.shield/n.maxHp);
        ink.path([start,top,end,top,end,bottom,start,bottom],0xf5fcff,alpha);
      }
      for(let i=0;i<4;i++){
        const mid=x+(i-1.5)*bh*1.9, cy=bottom+bh*1.04, r=bh*.62;
        const lit=n.rage>=(i+1)*25, gold=n.rage>=100;
        ink.path([mid-r-edge,cy,mid,cy-r-edge,mid+r+edge,cy,mid,cy+r+edge],0x15192a,.94*alpha);
        ink.path([mid-r,cy,mid,cy-r,mid+r,cy,mid,cy+r],lit?(gold?0xffdc87:0x9ee4ef):0x536074,alpha);
      }
    }
    flagPoint(key) {
      const n=this.byKey[key],cam=this.camera;
      if(!n)return null;
      const x=n.pinX ?? n.x*this.w;
      const y=n.pinY ?? (n.y-.22)*this.h;
      return {x:x*cam.zoom+cam.x,y:(y-this.h*2.4/720)*cam.zoom+cam.y};
    }
    drawBursts(ground) {
      const ink=ground?(this.groundInk || this.ink):(this.sparkInk || this.ink),w=this.w,h=this.h;
      if(!ground)for(const ring of this.impactRings){
        const t=clamp((this.feedbackClock-ring.start)/impactRingMs),fade=1-t;
        const expansion=1-fade**2.4;
        const scale=ring.scale ?? 1;
        const radius=h*((ring.heavy?.020:.014)+(ring.heavy?.080:.056)*expansion)*scale;
        const width=h*(ring.heavy?.0066:.0046)*fade*scale;
        const x=ring.x*w,y=(ring.y-ring.chest)*h;
        ink.ellipse(x,y,radius,radius,ring.color,.76*fade,width);
        ink.ellipse(x,y,radius,radius,0xffffff,.94*fade,width*.46);
      }
      for(const b of this.bursts){
        const t=clamp((this.feedbackClock-b.start)/contactMs),fade=1-t;
        const x=b.x*w,y=b.y*h,k=1-Math.exp(-3.5*t);
        if(ground){
          if(b.periodic)continue;
          const r=(b.heavy?.075:.036)*h*(.19+k);
          ink.ellipse(x,y,r,r*.28,b.color,.48*fade,Math.max(.55,h*.0021*fade));
          continue;
        }
        const aim=Math.atan2(b.dir.y,b.dir.x), cy=y-b.chest*h;
        const glint=(1-clamp(t/.48))**1.8;
        if(glint>0 && !b.periodic){
          const dir=b.dir.x<0?-1:1;
          const r=h*(b.heavy?.056:.034)*(.73+.34*k);
          const cut=[x-dir*r*.9,cy+r*.39,x-dir*r*.22,cy+r*.11,x+dir*r*.86,cy-r*.44];
          ink.path(cut,b.color,.70*glint,Math.max(1.1,h*.008*glint));
          ink.path(cut,0xfffcf7,.98*glint,Math.max(.8,h*.0030*glint));
          ink.ellipse(x,cy,r*.20,r*.17,0xfffcf7,.94*glint);
        }
        for(let i=0;i<b.count;i++){
          const a=aim+Math.sin(i*2.4+1.12)*1.20;
          const vx=Math.cos(a),vy=Math.sin(a);
          const length=h*(.025+(i%5)*.010)*(b.heavy?1.40:1);
          const d=length*(.12+.88*k);
          const xx=x+vx*d, yy=cy+vy*d+.029*h*t*t;
          const tail=h*(.004+(i%3)*.0026)*fade;
          ink.path([xx,yy,xx-vx*tail,yy-vy*tail],i%3===0?0xfff0d2:b.color,fade*.90,Math.max(.5,h*.0021*fade));
        }
      }
    }
    drawLandings() {
      const time=this.feedbackClock,h=this.h,w=this.w;
      this.landings=this.landings.filter(landing=>time-landing.start<landingMs);
      for(const landing of this.landings){
        const t=clamp((time-landing.start)/landingMs),fade=(1-t)**2;
        const x=landing.x*w,y=landing.y*h;
        const r=h*(.026+.043*(1-(1-t)**2))*landing.scale;
        this.groundInk.ellipse(x,y,r,r*.24,this.lighting.dust,.35*fade,Math.max(.6,h*.0016));
        for(let i=0;i<7;i++){
          const a=i*2.4+.64,reach=r*(.70+i%3*.17);
          this.groundInk.ellipse(x+Math.cos(a)*reach,y+Math.sin(a)*reach*.24-h*.018*t,
            h*.0024,h*.0016,this.lighting.dust,.42*fade);
        }
      }
    }
    actorModel(n,clock,hurtAge) {
      const action=this.action?.actor===n.key ? this.action : null;
      const anim=activeAnimation(n);
      if(anim){
        const {idle,atk}=anim;
        if(action?.kind==='basic' && atk){
          const progress=n.basicPose?.progress ?? clamp((clock-this.actionStart)/atk.durationMs);
          return atk.frames[Math.min(atk.frames.length-1,Math.floor(progress*atk.frames.length))];
        }
        const index=this.powerSave ? 0 : Math.floor(clock*idle.fps/1000);
        const last=idle.frames.length-1;
        const frame=idle.loop==='pingpong' && last>0 ? last-Math.abs(index%(2*last)-last) : index%idle.frames.length;
        return idle.frames[frame];
      }
      if(n.rigBody)return n.rigBody;
      const state=hurtAge<hurtPoseMs ? 'hurt' : action?.kind==='basic' ?
        (clock-this.actionStart<poseWindupMs ? 'windup' : 'atk') : action?.kind==='ultimate' ? 'atk' : 'idle';
      const model=n.poses[state];
      // A missing or damaged pose must never hide its standing sprite.
      return model && (!n.sprite || model.texture) ? model : n.poses.idle;
    }
    shadowPose(n,ground,lift,clock) {
      const h=this.h,time=this.feedbackClock;
      const height=clamp(lift/(h*.12));
      if(!this.lighting)return {x:ground.x,y:ground.y-1,scale:1-.26*height,alpha:1-.46*height};
      const threshold=Math.max(.7,.0015*h);
      if(lift>threshold){
        n.shadowFlight ||= n.lastGround || ground;
        n.shadowReturn=null;
      }else if(n.shadowFlight){
        n.shadowReturn={...n.shadowFlight,start:time};
        n.shadowFlight=null;
        n.landing={x:ground.x/this.w,y:ground.y/h,start:time,motionClock:clock,scale:n.depth*n.magnification};
        this.landings.push(n.landing);
      }
      let x=ground.x,y=ground.y;
      if(n.shadowFlight){
        ({x,y}=n.shadowFlight);
      }else if(n.shadowReturn){
        const p=1-(1-clamp((time-n.shadowReturn.start)/82))**2;
        x=n.shadowReturn.x+(x-n.shadowReturn.x)*p;
        y=n.shadowReturn.y+(y-n.shadowReturn.y)*p;
        if(p===1)n.shadowReturn=null;
      }
      n.lastGround=ground;
      return {x,y:y-1,scale:1-.34*height,alpha:1-.52*height};
    }
    actorPose(n,clock) {
      const age=n.reaction?this.feedbackClock-n.reaction.start:Infinity;
      const poseAge=n.reaction?clock-n.reaction.motionStart:Infinity;
      if(n.hp<=0 && poseAge>=190)return null;
      const model=this.actorModel(n,clock,age);
      const force=n.reaction?.strength ?? 0;
      const white=age<hitFlashMs;
      const flashPeak=n.reaction?.flashPeak ?? .94*(.61+.39*force);
      const flash=white?flashPeak*Math.sqrt(1-age/hitFlashMs)*(.88+.12*Math.cos(age*.34)):0;
      const w=this.w,h=this.h,t=clamp(poseAge/(force<.8 && n.hp>0?112:190));
      const push=(1-t)**2*Math.cos(t*Math.PI*1.55);
      const recoil=push*w*(this.powerSave?.004:.016)*force;
      const rx=n.reaction?.dir.x ?? 0,ry=n.reaction?.dir.y ?? 0;
      const hop=this.lighting ? Math.sin(t*Math.PI)*(1-t)*.025*force : 0;
      const lift=(n.actionLift+hop)*h;
      const ground={x:(n.x+n.dx)*w+rx*recoil,y:(n.y+n.dy+n.actionLift)*h+ry*recoil};
      // Recoil holds its frame while the contact ripples continue on the wall clock.
      const animatedAttack=n.anim && model.state==='atk';
      const response=!this.powerSave && age<145 ? force : 0;
      const spring=response ? response*(-Math.exp(-age/21)+.54*Math.sin(age*.118)*Math.exp(-age/50)) : 0;
      const jitter=response ? response*(1-age/145)*Math.exp(-age/58) : 0;
      const shakeX=jitter ? Math.sin(age*.247+.46)*w*.007*jitter : 0;
      const shakeY=jitter ? Math.cos(age*.29)*h*.0020*jitter : 0;
      const x=ground.x+shakeX,y=ground.y-lift+shakeY;
      const actionPose=n.rigPose || n.basicPose;
      const quiet=!n.anim && !actionPose && model.state==='idle';
      const breath=quiet ? Math.sin(clock/410+n.slot*1.67+(n.side==='enemy'?.85:0)) : 0;
      const landingAge=n.landing ? clock-n.landing.motionClock : Infinity;
      const bounce=landingAge>=0 && landingAge<165 ? Math.exp(-landingAge/47)*Math.cos(landingAge*.062) : 0;
      const tilt=(actionPose?.tilt || 0)+(this.powerSave || animatedAttack?0:rx*.085*push*force);
      const size=h*.204*n.magnification*n.depth*model.heightFactor;
      const drawSize=size*(model.heightScale ?? 1);
      const width=drawSize*model.w/model.h;
      const sign=n.mirror ? -1 : 1;
      const squash=animatedAttack ? 0 : spring, rebound=animatedAttack ? 0 : bounce;
      const sx=sign*(actionPose?.sx ?? 1)*(1+.126*squash-.012*breath+.075*rebound);
      const sy=(actionPose?.sy ?? 1)*(1-.092*squash+.022*breath-.105*rebound);
      const cos=Math.cos(tilt), sin=Math.sin(tilt);
      const horizontal=width*Math.abs(sx)*cos, vertical=drawSize*sy*cos;
      const anchor=sign<0?1-model.footX:model.footX;
      const slant=-sin*drawSize*sy, rise=sin*width*sx;
      const upper=-model.footY*slant,lower=(1-model.footY)*slant;
      const leading=-model.footX*rise,trailing=(1-model.footX)*rise;
      const shadow=this.shadowPose(n,ground,lift,clock);
      const visualHeight=drawSize*(model.footY-model.eye);
      return {x,y,body:{x,y},ground,lift,shadow,model,visualHeight,size,drawSize,width,sx,sy,tilt,
        weapon:this.weaponPose(n,size),white,flash,hue:n.reaction?.hue,shakeX,shakeY,age,
        left:x-horizontal*anchor+Math.min(upper,lower),right:x+horizontal*(1-anchor)+Math.max(upper,lower),
        top:y-vertical*model.footY+Math.min(leading,trailing),bottom:y+vertical*(1-model.footY)+Math.max(leading,trailing)};
    }
    weaponPose(n,size) {
      if(n.anim || !n.grip || !n.rigArt.weapon)return null;
      const pose=n.rigPose, basic=n.basicPose;
      const summon=pose?.weaponAlpha ?? 0;
      if(!n.rigBody && summon<=.005)return null;
      const blend=n.rigBody && pose ? summon : 1;
      const [gx,gy,relative,neutral]=n.grip;
      const factor=1+((pose?.weaponScale ?? 1)-1)*blend;
      const {image,path}=n.rigArt.weapon;
      const pixels=size*relative*factor/Math.max(image.naturalWidth,image.naturalHeight);
      const sweep=(pose?.trail || 0)*blend;
      const direction=this.ultimateMotion?.node===n && this.ultimateMotion.contactIndex%2===1?-1:1;
      const gunClearance=n.heroId==='h05' && pose ? .14 : 0;
      const x=.29+((pose?.weaponX ?? .29)+gunClearance-.29)*blend;
      const y=-.55+((pose?.weaponY ?? -.55)+gunClearance*.3+.55)*blend;
      const rest=basic?.weaponAngle ?? -.20;
      const angle=rest+((pose?.weaponAngle ?? rest)-rest)*blend;
      return {x:size*x,y:size*y,angle:neutral+angle,scale:factor,pixels,
        alpha:n.rigBody?1:summon,trail:sweep,direction,
        step:direction*(.18+sweep*.24),gx,gy,path};
    }
    drawRigWeapon(n,tint) {
      const {weaponPivot,weaponSprite,weaponTrails,weaponArc}=n.rig;
      const p=n.pose.weapon;
      weaponPivot.visible=!!(p && weaponSprite);
      if(!weaponPivot.visible)return;
      weaponPivot.position.set(p.x,p.y);
      weaponPivot.rotation=p.angle;
      weaponPivot.alpha=p.alpha;
      weaponSprite.scale.set(p.pixels);
      weaponSprite.tint=tint;
      for(const [i,trail] of weaponTrails.entries()){
        const lag=i+1;
        trail.visible=p.trail>.04;
        if(!trail.visible)continue;
        trail.rotation=-p.step*lag;
        trail.position.set(-p.direction*lag*n.pose.size*.013,lag*n.pose.size*.007);
        trail.scale.set(p.pixels*(1+lag*.027));
        trail.alpha=p.trail*.21*(1-i/(weaponTrails.length+1));
      }
      if(weaponArc){
        weaponArc.clear();
        if(p.trail>.08){
          const radius=n.pose.size*(.43+.16*p.scale),tip=-Math.PI*.28;
          const end=tip-p.step*3.9;
          weaponArc.lineStyle(Math.max(1,n.pose.size*.014),n.weaponColor,p.trail*.43)
            .arc(0,0,radius,Math.min(tip,end),Math.max(tip,end));
          weaponArc.lineStyle(Math.max(.65,n.pose.size*.006),0xfffbeb,p.trail*.55)
            .arc(0,0,radius*.98,Math.min(tip,tip-p.step*1.6),Math.max(tip,tip-p.step*1.6));
        }
      }
    }
    drawDomWeapon(n,shadeFilter) {
      const img=n.dom.weapon,p=n.pose.weapon;
      if(!img)return;
      img.hidden=!p;
      if(!p)return;
      const {tilt,sx,sy}=n.pose, dx=p.x*sx,dy=p.y*sy,cos=Math.cos(tilt),sin=Math.sin(tilt);
      const width=img.naturalWidth*p.pixels,height=img.naturalHeight*p.pixels;
      img.style.cssText='width:'+width+'px;height:'+height+'px;left:'+(dx*cos-dy*sin-width*p.gx)+'px;top:'+
        (dx*sin+dy*cos-height*p.gy)+'px;transform-origin:'+p.gx*100+'% '+p.gy*100+'%;transform:rotate('+tilt+
        'rad) scale('+sx+','+sy+') rotate('+p.angle+'rad);opacity:'+p.alpha+';filter:'+(shadeFilter || 'none');
    }
    drawCanvasWeapon(n,shadeFilter) {
      const p=n.pose.weapon;
      if(!p)return;
      const {x,y,tilt,sx,sy}=n.pose,c=this.ctx,image=n.rigArt.weapon.image;
      const width=image.naturalWidth*p.pixels,height=image.naturalHeight*p.pixels;
      c.save();
      c.translate(x,y);c.rotate(tilt);c.scale(sx,sy);c.translate(p.x,p.y);
      if(!this.powerSave && p.trail>.08){
        c.globalCompositeOperation='lighter';
        for(let lag=weaponTrailCount;lag>0;lag--){
          c.save();
          c.rotate(p.angle-p.step*lag);
          c.globalAlpha=p.alpha*p.trail*.19*(1-lag/(weaponTrailCount+1));
          c.drawImage(image,-width*p.gx,-height*p.gy,width,height);
          c.restore();
        }
      }
      c.globalCompositeOperation='source-over';
      c.globalAlpha=p.alpha;
      if(shadeFilter)c.filter=shadeFilter;
      c.rotate(p.angle);
      c.drawImage(image,-width*p.gx,-height*p.gy,width,height);
      c.restore();
    }
    drawRigWave() {
      const motion=this.ultimateMotion, node=motion?.node, wave=node?.rigPose?.groundWave;
      if(wave==null)return;
      const x=(node.x+node.dx)*this.w,y=(node.y+node.dy+node.actionLift)*this.h;
      const r=this.h*(.03+.17*Math.sqrt(wave)),fade=(1-wave)**2;
      const ink=this.groundInk || this.ink;
      ink.ellipse(x,y,r,r*.25,0xffc45e,.78*fade,Math.max(1,this.h*.004*fade));
      ink.ellipse(x,y,r*.79,r*.20,0xffefae,.59*fade,Math.max(.8,this.h*.002*fade));
      for(let i=0;i<8;i++){
        const a=i*tau/8, grain=r*(1+.09*(i%3));
        ink.path([x+Math.cos(a)*r*.75,y+Math.sin(a)*r*.18,x+Math.cos(a)*grain,y+Math.sin(a)*grain*.26],
          0xffd882,.65*fade,Math.max(1,this.h*.002));
      }
    }
    drawAwakening(n) {
      const tint=awakenedTint(n);
      if(tint===undefined || !n.pose || n.hp<=0)return;
      const ink=this.groundInk || this.ink, {x,y}=n.pose.shadow;
      const pulse=.5+.5*Math.sin(this.feedbackClock/219+n.slot*1.3);
      const radius=n.pose.size*(.25+.045*pulse);
      ink.ellipse(x,y,radius,radius*.25,tint,.28+.21*pulse,Math.max(1,this.h*.003));
      ink.ellipse(x,y,radius*.80,radius*.20,tint,.18+.17*pulse,Math.max(.65,this.h*.0014));
      const age=clamp((this.feedbackClock-n.awakenedAt)/510);
      if(age<1){
        const spread=radius*(.72+1.78*(1-(1-age)**2.4)), fade=(1-age)**1.55;
        ink.ellipse(x,y,spread,spread*.27,tint,.93*fade,Math.max(1,this.h*.007*fade));
        ink.ellipse(x,y,spread,spread*.27,0xffc4ce,.84*fade,Math.max(.55,this.h*.0026*fade));
      }
    }
    drawCanvasAtlases(support) {
      const c=this.ctx;
      if(!this.vfx?.active.size)return;
      for(const {sprite,support:behind} of this.vfx.active){
        if(behind!==support || !sprite.visible || !sprite.alpha)continue;
        const {frame,orig,trim,baseTexture}=sprite.texture;
        const image=baseTexture.resource.source;
        c.save();
        c.translate(sprite.x,sprite.y); c.rotate(sprite.rotation); c.scale(sprite.scale.x,sprite.scale.y);
        c.globalCompositeOperation='lighter'; c.globalAlpha=sprite.alpha;
        c.drawImage(image,frame.x,frame.y,frame.width,frame.height,
          (trim?.x ?? 0)-orig.width*sprite.anchor.x,(trim?.y ?? 0)-orig.height*sprite.anchor.y,frame.width,frame.height);
        c.restore();
      }
    }
    shakeBackdrop(dx,dy,zoom=1) {
      const backdrop=this.backdrop, active=zoom>1 || !!(dx || dy);
      if(!backdrop || (!active && !this.backdropKick))return;
      const domain=active?backdrop.querySelector('.battle-domain img'):null;
      if(this.shakenDomain && this.shakenDomain!==domain){
        this.shakenDomain.style.translate='';
        this.shakenDomain.style.scale='';
      }
      this.shakenDomain=domain;
      if(!active){
        if(!this.backdropKick.hidden){
          this.backdropKick.hidden=true;
          this.backdropKick.style.translate='';
          this.backdropKick.style.scale='';
        }
        return;
      }
      if(!this.backdropKick){
        const layer=document.createElement('div');
        layer.className='battle-backdrop-kick';
        layer.setAttribute('aria-hidden','true');
        layer.style.cssText='position:absolute;inset:0;z-index:-1;pointer-events:none;background:center/cover no-repeat';
        layer.style.backgroundImage=backdrop.style.backgroundImage;
        backdrop.prepend(layer);
        this.backdropKick=layer;
      }
      // The safe stage gives a conservative cover margin on a wider viewport.
      const overscan=1+2*Math.max(Math.abs(dx)/this.w,Math.abs(dy)/this.h);
      const scale=Math.max(overscan,zoom);
      const translate=dx+'px '+dy+'px';
      this.backdropKick.hidden=false;
      this.backdropKick.style.translate=translate;
      this.backdropKick.style.scale=scale;
      if(domain){
        domain.style.translate=translate;
        domain.style.scale=scale;
      }
    }
    depthTone(n) {
      return n.slot<3 || this.action?.actor===n.key || this.focus?.has(n.key) ? 1 : .85;
    }
    render(time,effectClock=0,speed=1) {
      if (!this.ready || this.disposed || !this.w) return;
      if (window.devicePixelRatio !== this.ratio) this.resize();
      const w=this.w,h=this.h, c=this.ctx;
      if (this.app) {if(this.effects.length || this.drewEffects) this.overlay.clear();}
      else {c.setTransform(this.ratio,0,0,this.ratio,0,0); c.clearRect(0,0,w,h);}
      const cam=this.camera;
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const n of this.nodes){
        n.pose=this.actorPose(n,effectClock);
        if(!n.pose)continue;
        left=Math.min(left,n.pose.left);
        right=Math.max(right,n.pose.right);
        top=Math.min(top,n.pose.top);
        bottom=Math.max(bottom,n.pose.bottom);
      }
      if(!this.powerSave)cam.update(this.feedbackClock,w,h,left,right,top,bottom);
      this.shakeBackdrop(cam.kickX,cam.kickY,cam.backdropZoom);
      if(this.app){
        const cx=w/2, cy=h/2;
        // Compensate for the center pivot so consumers retain cam.zoom * point + cam.x/y.
        const panX=cam.x+(cam.zoom-1)*cx, panY=cam.y+(cam.zoom-1)*cy;
        for(const layer of this.cameraScales){
          layer.parent.position.set(panX,panY);
          layer.position.set(cx,cy);
          layer.pivot.set(cx,cy);
          layer.scale.set(cam.zoom);
        }
      }else{c.translate(cam.x,cam.y);c.scale(cam.zoom,cam.zoom);}
      if(this.domLayer.childElementCount)
        this.domLayer.style.transform='translate('+cam.x+'px,'+cam.y+'px) scale('+cam.zoom+')';
      if(this.rimStart!=null){
        const t=clamp((this.feedbackClock-this.rimStart)/40);
        this.rim.style.opacity=String(.52*(1-t));
        if(t===1)this.rimStart=null;
      }
      if(this.flashStart!==null){
        const t=clamp((this.feedbackClock-this.flashStart)/this.flashDuration);
        this.impactFlash.style.opacity=String(this.flashPeak*(1-t)**1.6);
        if(t===1){this.flashStart=null; this.flashPeak=0; this.flashDuration=impactFlashMs;}
      }
      const rigWave=this.ultimateMotion?.node.rigPose?.groundWave!=null;
      const awakening=!this.powerSave && this.nodes.some(n=>n.form==='awakened' && n.hp>0);
      if(this.bursts.length || this.impactRings.length || this.landings.length || this.drewBursts || rigWave || awakening){
        this.groundRings?.clear();this.sparks?.clear();
      }
      this.bursts=this.bursts.filter(b=>this.feedbackClock-b.start<contactMs);
      if(this.impactRings.length)this.impactRings=this.impactRings.filter(ring=>this.feedbackClock-ring.start<impactRingMs);
      this.drewBursts=this.bursts.length>0 || this.impactRings.length>0 || this.landings.length>0 || rigWave || awakening;
      this.drawBursts(true);
      this.drawRigWave();
      if(awakening)for(const n of this.nodes)this.drawAwakening(n);
      if(this.landings.length)this.drawLandings();
      if(!this.app){
        this.vfx?.draw(effectClock,time,w,h,speed,this.feedbackClock);
        this.drawCanvasAtlases(true);
      }
      for(let i=this.trails.length-1;i>=0;i--){
        const trail=this.trails[i],age=effectClock-trail.start;
        if(age>=bodyTrailMs){trail.sprite.destroy();this.trails.splice(i,1);}
        else trail.sprite.alpha=.38*(1-clamp(age/bodyTrailMs))**1.18;
      }
      for(const n of this.nodes) {
        const visible=!!n.pose;
        if(n.rig)n.rig.root.visible=visible;
        if(n.flag) n.flag.visible=visible;
        if(n.dom) n.dom.body.hidden=!visible;
        if(!visible) continue;
        const {x,y,size,drawSize,width,sx,sy,tilt,white,flash,hue,shakeX,shakeY,shadow:groundShadow,model}=n.pose;
        const {footX,footY,image}=model;
        const lit=this.focus || this.previousFocus;
        const alpha=lit && !lit.has(n.key) ? 1-.65*(this.powerSave?Number(!!this.focus):cam.focus) : 1;
        const shade=alpha*this.depthTone(n);
        const shadowSize=h*.204*n.magnification*n.depth*n.poses.idle.heightFactor;
        const shadowWidth=shadowSize*.30*groundShadow.scale*(this.lighting?1:1-Math.min(.30,Math.abs(n.dx)));
        const shadowHeight=shadowSize*.050*groundShadow.scale;
        const shadowAlpha=(n.side==='enemy' ? Math.max(.68,alpha) : alpha)*groundShadow.alpha;
        if(n.shadow) {
          n.rig.root.position.set(n.pose.ground.x,n.pose.ground.y);
          n.rig.root.zIndex=n.pose.ground.y+(n.anim && model.state==='atk' ? h : 0);
          n.shadow.position.set(groundShadow.x-n.pose.ground.x,groundShadow.y-n.pose.ground.y);
          n.shadow.scale.set(shadowWidth/100,shadowHeight/12);
          n.shadow.alpha=shadowAlpha;
        } else if (!n.dom) {
          c.save();c.translate(groundShadow.x,groundShadow.y);c.scale(shadowWidth/100,shadowHeight/12);
          c.globalAlpha=shadowAlpha;this.footMark(this.shadowInk,n.side==='enemy');c.restore();
        }
        const portraitFilter=white?'brightness('+(1+2.2*flash)+') saturate(.65)':'';
        const shadeFilter=!n.rig && !white && shade<1 ? 'brightness('+shade+')' : '';
        if(n.dom) {
          const {body,shadow,portrait}=n.dom;
          if(n.model!==model)portrait.src=image.src;
          body.style.cssText='left:'+x+'px;top:'+y+'px;z-index:'+Math.round(n.y*100);
          portrait.style.cssText='width:'+width+'px;height:'+size+'px;left:'+(-width*footX)+'px;top:'+(-size*footY)+
            'px;transform-origin:'+footX*100+'% '+footY*100+'%;transform:rotate('+tilt+'rad) scale('+sx+','+sy+
            ');filter:'+(portraitFilter || shadeFilter || 'none');
          shadow.style.cssText='width:'+shadowWidth*2+'px;height:'+shadowHeight*2+'px;opacity:'+shadowAlpha+
            ';left:'+(groundShadow.x-x)+'px;top:'+(groundShadow.y-y)+'px';
          this.drawDomWeapon(n,shadeFilter);
        } else if(n.rig) {
          if(n.model!==model){
            n.sprite.texture=model.texture;
            n.sprite.anchor.set(footX,footY);
          }
          const {bodyPivot,backSprite}=n.rig;
          bodyPivot.position.set(x-n.pose.ground.x,y-n.pose.ground.y);
          bodyPivot.scale.set(sx,sy);
          bodyPivot.rotation=tilt;
          n.sprite.scale.set(drawSize/model.h);
          const tint=white ? 0xffffff : Math.max(8,Math.round(shade*255))*0x010101;
          if(backSprite){
            backSprite.anchor.set(footX,footY);
            backSprite.scale.set(size/model.h);
            backSprite.rotation=Math.sin(effectClock/460+n.slot)*.025;
            backSprite.tint=tint;
            backSprite.alpha=white?alpha:1;
          }
          this.drawRigWeapon(n,tint);
          // Red zero identifies the encoded flash. Green carries strength and
          // blue selects neutral, gold or plum in the existing actor batch.
          n.sprite.tint=white ? (Math.round(flash*255)<<8)|(hue==='gold'?128:hue==='plum'?255:0) : tint;
          // Standing-art optics sample whole-image UVs. Atlas cells use the same
          // tint and hit-flash path without sampling outside their own frame.
          if(this.lighting && !n.anim){
            const [sunX,sunY]=this.lighting.direction;
            const phase=this.feedbackClock/585+n.slot*1.8+n.x*5;
            const wind=model.state==='idle' ? Math.sin(phase)*.004+Math.sin(phase*.43)*.0015 : 0;
            n.sprite.actorOptics[0]=wind;
            n.sprite.actorOptics[1]=footY;
            n.sprite.actorOptics[2]=sunX*sx*.010;
            n.sprite.actorOptics[3]=sunY*.008;
          }
        } else {
          c.save(); c.translate(x,y);c.rotate(tilt); c.scale(sx,sy);
          if(portraitFilter || shadeFilter)c.filter=portraitFilter || shadeFilter;
          const back=n.rigArt.back?.image;
          if(back)c.drawImage(back,-width*footX,-size*footY,back.naturalWidth*size/model.h,back.naturalHeight*size/model.h);
          c.drawImage(image,-width*footX,-size*footY,width,size); c.restore();
          this.drawCanvasWeapon(n,shadeFilter);
        }
        n.model=model;
        // Each flag and gauge is vector geometry at the canvas' actual backing density.
        n.pinX=x-shakeX; n.pinY=y-shakeY-size*sy*(activeAnimation(n)?.idle.footY ?? footY)-h*.010;
        if(n.flag) {
          n.flag.position.set(n.pinX*cam.zoom+cam.x,n.pinY*cam.zoom+cam.y);
          n.flag.scale.set(cam.zoom);
          n.flag.alpha=alpha;
          if(n.flagHP!==n.hp || n.flagShield!==n.shield || n.flagRage!==n.rage || n.flagW!==w || n.flagH!==h) {
            n.flag.clear(); this.flagGeometry(n.flagInk,n,0,0,1);
            n.flagHP=n.hp; n.flagShield=n.shield; n.flagRage=n.rage; n.flagW=w; n.flagH=h;
          }
        } else n.flagAlpha=alpha;
      }
      this.drawBursts(false);
      this.effects=this.effects.filter(e=>time-e.start<e.duration);
      this.drewEffects=this.effects.length>0;
      for(const e of this.effects) this.effect(this.ink,e,time);
      if(this.app){
        this.fitRenderSurface();
        this.vfx?.draw(effectClock,time,w,h,speed,this.feedbackClock);
        this.impulses?.draw(time,w,h,this.ratio,cam,this.app.stage.x);
        this.app.render();
      }else{
        this.drawCanvasAtlases(false);
        for(const n of this.nodes)if(n.pose)this.flagGeometry(this.ink,n,n.pinX,n.pinY,n.flagAlpha);
      }
      this.vfx?.presented(time);
    }
    inspectRig(n) {
      const pose=n.pose, weapon=pose?.weapon, motion=this.ultimateMotion?.node===n?this.ultimateMotion:null;
      const anim=activeAnimation(n);
      return {style:motion?.style ?? null,phase:n.rigPose?.phase ?? n.basicPose?.phase ?? 'idle',
        jumpY:pose?.lift ?? 0,tilt:pose?.tilt ?? 0,scaleX:Math.abs(pose?.sx ?? 1),scaleY:pose?.sy ?? 1,
        elapsed:motion?.elapsed ?? null,bodySource:n.rigBody?n.rigArt.body.path:'classic',
        trails:this.trails.filter(trail=>trail.node===n).length,landingWave:n.rigPose?.groundWave!=null,
        animation:anim ? {state:n.model.state,frame:n.model.frame,hasAttack:!!anim.atk,source:n.model.src} : null,
        weapon:{visible:!!weapon,rotation:weapon?.angle ?? 0,scale:weapon?.scale ?? 1,
          trails:n.rig?.weaponTrails.filter(trail=>weapon && trail.visible).length ?? 0,
          path:n.rigArt?.weapon?.path ?? null}};
    }
    inspect() {
      const vfx=this.vfx?.inspect() || {ready:[],active:[],last:null,artReady:[],projectiles:[],statuses:[],embers:[]};
      vfx.procedural=[...new Set(this.effects.filter(e=>e.ultimate).map(e=>this.byKey[e.actor].heroId))];
      return {renderer:this.app?'pixi-webgl':'canvas2d',resolution:this.ratio, canvas:[this.canvas.width,this.canvas.height],
        lighting:this.lighting || null,
        camera:{zoom:this.camera.zoom,x:this.camera.x,y:this.camera.y,kick:!!this.camera.kick,focus:this.camera.focus,
          backdropZoom:this.camera.backdropZoom,rebound:this.camera.rebound,
          hitstopRemaining:this.hitstopRemaining,filters:this.impulses?.inspect() || {active:[],shockwave:null,chromatic:null,bloom:null},
          flashStart:this.flashStart,flashAlpha:Number(this.impactFlash.style.opacity),flashDuration:impactFlashMs,
          pulseClock:this.impactRings.at(-1)?.start ?? null,ringCount:this.impactRings.length,ringDuration:impactRingMs,
          returnPulse:this.lastReturnPulse},
        impact:this.lastImpact||null,
        cinema:{supported:this.hasCinema,impact:null},
        layers:this.app?['groundFxLayer','unitLayer','overFxLayer']:[],
        stage:[this.w,this.h],positions:this.nodes.map(n=>({key:n.key,heroId:n.heroId,x:n.x,y:n.y,mirror:n.mirror,form:n.form,
          sourceFacing:n.sourceFacing,depth:n.depth,depthTone:this.depthTone(n),boss:n.boss,magnification:n.magnification,
          artwork:'original',source:n.dom?'native-image':this.app?'pixi-texture':'canvas-image',
          rig:this.inspectRig(n),
          pose:n.model?.state,poseTexture:n.model?.key,footAnchor:n.model?[n.model.footX,n.model.footY]:null,
          visualHeight:n.pose?.visualHeight,body:n.pose?.body,ground:n.pose?.ground,lift:n.pose?.lift,
          reaction:n.pose?.age<contactMs ? {age:n.pose.age,flash:n.pose.flash,hue:n.pose.hue,shakeX:n.pose.shakeX,
            shakeY:n.pose.shakeY,scaleX:Math.abs(n.pose.sx),scaleY:n.pose.sy} : null,
          shadow:n.pose?.shadow,landing:!!n.pose && !!n.landing && this.feedbackClock-n.landing.start<landingMs})),
        actionTextures:[...this.actionTextures.keys()],textures:[...this.textures].map(([heroId,t])=>({heroId,
          width:t.baseTexture.realWidth,height:t.baseTexture.realHeight,mipmap:t.baseTexture.mipmap,scaleMode:t.baseTexture.scaleMode})),ready:!!this.ready,
        vfx,ultimateVfx:vfx};
    }
    destroy() {
      this.disposed=true;
      this.landings.length=0;
      this.shakeBackdrop(0,0);
      this.backdropKick?.remove();
      this.rim.remove();
      this.impactFlash.remove();
      this.observer.disconnect();
      this.vfx?.destroy();
      if(this.app) {
        this.impulses?.destroy();
        this.impulses=null;
        this.app.destroy(true,{children:true,texture:false,baseTexture:false});
        for(const shape of Object.values(this.shadowShapes||{}))shape.destroy();
        for(const t of this.textures.values()) t.destroy(true);
        for(const t of this.actionTextures.values()) t.destroy(true);
        for(const t of this.rigTextures)t.destroy(true);
        for(const anim of this.animTextures.values()){
          this.destroyAnimationForm(anim);
          this.destroyAnimationForm(anim.awakened);
        }
        this.animTextures.clear();
        this.actionTextures.clear();
        this.rigTextures.clear();
      }
      this.host.classList.remove('battle-wide-cg');
      this.host.replaceChildren();
    }
  }
  Sky.BattleScene=BattleScene;
})();
