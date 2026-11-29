(() => {
  'use strict';
  const {D,Save}=globalThis.Sky;
  const alive=unit=>unit.hp>0;
  const members=(battle,side)=>battle.units.filter(unit=>unit.side===side && alive(unit));
  const opposite=side=>side==='ally'?'enemy':'ally';
  const fraction=unit=>unit.hp/unit.maxHp;
  const frontOnly=units=>units.some(unit=>unit.slot<3)?units.filter(unit=>unit.slot<3):units;
  const rearOnly=units=>units.some(unit=>unit.slot>=3)?units.filter(unit=>unit.slot>=3):units;
  const lowest=(units,score=fraction)=>units.reduce((best,unit)=>!best || score(unit)<score(best)?unit:best,null);
  const highest=(units,score)=>lowest(units,unit=>-score(unit));
  const pick=(list,rng)=>list[Math.floor(rng()*list.length)];
  const counter=(from,to)=>D.advantage[from]===to?1.18:1;
  const starred=(unit,stars)=>unit.stars>=stars;
  const negative=['freeze','curse','breakArmor','wound','burn','factionBreak'];
  const timed=['freeze','curse','breakArmor','wound','encourage','critBuff','moonGrace','stealth','undying','dew'];
  const initialStatus=()=>Object.fromEntries([...new Set([...negative,...timed,'clarity','inkMark','critStacks',
    'weaponAttack','weaponSpeed','tempo','volleyAttack'])].map(key=>[key,0]));
  const targetable=units=>units.some(unit=>!unit.status?.stealth)?units.filter(unit=>!unit.status?.stealth):units;
  const adjacent=(a,b)=>Math.abs(a.slot%3-b.slot%3)+Math.abs(Math.floor(a.slot/3)-Math.floor(b.slot/3))===1;
  function standardTarget(actor,opponents) {
    const front=frontOnly(targetable(opponents));
    return front.find(unit=>unit.slot%3===actor.slot%3) || front[0];
  }
  function scenario(save,input,rng) {
    const {kind}=input;
    const id=input.id??1;
    if (!Number.isInteger(id) || id<=0) throw new Error('无效战场编号');
    if (kind==='campaign') {
      const stage=D.stages[id-1];
      if (!stage || id>save.cleared+1) throw new Error('请先通关上一段航线');
      return {id,kind,title:stage.code+' · '+stage.name,team:stage.enemies,scale:stage.scale};
    }
    if (kind==='tower') {
      if (id>30 || id>save.tower+1) throw new Error('该层星门尚未解锁');
      return {id,kind,title:'星穹高塔 · 第 '+id+' 层',team:D.enemyTeams[(id-1)%5],scale:.75+(id-1)*.09};
    }
    if (kind==='boss') return {id,kind,title:'天城首领 · 浮空机神阿斯特拉',team:D.enemyTeams.at(-1),scale:1.02};
    if (kind==='arena') return {id,kind,title:'星环演武 · 镜像小队',team:pick(D.arenaTeams,rng),scale:.82+Math.floor(save.arenaWins/3)*.09};
    throw new Error('未知战场');
  }
  function teamHas(battle,unit,faction,tier) {
    return battle.teams[unit.side].tiers[faction]>=tier;
  }
  function weapon(unit,proc) {
    if(!unit.weaponRank)return 0;
    return D.weapon(unit.heroId)?.procs[proc]?.[unit.weaponRank>=5?2:unit.weaponRank>=3?1:0] || 0;
  }
  function effectiveAttack(battle,unit) {
    const encourage=unit.status.encourage?unit.encourageRate:0;
    return unit.atk*(unit.status.curse?.80:1)*(1+encourage+unit.status.weaponAttack/100+battle.teams[unit.side].attackBonus);
  }
  function effectiveSpeed(battle,unit) {
    const ambush=battle.round===1 && teamHas(battle,unit,'秘影',4)?15:0;
    return (unit.speed+ambush+unit.status.weaponSpeed)*(unit.status.tempo?1.10:1);
  }
  function create(save,input,rng=Math.random) {
    const spec=scenario(save,input,rng);
    const units=[],teams={};
    for(const side of ['ally','enemy']){
      const allied=side==='ally', formation=allied?save.formation:spec.team;
      const auras=Save.bonds(formation);
      teams[side]={tiers:Object.fromEntries(auras.map(aura=>[aura.faction,aura.tier])),attackBonus:0};
      formation.forEach((heroId,slot)=>{
        const hero=D.hero(heroId), base=allied?Save.stats(save,heroId):hero;
        const growth=(allied?1:spec.scale)*(1+auras.find(aura=>aura.faction===hero.faction).bonus);
        const boss=!!hero.boss, trialBoss=boss && spec.kind==='boss';
        const hp=Math.round(base.hp*growth*(trialBoss?17:boss?1.85:1));
        const stars=allied?save.stars[heroId] || 1:1;
        units.push({key:(allied?'a':'e')+slot,heroId,side,slot,hp,maxHp:hp,
          atk:Math.round(base.atk*growth*(trialBoss?1.6:1)),def:Math.round(base.def*growth),speed:base.speed,
          critRate:base.crit || 0,controlRate:base.control || 0,healingRate:base.healing || 0,
          rage:allied?(heroId==='h01'?75:36):18,shield:0,damage:0,healing:0,boss,stars,
          weaponRank:base.weaponRank || 0,awakened:stars>=5,status:initialStatus(),statusRevision:{},
          encourageRate:.15,shieldLayers:[],burnLayers:[],procs:{}});
      });
    }
    const battle={spec:{kind:spec.kind,id:spec.id},title:spec.title,units,teams,round:1,done:false,win:false,
      settled:false,order:[],cursor:0,rng};
    opening(battle);
    beginRound(battle);
    return battle;
  }
  function addHit(event,target,kind,amount,details={}) {
    const hit={target:target.key,kind,amount,hp:target.hp,shield:target.shield,rage:target.rage,...details};
    if(kind==='state')hit.status={...target.status};
    event?.hits.push(hit);
    return hit;
  }
  function stateHit(event,unit,source,effect) {
    return addHit(event,unit,'state',0,{source:source.key,effect,auxiliary:true});
  }
  function latestStatus(event,unit,source,effect,preferred) {
    if(!event)return;
    const last=event.hits.findLast(hit=>hit.target===unit.key);
    if(preferred && last===preferred){
      last.status={...unit.status};
      if(!last.effect)last.effect=effect;
    }else stateHit(event,unit,source,effect);
  }
  function setStatus(unit,key,value) {
    unit.status[key]=value;
    unit.statusRevision[key]=(unit.statusRevision[key] || 0)+1;
  }
  function rage(event,unit,amount,source,effect) {
    const prior=unit.rage;
    unit.rage=Math.min(100,unit.rage+amount);
    if(unit.rage===prior)return false;
    stateHit(event,unit,source,effect);
    return true;
  }
  function eventFor(battle,actor,kind) {
    return {actor:actor.key,kind,hits:[],round:battle.round};
  }
  function protectedStatus(event,source,target,key,hit) {
    if(key==='freeze' && target.status.moonGrace)return true;
    if(!target.status.clarity)return false;
    setStatus(target,'clarity',0);
    latestStatus(event,target,source,'clarity',hit);
    return true;
  }
  function afflict(battle,event,source,target,key,turns,hit) {
    if(!alive(target) || (key==='freeze' && turns<=target.status.freeze) ||
      protectedStatus(event,source,target,key,hit))return false;
    setStatus(target,key,Math.max(turns,target.status[key]));
    latestStatus(event,target,source,key,hit);
    if(key==='freeze')for(const frost of members(battle,opposite(target.side)).filter(unit=>unit.heroId==='h02')){
      if(starred(frost,3))rage(event,frost,12,frost,'frostRage');
      const power=weapon(frost,'iceBreak');
      if(power && alive(target))damage(battle,event,frost,target,power,
        {ignoreDef:.30,react:false,auxiliary:true,effect:'frostShatter'});
    }
    return true;
  }
  function controlChance(battle,actor,base) {
    return Math.min(1,base+actor.controlRate+(teamHas(battle,actor,'东煌',4)?.10:0));
  }
  function opening(battle) {
    for(const unit of battle.units)if(teamHas(battle,unit,'机巧',4))rage(null,unit,18,unit,'machineRage');
    for(const unit of battle.units){
      const friends=members(battle,unit.side);
      if(unit.heroId==='h01' && starred(unit,3))setStatus(unit,'inkMark',1);
      if(unit.heroId==='h03' && starred(unit,6))friends.forEach(friend=>setStatus(friend,'clarity',1));
      if(unit.heroId==='h06' && starred(unit,3)){
        setStatus(unit,'stealth',2);
        unit.procs.ambush=true;
      }
      if(unit.heroId==='h07'){
        if(starred(unit,6))friends.forEach(friend=>rage(null,friend,15,unit,'initialRage'));
        const bonus=weapon(unit,'openAttack');
        if(bonus)friends.forEach(friend=>setStatus(friend,'weaponAttack',Math.max(friend.status.weaponAttack,Math.round(bonus*100))));
      }
    }
    for(const side of ['ally','enemy']){
      const allies=members(battle,side);
      if(allies.length && teamHas(battle,allies[0],'东煌',6))for(const enemy of members(battle,opposite(side)))
        afflict(battle,null,allies[0],enemy,'factionBreak',2);
    }
  }
  function beginRound(battle,event) {
    for(const unit of battle.units){
      if(unit.status.tempo){
        setStatus(unit,'tempo',0);
        stateHit(event,unit,unit,'tempoEnd');
      }
      if(battle.round===3 && (unit.status.weaponAttack || unit.status.factionBreak)){
        setStatus(unit,'weaponAttack',0);
        setStatus(unit,'factionBreak',0);
        stateHit(event,unit,unit,'openingEnd');
      }
    }
    for(const unit of battle.units.filter(unit=>alive(unit) && unit.heroId==='h07' && starred(unit,3))){
      const fastest=highest(members(battle,unit.side),friend=>effectiveSpeed(battle,friend));
      setStatus(fastest,'tempo',1);
      if(!rage(event,fastest,15,unit,'roundRage'))stateHit(event,fastest,unit,'roundTempo');
    }
    battle.order=[...battle.units].sort((a,b)=>effectiveSpeed(battle,b)-effectiveSpeed(battle,a) || a.slot-b.slot).map(unit=>unit.key);
  }
  function healingMultiplier(battle,actor,target) {
    const faction=teamHas(battle,actor,'圣辉',4)?.20:0;
    const low=actor.heroId==='h03' && starred(actor,3) && fraction(target)<.45?1.25:1;
    return (1+actor.healingRate+faction)*low;
  }
  function heal(battle,event,actor,target,amount,options={}) {
    const adjusted=amount*(options.fixed?1:healingMultiplier(battle,actor,target))*(target.status.wound?.50:1);
    const nominal=Math.max(0,Math.round(adjusted));
    const restore=alive(target)?Math.min(Math.max(0,target.maxHp-target.hp),nominal):0;
    target.hp+=restore;
    actor.healing+=restore;
    const {fixed,snapshot,...effect}=options;
    addHit(event,target,'heal',restore,{source:actor.key,...effect,...(snapshot?{status:{...target.status}}:{})});
    return nominal-restore;
  }
  function shieldLayers(target) {
    // The exposed total remains the authority for fixtures and legacy callers.
    if(target.shieldLayers.reduce((sum,layer)=>sum+layer.amount,0)!==target.shield)
      target.shieldLayers=target.shield>0?[{amount:target.shield,reflect:.30,source:null,breakHeal:0}]:[];
    return target.shieldLayers;
  }
  function shield(battle,event,actor,target,amount,options={}) {
    const {additive=false,cap=Infinity,reflect=.30,breakHeal=0,fixed=false,...visual}=options;
    const adjusted=Math.round(amount*(fixed?1:1+(teamHas(battle,actor,'圣辉',4)?.20:0)));
    const previous=target.shield;
    const next=Math.max(previous,Math.min(cap,additive?previous+adjusted:adjusted));
    if(next>previous){
      const layers=additive?shieldLayers(target):[];
      layers.push({amount:additive?next-previous:next,reflect,source:actor.key,breakHeal});
      target.shieldLayers=layers;
      target.shield=next;
    }
    addHit(event,target,'shield',next-previous,{source:actor.key,...visual});
  }
  function absorb(target,amount) {
    const broken=[];
    let absorbed=0,reflected=0;
    for(const layer of shieldLayers(target)){
      const slice=Math.min(layer.amount,amount-absorbed);
      if(!slice)break;
      layer.amount-=slice;
      absorbed+=slice;
      reflected+=slice*layer.reflect;
      if(!layer.amount && layer.breakHeal)broken.push(layer);
    }
    target.shieldLayers=target.shieldLayers.filter(layer=>layer.amount>0);
    target.shield-=absorbed;
    return {absorbed,reflected:Math.round(reflected),broken};
  }
  function loseLife(source,target,amount) {
    let guard;
    if(amount>=target.hp){
      if(target.status.undying){
        setStatus(target,'undying',0);
        guard='undying';
      }else if(target.heroId==='h04' && starred(target,6) && !target.procs.lastStand){
        target.procs.lastStand=true;
        guard='lastStand';
      }
    }
    const dealt=Math.min(target.hp-(guard?1:0),Math.max(0,amount));
    target.hp-=dealt;
    source.damage+=dealt;
    return {dealt,guard};
  }
  function lifeHit(battle,event,actor,target,amount,options={}) {
    const {dealt,guard}=loseLife(actor,target,amount);
    if(dealt>0 && alive(target) && options.impactRage)target.rage=Math.min(100,target.rage+9);
    const hit=addHit(event,target,'damage',dealt,{source:actor.key,crit:dealt>0 && !!options.crit,
      auxiliary:!!options.auxiliary,periodic:!!options.periodic,effect:guard || options.effect,
      ...(guard?{status:{...target.status}}:{})});
    if(guard==='lastStand')shield(battle,event,target,target,effectiveAttack(battle,target)*1.20,{
      additive:true,breakHeal:weapon(target,'shieldBreak'),auxiliary:true,effect:'lastStandShield'
    });
    return {hit,dealt,killed:!alive(target),crit:hit.crit};
  }
  function rearDamageMultiplier(battle,actor,target) {
    return target.slot>=3 && teamHas(battle,actor,'秘影',6)?1.20:1;
  }
  function shieldedDamageMultiplier(target) {
    return target.heroId==='h04' && starred(target,3) && target.shield>0?.82:1;
  }
  function trueDamage(battle,event,actor,target,amount,effect,{periodic=false,limit=Infinity}={}) {
    // True damage skips armor and shield absorption. The target and formation
    // modifiers still apply, while an explicit ceiling bounds the final amount.
    const adjusted=amount*rearDamageMultiplier(battle,actor,target)*shieldedDamageMultiplier(target);
    return lifeHit(battle,event,actor,target,Math.min(Math.round(adjusted),Math.floor(limit)),
      {auxiliary:true,effect,periodic});
  }
  function critRate(battle,actor,target,bonus) {
    const ambush=battle.round===1 && teamHas(battle,actor,'秘影',4)?.15:0;
    const execution=actor.heroId==='h11' && fraction(target)<.50?weapon(actor,'executeCrit'):0;
    return Math.max(0,Math.min(1,.25+actor.critRate+ambush+execution+(actor.status.critBuff?.12:0)+bonus));
  }
  function damage(battle,event,actor,target,factor,options={}) {
    const {ignoreDef=0,ignoreShield=false,critBonus=0,extraCritDamage=0,react=true}=options;
    const roll=battle.rng();
    const crit=actor.procs.ambush || roll>=1-critRate(battle,actor,target,critBonus);
    if(actor.procs.ambush)actor.procs.ambush=false;
    const faction=counter(D.hero(actor.heroId).faction,D.hero(target.heroId).faction);
    const defense=target.def*(target.status.breakArmor?.80:1)*(target.status.factionBreak?.90:1)*(1-ignoreDef);
    const rear=rearDamageMultiplier(battle,actor,target);
    const fire=actor.heroId==='h09' && starred(actor,6)?1.15:1;
    const execute=actor.heroId==='h11' && starred(actor,3) && fraction(target)<.50?1.22:1;
    const marked=actor.status.inkMark && negative.some(key=>target.status[key])?1.16:1;
    const critical=crit?1.50 + actor.status.critStacks*.15 + extraCritDamage:1;
    const guarded=shieldedDamageMultiplier(target);
    const raw=Math.max(1,Math.round(effectiveAttack(battle,actor)*factor*faction*(.94+roll*.12)*
      (280/(280+defense))*rear*fire*execute*marked*critical*guarded));
    const protection=ignoreShield?{absorbed:0,reflected:0,broken:[]}:absorb(target,raw);
    const result=lifeHit(battle,event,actor,target,raw-protection.absorbed,{...options,crit,impactRage:true});
    if(protection.reflected>0 && alive(actor))
      lifeHit(battle,event,target,actor,protection.reflected,{auxiliary:true,effect:'reflection'});
    if(alive(target))for(const layer of protection.broken){
      const owner=battle.units.find(unit=>unit.key===layer.source);
      if(owner)heal(battle,event,owner,target,target.maxHp*layer.breakHeal,{auxiliary:true,effect:'shieldBreak'});
    }
    if(react && target.slot<3 && alive(actor) && actor.side!==target.side)retaliate(battle,event,target,actor);
    return result;
  }
  function retaliate(battle,event,defender,attacker) {
    for(const guard of members(battle,defender.side)){
      if(!alive(attacker))break;
      if(guard.heroId!=='h08' || !starred(guard,3))continue;
      if(battle.rng()>=(starred(guard,6)?.50:.35))continue;
      const faction=teamHas(battle,guard,'机巧',4)?1.25:1;
      const strike=damage(battle,event,guard,attacker,(weapon(guard,'counter') || .85)*faction,
        {react:false,auxiliary:true,effect:'counter'});
      afflict(battle,event,guard,attacker,'breakArmor',1,strike.hit);
      const recovery=weapon(guard,'counterHeal');
      if(recovery && alive(guard))heal(battle,event,guard,guard,guard.maxHp*recovery,{auxiliary:true,effect:'counterHeal'});
    }
  }
  function cleanse(target,count=Infinity) {
    const removed=negative.filter(key=>target.status[key]>0).slice(0,count);
    for(const key of removed)setStatus(target,key,0);
    if(removed.includes('burn'))target.burnLayers=[];
    return removed.length;
  }
  function cleanseBonus(battle,event,actor,target,count) {
    if(!count || !starred(actor,3))return;
    target.rage=Math.min(100,target.rage+8*count);
    heal(battle,event,actor,target,target.maxHp*.08*count,{auxiliary:true,effect:'cleanseBonus'});
  }
  function currentBurns(target) {
    if(!target.status.burn)return [];
    if(target.burnLayers.length)return target.burnLayers;
    return target.burn?[{...target.burn,turns:target.status.burn}]:[];
  }
  function updateBurn(target,layers) {
    target.burnLayers=layers;
    setStatus(target,'burn',Math.max(0,...layers.map(layer=>layer.turns)));
  }
  function statusDamage(battle,actor) {
    return teamHas(battle,actor,'东煌',4)?1.25:1;
  }
  function applyBurn(battle,event,actor,target,factor,hit,retain=false) {
    if(!alive(target) || protectedStatus(event,actor,target,'burn',hit))return;
    const layers=starred(actor,6) || retain?currentBurns(target):[];
    const max=starred(actor,6)?3:retain?2:1;
    const amount=Math.round(effectiveAttack(battle,actor)*factor*(starred(actor,6)?1.15:1)*
      (1+weapon(actor,'burnAmp'))*statusDamage(battle,actor));
    const layer={source:actor.key,amount,turns:2};
    // Preserve existing doses when the weapon prevents consumption. At the
    // stacking cap the new dose refreshes the oldest layer.
    updateBurn(target,[...layers,layer].slice(-max));
    latestStatus(event,target,actor,'burn',hit);
  }
  function burnDamage(battle,event,actor,target,amount,effect) {
    const hit=trueDamage(battle,event,actor,target,amount,effect,{periodic:true});
    if(hit.dealt)for(const unit of battle.units.filter(unit=>alive(unit) && unit.heroId==='h09' && starred(unit,3)))
      rage(event,unit,6,unit,'burnRage');
    return hit;
  }
  function tickBurn(battle,event,target) {
    const layers=currentBurns(target);
    for(const layer of layers){
      if(!alive(target))break;
      const owner=battle.units.find(unit=>unit.key===layer.source);
      if(owner)burnDamage(battle,event,owner,target,layer.amount,'burnTick');
    }
    if(layers.length){
      updateBurn(target,layers.map(layer=>({...layer,turns:layer.turns-1})).filter(layer=>layer.turns>0));
      const hit=event.hits.findLast(hit=>hit.target===target.key);
      if(hit)hit.status={...target.status};
    }
  }
  function starShot(battle,event,actor,target,factor,options={}) {
    const outcome=damage(battle,event,actor,target,factor,options);
    if(outcome.crit && starred(actor,6) && alive(actor))rage(event,actor,10,actor,'shotRage');
    const micro=weapon(actor,'miniShot');
    if(outcome.crit && micro && alive(actor) && alive(target)){
      const used=actor.procs.miniRound===battle.round?actor.procs.miniCount:0;
      if(used<3){
        actor.procs.miniRound=battle.round;
        actor.procs.miniCount=used+1;
        const sub=damage(battle,event,actor,target,micro,{react:false,auxiliary:true,effect:'miniShot'});
        if(sub.crit && starred(actor,6) && alive(actor))rage(event,actor,10,actor,'shotRage');
      }
    }
  }
  function bloodStrike(battle,event,actor,target,factor,ult=false) {
    const rear=target.slot>=3;
    const pierce=rear && !actor.procs.rearPierce?weapon(actor,'rearPierce'):0;
    if(pierce)actor.procs.rearPierce=true;
    const improved=rear && starred(actor,6);
    const result=damage(battle,event,actor,target,factor,{
      ignoreDef:pierce,extraCritDamage:improved?.20:0
    });
    if(pierce)afflict(battle,event,actor,target,'wound',2,result.hit);
    const drain=(ult?.40:0)+(improved?.15:0);
    if(drain && alive(actor))heal(battle,event,actor,actor,result.dealt*drain,{auxiliary:true,effect:'lifesteal'});
    return result;
  }
  function basic(battle,actor,event,auxiliary=false) {
    const opponents=members(battle,opposite(actor.side)), friends=members(battle,actor.side);
    if(!opponents.length)return;
    const primary=standardTarget(actor,opponents);
    const strike=(factor,target=primary,options={})=>damage(battle,event,actor,target,factor,
      {auxiliary,...(auxiliary?{effect:'executeChase'}:{}),...options});
    switch(actor.heroId){
      case 'h01':
        strike(1,primary,{critBonus:primary.status.curse?.15:0});
        break;
      case 'h02':
        strike(primary.status.freeze?1.40:1);
        break;
      case 'h03':
        strike(.90);
        if(alive(actor)){
          const lowestFriend=lowest(friends.filter(alive));
          heal(battle,event,actor,lowestFriend,effectiveAttack(battle,actor)*.55,{auxiliary:true,effect:'basicHeal'});
        }
        break;
      case 'h04':
        strike(.95);
        if(alive(actor))shield(battle,event,actor,actor,effectiveAttack(battle,actor)*.60,
          {additive:true,breakHeal:weapon(actor,'shieldBreak'),auxiliary:true,effect:'basicShield'});
        break;
      case 'h05':
        for(let shot=0,target=primary;shot<2 && target && alive(actor);shot++){
          starShot(battle,event,actor,target,.55);
          if(!alive(target))target=standardTarget(actor,members(battle,opposite(actor.side)));
        }
        break;
      case 'h06': {
        const rear=rearOnly(targetable(opponents));
        const target=rear.find(unit=>unit.slot%3===actor.slot%3) || rear[0];
        bloodStrike(battle,event,actor,target,1);
        break;
      }
      case 'h07': {
        strike(.95);
        const strongest=highest(friends.filter(friend=>friend!==actor && alive(friend)),friend=>effectiveAttack(battle,friend));
        if(strongest)rage(event,strongest,8,actor,'allyRage');
        break;
      }
      case 'h08': {
        const result=strike(1);
        if(alive(primary) && battle.rng()<.50)afflict(battle,event,actor,primary,'breakArmor',1,result.hit);
        break;
      }
      case 'h09': {
        const result=strike(.95);
        applyBurn(battle,event,actor,primary,.20,result.hit);
        break;
      }
      case 'h10': {
        strike(.95);
        if(alive(actor)){
          const removed=cleanse(actor,1);
          if(removed)stateHit(event,actor,actor,'cleanse');
          cleanseBonus(battle,event,actor,actor,removed);
        }
        const low=lowest(friends.filter(friend=>friend!==actor && alive(friend)));
        if(low)rage(event,low,8,actor,'allyRage');
        break;
      }
      case 'h11':
        strike(1,lowest(targetable(opponents)));
        break;
      default:
        strike(1);
    }
    if(alive(actor))actor.rage=Math.min(100,actor.rage+34);
    if(auxiliary && alive(actor))stateHit(event,actor,actor,'chaseRage');
  }
  function ultimate(battle,actor,event) {
    const friends=members(battle,actor.side), opponents=members(battle,opposite(actor.side));
    const primary=standardTarget(actor,opponents);
    const strike=(target,factor,options)=>damage(battle,event,actor,target,factor,options);
    const magic=effectiveAttack(battle,actor);
    switch(actor.heroId){
      case 'h01': {
        let target=primary;
        const touched=new Map(), curseBlast=weapon(actor,'curseBlast');
        for(let part=0;part<3 && alive(actor) && target;part++){
          const cursed=target.status.curse>0;
          const result=strike(target,1.05);
          touched.set(target,result.hit);
          if(curseBlast && cursed && alive(target)){
            const bonus=target.maxHp*curseBlast*statusDamage(battle,actor);
            const limit=target.boss?effectiveAttack(battle,actor)*2.50:Infinity;
            trueDamage(battle,event,actor,target,bonus,'curseExplosion',{limit});
          }
          if(!alive(target)){
            if(curseBlast && alive(actor))rage(event,actor,40,actor,'curseKillRage');
            target=starred(actor,5)?lowest(targetable(members(battle,opposite(actor.side))),unit=>unit.hp):null;
          }
        }
        for(const [unit,hit] of touched)afflict(battle,event,actor,unit,'curse',2,hit);
        if(starred(actor,6) && alive(actor) && actor.status.critStacks<3){
          setStatus(actor,'critStacks',actor.status.critStacks+1);
          stateHit(event,actor,actor,'critStack');
        }
        break;
      }
      case 'h02': {
        const awakened=starred(actor,5), ignoreDef=starred(actor,6)?.15:0;
        const frozen=opponents.filter(unit=>unit.status.freeze>0);
        for(const unit of opponents){
          if(!alive(actor))break;
          if(!alive(unit))continue;
          const {hit}=strike(unit,1.18,{ignoreDef});
          if(awakened && frozen.includes(unit))
            afflict(battle,event,actor,unit,'freeze',unit.status.freeze+1,hit);
          else if(alive(unit) && battle.rng()<controlChance(battle,actor,starred(actor,6)?.35:.25))
            afflict(battle,event,actor,unit,'freeze',1,hit);
        }
        if(awakened && alive(actor))for(const frost of frozen){
          for(const unit of members(battle,opposite(actor.side)).filter(unit=>adjacent(frost,unit))){
            if(!alive(actor))break;
            strike(unit,.55,{ignoreDef,react:false,auxiliary:true,effect:'frostSplash'});
          }
        }
        break;
      }
      case 'h03': {
        for(const unit of friends){
          cleanse(unit);
          const overflow=heal(battle,event,actor,unit,magic*1.45,{snapshot:true});
          if(starred(actor,5) && overflow>0)
            shield(battle,event,actor,unit,overflow,{
              additive:true,cap:Math.floor(unit.maxHp*.35),fixed:true,auxiliary:true,effect:'healingOverflow'
            });
        }
        const dew=weapon(actor,'dew');
        if(dew)for(const unit of [...friends].sort((a,b)=>fraction(a)-fraction(b)).slice(0,2)){
          unit.dew={source:actor.key,rate:dew};
          setStatus(unit,'dew',2);
          stateHit(event,unit,actor,'dew');
        }
        break;
      }
      case 'h04': {
        const awakened=starred(actor,5), amp=1+weapon(actor,'shieldAmp'), broken=weapon(actor,'shieldBreak');
        const targets=awakened?friends:frontOnly(friends);
        for(const unit of targets)shield(battle,event,actor,unit,magic*1.55*amp*(awakened && unit.slot>=3?.60:1),
          {reflect:awakened?.40:.30,breakHeal:broken});
        break;
      }
      case 'h05':
        for(let shot=0;shot<(starred(actor,5)?5:4) && alive(actor);shot++){
          const targets=targetable(members(battle,opposite(actor.side)));
          if(!targets.length)break;
          const target=pick(targets,battle.rng);
          starShot(battle,event,actor,target,.85);
          if(!alive(target)){
            if(alive(actor))rage(event,actor,35,actor,'shotKillRage');
            if(starred(actor,5)){
              battle.teams[actor.side].attackBonus+=.08;
              for(const unit of members(battle,actor.side)){
                setStatus(unit,'volleyAttack',Math.round(battle.teams[actor.side].attackBonus*100));
                stateHit(event,unit,actor,'volleyAttack');
              }
            }
          }
        }
        break;
      case 'h06': {
        const target=lowest(rearOnly(targetable(opponents)),unit=>unit.hp);
        const result=bloodStrike(battle,event,actor,target,2.65,true);
        if(result.killed && alive(actor) && starred(actor,5)){
          setStatus(actor,'stealth',1);
          const before=actor.rage;
          rage(event,actor,40,actor,'stealthReset');
          if(before===actor.rage)stateHit(event,actor,actor,'stealthReset');
        }
        break;
      }
      case 'h07': {
        for(const unit of opponents){
          if(!alive(actor))break;
          const {hit}=strike(unit,.82);
          if(unit.slot%3===primary.slot%3)afflict(battle,event,actor,unit,'freeze',1,hit);
        }
        const awakened=starred(actor,5), awakenSpeed=weapon(actor,'openAttack')>0;
        for(const unit of friends.filter(alive)){
          unit.encourageRate=awakened?.22:.15;
          setStatus(unit,'encourage',2);
          if(awakened)setStatus(unit,'critBuff',2);
          if(awakenSpeed)setStatus(unit,'weaponSpeed',12);
          stateHit(event,unit,actor,'encourage');
        }
        break;
      }
      case 'h08':
      case 'enemy_boss_mech': {
        const awakened=starred(actor,5), targets=frontOnly(opponents);
        const center=targets.find(unit=>unit.slot%3===actor.slot%3) || targets[0];
        for(const unit of targets){
          if(!alive(actor))break;
          const cracked=unit.status.breakArmor>0;
          const {hit}=strike(unit,1.38);
          afflict(battle,event,actor,unit,'breakArmor',2,hit);
          if(unit===center)afflict(battle,event,actor,unit,'freeze',1,hit);
          if(awakened && cracked && alive(actor) && alive(unit))
            strike(unit,.35,{react:false,auxiliary:true,effect:'crackedThunder'});
        }
        if(awakened && alive(actor))for(const unit of opponents.filter(unit=>!targets.includes(unit) && adjacent(center,unit)))
          afflict(battle,event,actor,unit,'breakArmor',2);
        break;
      }
      case 'h09': {
        const retain=weapon(actor,'burnAmp')>0;
        for(const unit of opponents){
          if(!alive(actor))break;
          const prior=currentBurns(unit);
          const {hit}=strike(unit,1.12);
          const detonate=starred(actor,5) && prior.length>0 && alive(unit);
          if(detonate){
            if(!retain)updateBurn(unit,[]);
            burnDamage(battle,event,actor,unit,prior.reduce((sum,layer)=>sum+layer.amount,0),'burnDetonation');
          }
          applyBurn(battle,event,actor,unit,.32,hit,retain && detonate);
        }
        break;
      }
      case 'h10': {
        const awakened=starred(actor,5);
        let purified=0;
        for(const unit of friends){
          const removed=cleanse(unit);
          purified+=removed;
          if(awakened){
            unit.rage=Math.min(100,unit.rage+25);
            setStatus(unit,'moonGrace',1);
          }else if(unit!==actor)unit.rage=Math.min(100,unit.rage+18);
          heal(battle,event,actor,unit,magic*1.05,{snapshot:true,effect:awakened?'moonGrace':'cleanse'});
          cleanseBonus(battle,event,actor,unit,removed);
        }
        const recovery=Math.min(24,weapon(actor,'cleanseRage')*purified);
        if(recovery)for(const unit of friends)rage(event,unit,recovery,actor,'weaponCleanseRage');
        if(starred(actor,6) && !actor.procs.firstMoon){
          actor.procs.firstMoon=true;
          rage(event,actor,25,actor,'awakeningRage');
        }
        break;
      }
      case 'h11': {
        const target=lowest(rearOnly(targetable(opponents)));
        const awakened=starred(actor,5), executeLine=awakened?.45:.35;
        const eligible=fraction(target)<executeLine;
        const initial=strike(target,2.05);
        let hit=initial.hit, executed=initial.killed && eligible;
        if(executed)hit.effect='execute';
        if(alive(actor) && alive(target) && fraction(target)<executeLine){
          hit=strike(target,1.45,{ignoreShield:awakened,effect:'execute'}).hit;
          executed=true;
        }
        if(executed && alive(actor)){
          if(actor.weaponRank)heal(battle,event,actor,actor,actor.maxHp*.25,{auxiliary:true,effect:'executeHeal'});
          if(!alive(target) && starred(actor,6)){
            setStatus(actor,'undying',1);
            stateHit(event,actor,actor,'undying');
            basic(battle,actor,event,true);
          }
        }
        afflict(battle,event,actor,target,'curse',2,hit);
        break;
      }
      case 'enemy_vanguard':
        shield(battle,event,actor,actor,magic*1.35);
        break;
      case 'enemy_caster':
        for(const unit of opponents.filter(target=>target.slot%3===primary.slot%3)){
          if(!alive(actor))break;
          const {hit}=strike(unit,1.20);
          afflict(battle,event,actor,unit,'curse',2,hit);
        }
        break;
      case 'enemy_striker':
        strike(lowest(rearOnly(targetable(opponents)),unit=>unit.hp),1.85);
        break;
    }
    if(teamHas(battle,actor,'机巧',6))
      for(const unit of members(battle,actor.side))rage(event,unit,10,actor,'machineUltimateRage');
    for(const unit of members(battle,actor.side)){
      if(unit===actor || unit.heroId!=='h05' || !starred(unit,3))continue;
      const targets=targetable(members(battle,opposite(actor.side)));
      if(!targets.length)break;
      if(battle.rng()>=(starred(unit,6)?.55:.35))continue;
      const faction=teamHas(battle,unit,'机巧',4)?1.25:1;
      starShot(battle,event,unit,pick(targets,battle.rng),.65*faction,{auxiliary:true,effect:'assist'});
    }
  }
  function endIfNeeded(battle,limit=false) {
    const allies=members(battle,'ally'), enemies=members(battle,'enemy');
    if(!allies.length || !enemies.length || limit){
      battle.done=true;
      battle.win=!!allies.length && !enemies.length;
    }
  }
  function act(battle,actor,kind,natural=false) {
    const event=eventFor(battle,actor,kind);
    const revisions={...actor.statusRevision};
    if(kind==='ultimate')actor.rage=0;
    if(natural && actor.status.dew){
      const owner=battle.units.find(unit=>unit.key===actor.dew?.source);
      if(owner)heal(battle,event,owner,actor,actor.maxHp*actor.dew.rate,
        {auxiliary:true,effect:'healDew',timing:'before'});
    }
    if(kind==='ultimate')ultimate(battle,actor,event);
    else if(kind==='basic')basic(battle,actor,event);
    if(natural){
      tickBurn(battle,event,actor);
      let aged=false;
      for(const key of timed)if(actor.status[key]>0 && actor.statusRevision[key]===revisions[key]){
        actor.status[key]--;
        aged=true;
      }
      if(aged && alive(actor)){
        const hit=event.hits.findLast(hit=>hit.target===actor.key);
        if(hit && hit.timing!=='before')hit.status={...actor.status};
        else stateHit(event,actor,actor,'statusElapsed');
      }
    }
    endIfNeeded(battle);
    return event;
  }
  function advanceRound(battle) {
    const actor=battle.units.find(alive), event=eventFor(battle,actor,'passive');
    for(const unit of battle.units)if(alive(unit) && unit.hp<unit.maxHp && teamHas(battle,unit,'圣辉',6))
      heal(battle,event,unit,unit,unit.maxHp*.05,{fixed:true,auxiliary:true,effect:'roundHeal'});
    if(battle.round===20)endIfNeeded(battle,true);
    else{
      battle.round++;
      battle.cursor=0;
      beginRound(battle,event);
    }
    return event.hits.length?event:null;
  }
  function step(battle,auto=true) {
    if(battle.done)return null;
    for(;;){
      if(battle.cursor===battle.order.length){
        const transition=advanceRound(battle);
        if(battle.done || transition)return transition;
      }
      const key=battle.order[battle.cursor++];
      const actor=battle.units.find(unit=>unit.key===key);
      if(!alive(actor))continue;
      const kind=actor.status.freeze?'stun':actor.rage>=100 && (auto || actor.side==='enemy')?'ultimate':'basic';
      return act(battle,actor,kind,true);
    }
  }
  function cast(battle,slot) {
    if(battle.done)return null;
    const actor=battle.units.find(unit=>unit.side==='ally' && unit.slot===slot);
    if(!actor || !alive(actor) || actor.rage<100 || actor.status.freeze)return null;
    return act(battle,actor,'ultimate');
  }
  function finish(battle) {
    while(!battle.done)step(battle,true);
    return battle;
  }
  globalThis.Sky.Battle={create,step,cast,finish,counter,standardTarget};
})();
