'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../js/data.js');
require('../js/save.js');
require('../js/battle-engine.js');
const {D,Save,Battle}=globalThis.Sky;
const mixed=['h01','h02','h04','h05','h06','h07'];
const raw=(action,kind='damage')=>action.hits.filter(hit=>hit.kind===kind && !hit.auxiliary);
const effect=(action,name)=>action.hits.filter(hit=>hit.effect===name);
function fixture(id,{stars=1,refine=0,formation,rng=()=>.5}={}){
  const save=Save.fresh(0);
  save.owned=D.heroes.map(hero=>hero.id);
  save.formation=formation ?? [id,...mixed.filter(hero=>hero!==id)].slice(0,6);
  save.stars[id]=stars;
  if(refine){
    save.weaponBag.push({uid:'w50',weaponId:id,level:0,refine});
    save.equippedWeapon[id]='w50';
  }
  const battle=Battle.create(save,{kind:'boss'},rng);
  const allies=battle.units.filter(unit=>unit.side==='ally'), enemies=battle.units.filter(unit=>unit.side==='enemy');
  return {battle,actor:allies[0],allies,enemies,save};
}
function cast(fx){
  fx.actor.rage=100;
  const action=Battle.cast(fx.battle,fx.actor.slot);
  assert(action?.kind==='ultimate');
  return action;
}
function turn(fx,unit=fx.actor,auto=false){
  fx.battle.order=[unit.key,...fx.battle.order.filter(key=>key!==unit.key)];
  fx.battle.cursor=0;
  return Battle.step(fx.battle,auto);
}

test('墨姬：诅咒普攻暴击、墨印、提前击杀转火、专武引爆及三层暴伤',()=>{
  const normal=fixture('h01',{rng:()=>.65});
  assert.equal(raw(turn(normal))[0].crit,false);
  normal.enemies[0].status.curse=2;
  assert.equal(raw(turn(normal))[0].crit,true);

  const mark=fixture('h01',{stars:3});
  assert.equal(mark.actor.status.inkMark,1);
  mark.actor.atk=normal.actor.atk=220;
  normal.battle.rng=()=>.5;
  for(const fx of [normal,mark])Object.assign(fx.enemies[0].status,{curse:0,wound:2});
  const unmarked=raw(turn(normal))[0].amount;
  assert(Math.abs(raw(turn(mark))[0].amount/unmarked-1.16)<.02);

  const ink=fixture('h01',{stars:6,refine:5});
  [1,5,10].forEach((hp,index)=>ink.enemies[index].hp=hp);
  const retarget=cast(ink);
  assert.deepEqual(raw(retarget).map(hit=>hit.target),['e0','e1','e2']);
  assert(effect(retarget,'curseKillRage').length>0);
  assert.equal(ink.actor.rage,100);
  ink.enemies[3].maxHp=ink.enemies[3].hp=10000;
  ink.enemies[3].status.curse=2;
  const explosion=effect(cast(ink),'curseExplosion');
  assert.equal(explosion.length,3);
  assert(explosion.every(hit=>hit.target==='e3' && hit.amount===1000));
  cast(ink);cast(ink);
  assert.equal(ink.actor.status.critStacks,3);
});

test('霜华：冻目标普攻、冻结回怒、延长与邻接溅射、专武碎裂',()=>{
  const ice=fixture('h02',{rng:()=>.5});
  const ordinary=raw(turn(ice))[0].amount;
  ice.enemies[0].status.freeze=1;
  assert(Math.abs(raw(turn(ice))[0].amount/ordinary-1.40)<.02);

  const frost=fixture('h02',{stars:6,refine:3,rng:()=>.31});
  frost.enemies[0].status.freeze=1;
  const action=cast(frost);
  assert.equal(raw(action).length,6);
  assert.equal(frost.enemies[0].status.freeze,2);
  assert(frost.enemies.slice(1).every(unit=>unit.status.freeze===1));
  assert.deepEqual(effect(action,'frostSplash').map(hit=>hit.target),['e1','e3']);
  assert.equal(effect(action,'frostShatter').length,6);
  assert.equal(frost.actor.rage,72);
  const unchanged=fixture('h02',{stars:3,refine:1,rng:()=>.1});
  unchanged.enemies[0].status.freeze=1;
  assert.equal(effect(cast(unchanged),'frostShatter').length,5);
  assert.equal(unchanged.actor.rage,60);
});

test('玉笛：普攻低血治疗、低血增益、满血溢盾、护幕及甘露行动前回血',()=>{
  const water=fixture('h03',{stars:6,refine:3});
  water.actor.atk=200;
  water.allies[2].hp=100;
  assert(water.allies.every(unit=>unit.status.clarity===1));
  const basic=effect(turn(water),'basicHeal')[0];
  assert.equal(basic.target,'a2');
  assert.equal(basic.amount,Math.round(200*.55*1.08*1.25));

  water.actor.atk=500;
  water.allies.forEach(unit=>{unit.hp=unit.maxHp;});
  const shield=effect(cast(water),'healingOverflow');
  assert.equal(shield.length,6);
  assert(water.allies.every(unit=>unit.shield===Math.floor(unit.maxHp*.35)));
  const recipients=water.allies.filter(unit=>unit.status.dew===2);
  assert.equal(recipients.length,2);
  const unit=recipients[1];
  unit.hp=Math.floor(unit.maxHp*.65);
  const dew=effect(turn(water,unit),'healDew')[0];
  assert.equal(dew.timing,'before');
  assert.equal(dew.amount,Math.round(unit.maxHp*.11*1.08));
  assert.equal(unit.status.dew,1);

  const guard=fixture('h03',{stars:6});
  guard.enemies[0].heroId='h09';
  turn(guard,guard.enemies[0]);
  assert.equal(guard.actor.status.clarity,0);
  assert.equal(guard.actor.status.burn,0);
  turn(guard,guard.enemies[0]);
  assert.equal(guard.actor.status.burn,2);
});

test('艾莉娅：普攻盾、带盾减伤、全队盾与反伤、破盾回血及首次保命',()=>{
  const holy=fixture('h04',{stars:6,refine:5});
  holy.actor.atk=200;
  assert.equal(effect(turn(holy),'basicShield')[0].amount,120);
  const granted=raw(cast(holy),'shield');
  assert.deepEqual(granted.map(hit=>hit.target),['a0','a1','a2','a3','a4','a5']);
  assert.equal(holy.actor.shield,434);
  assert.equal(holy.allies[3].shield,260);
  holy.actor.maxHp=5000;
  holy.actor.hp=3500;
  holy.enemies[0].atk=1500;
  const broken=turn(holy,holy.enemies[0]);
  assert.equal(effect(broken,'reflection')[0].amount,174);
  assert.equal(effect(broken,'shieldBreak')[0].amount,1000);

  holy.actor.hp=70;
  holy.enemies[0].atk=5000;
  const survive=turn(holy,holy.enemies[0]);
  assert.equal(holy.actor.hp,1);
  assert.equal(effect(survive,'lastStandShield')[0].shield,240);
  turn(holy,holy.enemies[0]);
  assert.equal(holy.actor.hp,0);

  const high=fixture('h04',{stars:3}), low=fixture('h04');
  for(const fx of [high,low]){
    Object.assign(fx.actor,{hp:5000,maxHp:5000,def:0,shield:50});
    fx.enemies[0].atk=1000;
  }
  const guarded=raw(turn(high,high.enemies[0]))[0].amount, plain=raw(turn(low,low.enemies[0]))[0].amount;
  assert.equal(guarded+50,Math.round((plain+50)*.82));
});

test('薇尔：独立双普攻、协战概率、觉醒五发、击杀增攻及专武三次上限',()=>{
  const rolls=[.9,.1];
  const gun=fixture('h05',{rng:()=>rolls.shift() ?? .5});
  assert.deepEqual(raw(turn(gun)).map(hit=>hit.crit),[true,false]);
  assert.equal(gun.actor.rage,70);

  const rate=stars=>{
    const fx=fixture('h05',{stars,rng:()=>.45,formation:['h05','h04','h02','h06','h07','h09']});
    fx.allies[1].rage=100;
    return effect(Battle.cast(fx.battle,1),'assist').length;
  };
  assert.equal(rate(3),0);
  assert.equal(rate(6),1);

  const shots=fixture('h05',{stars:6,refine:5,rng:()=>.95});
  shots.enemies[5].hp=shots.enemies[5].maxHp=50000;
  const volley=cast(shots);
  assert.equal(raw(volley).length,5);
  assert.equal(effect(volley,'miniShot').length,3);
  assert.equal(shots.actor.rage,80);
  assert.equal(effect(cast(shots),'miniShot').length,0);
  const killer=fixture('h05',{stars:5,rng:()=>0});
  killer.enemies[0].hp=1;
  assert.equal(effect(cast(killer),'volleyAttack').length,6);
  assert.equal(killer.battle.teams.ally.attackBonus,.08);
  assert.equal(killer.actor.rage,35);
});

test('莉莉丝：同路后排、潜影首暴击、击杀回怒重置、首切破防与吸血',()=>{
  const stealth=fixture('h06',{stars:3,rng:()=>.1});
  assert.equal(stealth.actor.status.stealth,2);
  assert.notEqual(Battle.standardTarget(stealth.enemies[0],stealth.allies).key,'a0');
  const stab=raw(turn(stealth))[0];
  assert.equal(stab.target,'e3');
  assert(stab.crit);
  assert.equal(stealth.actor.status.stealth,1);

  const wound=fixture('h06',{refine:5});
  const first=raw(turn(wound))[0];
  assert.equal(wound.enemies[3].status.wound,2);
  assert(first.amount>raw(turn(wound))[0].amount);
  const blood=fixture('h06',{stars:6,refine:5});
  blood.actor.hp=100;
  const strike=cast(blood);
  assert.equal(effect(strike,'lifesteal')[0].amount,Math.round(raw(strike)[0].amount*.55));
  blood.enemies[3].hp=20;
  const kill=cast(blood);
  assert.equal(raw(kill)[0].hp,0);
  assert.equal(blood.actor.rage,40);
  assert.equal(blood.actor.status.stealth,1);
});

test('望舒：普攻供怒、回合开端抢速、鼓舞觉醒和专武两种联动',()=>{
  const star=fixture('h07',{stars:6,refine:5,formation:['h07','h01','h06','h04','h05','h09']});
  assert.equal(star.allies[2].status.tempo,1);
  assert.equal(star.allies[2].rage,66);
  assert.equal(star.allies[1].rage,90);
  assert(star.allies.every(unit=>unit.status.weaponAttack===18));
  const supply=effect(turn(star),'allyRage')[0];
  assert.equal(supply.target,'a1');
  assert.equal(supply.rage,98);
  const action=cast(star);
  assert.equal(raw(action).length,6);
  assert(star.allies.every(unit=>unit.encourageRate===.22 && unit.status.critBuff===2 && unit.status.weaponSpeed===12));
  star.battle.cursor=star.battle.order.length;
  const next=Battle.step(star.battle);
  assert.equal(next.kind,'passive');
  assert(effect(next,'roundRage').length>0);
});

test('希露：普攻破甲、前排反击、觉醒追加雷伤与专武反击治疗',()=>{
  const thunder=fixture('h08',{stars:6,refine:3,rng:()=>.45});
  assert.equal(thunder.actor.def,Math.round(Save.stats(thunder.save,'h08').def*1.06));
  assert.equal(raw(turn(thunder))[0].status.breakArmor,1);
  thunder.actor.hp=500;
  const riposte=turn(thunder,thunder.enemies[1]);
  assert.equal(raw(riposte)[0].target,'a1');
  assert.equal(effect(riposte,'counter').length,1);
  assert.equal(effect(riposte,'counter')[0].source,'a0');
  assert.equal(effect(riposte,'counterHeal')[0].amount,Math.round(thunder.actor.maxHp*.08));
  assert.equal(thunder.enemies[0].status.breakArmor,1);
  const bolt=cast(thunder);
  assert.equal(effect(bolt,'crackedThunder').length,2);
  assert.equal(thunder.enemies[0].status.freeze,1);
  assert.equal(thunder.enemies[3].status.breakArmor,2);
  const ordinary=fixture('h08',{stars:3,rng:()=>.45});
  assert.equal(effect(turn(ordinary,ordinary.enemies[0]),'counter').length,0);
});

test('凰姬：两回合普攻灼烧、跳伤回怒、觉醒引爆与专武保层',()=>{
  const ash=fixture('h09',{stars:3});
  ash.actor.atk=200;
  turn(ash);
  assert.equal(ash.enemies[0].burnLayers[0].amount,40);
  const tick=effect(turn(ash,ash.enemies[0]),'burnTick')[0];
  assert.equal(tick.amount,40);
  assert.equal(ash.actor.rage,85);
  assert.equal(ash.enemies[0].status.burn,1);
  const blaze=fixture('h09',{stars:6,refine:5});
  blaze.actor.atk=200;
  turn(blaze);turn(blaze);
  const previous=blaze.enemies[0].burnLayers.map(layer=>layer.amount);
  assert.deepEqual(previous,[71,71]);
  const blast=cast(blaze);
  assert.equal(effect(blast,'burnDetonation')[0].amount,142);
  assert.equal(blaze.enemies[0].burnLayers.length,3);
  assert.deepEqual(blaze.enemies[0].burnLayers.map(layer=>layer.amount).slice(0,2),previous);
  turn(blaze);turn(blaze);
  assert.equal(blaze.enemies[0].burnLayers.length,3);
  const consumes=fixture('h09',{stars:6});
  turn(consumes);turn(consumes);
  assert.equal(consumes.enemies[0].burnLayers.length,2);
  assert.equal(effect(cast(consumes),'burnDetonation').length,1);
  assert.equal(consumes.enemies[0].burnLayers.length,1);
});

test('瑶光：普攻净化供怒、净化额外治疗、月华与专武回怒上限',()=>{
  const tide=fixture('h10',{stars:6,refine:5,rng:()=>.1});
  tide.actor.hp=500;
  tide.actor.status.breakArmor=2;
  tide.allies[2].hp=200;
  const slash=turn(tide);
  assert.equal(tide.actor.status.breakArmor,0);
  assert.equal(effect(slash,'cleanseBonus')[0].amount,Math.round(tide.actor.maxHp*.08));
  assert.equal(effect(slash,'allyRage')[0].target,'a2');
  assert.equal(tide.actor.speed,D.hero('h10').speed+12+7);
  tide.allies.forEach(unit=>{unit.rage=0; Object.assign(unit.status,{curse:2,burn:2,wound:2});});
  const moon=cast(tide);
  assert(raw(moon,'heal').every(hit=>hit.rage===25 && hit.status.moonGrace===1));
  assert(effect(moon,'weaponCleanseRage').every(hit=>hit.rage===73));
  assert.equal(tide.actor.rage,98);
  assert(effect(moon,'awakeningRage').length===1);
  tide.enemies[0].heroId='h02';
  tide.enemies[0].rage=100;
  turn(tide,tide.enemies[0],true);
  assert(tide.allies.every(unit=>unit.status.freeze===0));
  assert.equal(effect(cast(tide),'awakeningRage').length,0);
});

test('暗冕：低血比例锁定、低血增伤暴击、破盾斩杀、追击与免死',()=>{
  const ratio=fixture('h11');
  ratio.enemies[1].hp=800;
  ratio.enemies[3].hp=500;
  assert.equal(raw(turn(ratio))[0].target,'e1');

  const affinity=fixture('h11',{stars:3,refine:5,rng:()=>.58});
  affinity.enemies[3].hp=Math.floor(affinity.enemies[3].maxHp*.43);
  assert(raw(turn(affinity))[0].crit);

  const night=fixture('h11',{stars:6,refine:3});
  night.actor.hp=500;
  Object.assign(night.enemies[3],{hp:200,maxHp:500,shield:5000});
  const final=cast(night);
  assert.equal(raw(final)[0].amount,0);
  assert.equal(effect(final,'execute')[0].amount,200);
  assert.equal(effect(final,'execute')[0].shield,raw(final)[0].shield);
  assert(effect(final,'executeHeal')[0].amount>0);
  assert.equal(effect(final,'executeChase').length,1);
  assert.equal(night.actor.status.undying,1);
  night.actor.hp=20;
  night.enemies[0].atk=5000;
  assert.equal(effect(turn(night,night.enemies[0]),'undying').length,1);
  assert.equal(night.actor.hp,1);
  assert.equal(night.actor.status.undying,0);

  const direct=fixture('h11',{stars:6,refine:1});
  direct.enemies[3].hp=10;
  const openingKill=cast(direct);
  assert.equal(raw(openingKill).length,1);
  assert.equal(effect(openingKill,'execute').length,1);
  assert.equal(effect(openingKill,'executeHeal').length,1);
  assert.equal(effect(openingKill,'executeChase').length,1);
});

test('四阵营四人与六人羁绊分别参与战斗，基础数值仍由站位计数',()=>{
  // Future six-person faction rosters use duplicate IDs here to test combat tiers
  // independently of the save's unique-hero formation rule.
  const east=fixture('h09',{formation:['h09','h01','h02','h03','h01','h02']});
  const plain=fixture('h09');
  east.actor.atk=plain.actor.atk=200;
  assert(east.enemies.every(unit=>unit.status.factionBreak===2));
  turn(east);turn(plain);
  assert.equal(east.enemies[0].burnLayers[0].amount,50);
  assert.equal(plain.enemies[0].burnLayers[0].amount,40);
  for(let i=0;i<2;i++){
    east.battle.cursor=east.battle.order.length;
    Battle.step(east.battle);
  }
  assert(east.enemies.every(unit=>unit.status.factionBreak===0));
  const eastIce=fixture('h02',{formation:['h02','h01','h03','h09','h05','h04'],rng:()=>.30});
  const plainIce=fixture('h02',{rng:()=>.30});
  cast(eastIce);cast(plainIce);
  assert(eastIce.enemies.every(unit=>unit.status.freeze===1));
  assert(plainIce.enemies.every(unit=>unit.status.freeze===0));

  const light=fixture('h04',{formation:['h04','h10','h04','h10','h04','h10']});
  light.actor.atk=200;
  assert.equal(raw(cast(light),'shield')[0].amount,372);
  light.actor.hp-=500;
  light.battle.cursor=light.battle.order.length;
  assert.equal(effect(Battle.step(light.battle),'roundHeal')[0].amount,Math.round(light.actor.maxHp*.05));
  const healers=fixture('h10',{formation:['h10','h04','h10','h04','h05','h06']});
  healers.actor.atk=200;
  healers.actor.hp=300;
  assert.equal(raw(cast(healers),'heal')[0].amount,252);

  const machine=fixture('h08',{formation:['h08','h05','h08','h05','h08','h05']});
  assert(machine.allies.every(unit=>unit.rage===54));
  const command=cast(machine);
  assert.equal(effect(command,'machineUltimateRage').length,6);
  assert.equal(machine.actor.rage,10);
  const metal=fixture('h08',{stars:3,formation:['h08','h05','h08','h05','h07','h10'],rng:()=>.10});
  const lone=fixture('h08',{stars:3,rng:()=>.10});
  metal.actor.atk=lone.actor.atk=200;
  const boost=effect(turn(metal,metal.enemies[1]),'counter')[0].amount;
  const baseline=effect(turn(lone,lone.enemies[1]),'counter')[0].amount;
  assert(Math.abs(boost/baseline-1.25)<.02);

  const shadow=fixture('h06',{formation:['h06','h07','h11','h06','h07','h11'],rng:()=>.65});
  const base=fixture('h06',{rng:()=>.65});
  shadow.actor.atk=base.actor.atk=200;
  assert.equal(shadow.battle.order[0],'a0');
  assert(shadow.battle.order.indexOf('a1')<shadow.battle.order.indexOf('e4'));
  assert(base.battle.order.indexOf('a5')>base.battle.order.indexOf('e4'));
  assert(raw(turn(shadow))[0].crit);
  assert(!raw(turn(base))[0].crit);
  assert(Math.abs(raw(turn(shadow))[0].amount/raw(turn(base))[0].amount-1.8)<.03);
});

test('追加机制的命中快照、回合开始和结束钩子可用同种子复跑',()=>{
  const rosters=[
    ['h01','h02','h03','h09','h08','h07'],
    ['h04','h05','h06','h08','h10','h11'],
    ['h06','h07','h11','h06','h07','h11'],
    ['h04','h10','h04','h10','h04','h10']
  ];
  function run(seed,formation,fast=false){
    const save=Save.fresh(0);
    save.owned=D.heroes.map(hero=>hero.id);
    save.formation=formation;
    for(const id of new Set(formation)){
      save.stars[id]=6;
      const uid='w'+id;
      save.weaponBag.push({uid,weaponId:id,level:15,refine:5});
      save.equippedWeapon[id]=uid;
    }
    let state=seed, draws=0;
    const battle=Battle.create(save,{kind:'boss'},()=>{
      draws++;
      return (state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
    });
    const actions=[];
    if(fast)Battle.finish(battle);
    else while(!battle.done){
      const action=Battle.step(battle);
      if(action)actions.push(action);
    }
    assert(battle.units.every(unit=>Number.isFinite(unit.hp) && unit.hp>=0 && unit.hp<=unit.maxHp && unit.shield>=0));
    for(const action of actions)for(const hit of action.hits){
      assert(Number.isInteger(hit.amount) && hit.amount>=0);
      if(hit.kind==='state')assert(hit.auxiliary && hit.status && Number.isFinite(hit.rage));
    }
    return {actions,units:battle.units,win:battle.win,round:battle.round,draws};
  }
  for(let seed=1;seed<=12;seed++)for(const formation of rosters){
    const result=run(seed,formation);
    assert.deepEqual(result,run(seed,formation));
    const {actions,...summary}=result;
    assert.deepEqual({...summary,actions:[]},run(seed,formation,true));
  }
});

test('一点击破不虚报反伤，真伤保留带盾减伤、后排增伤及首领伤害上限',()=>{
  function burn(unit,source){
    unit.status.burn=1;
    unit.status.freeze=1;
    unit.burn={source,amount:100};
  }
  const shielded=fixture('h04',{stars:3});
  shielded.actor.shield=1;
  const impact=turn(shielded,shielded.enemies[0]);
  assert.equal(raw(impact)[0].shield,0);
  assert.equal(effect(impact,'reflection').length,0);
  shielded.actor.shield=200;
  burn(shielded.actor,'e0');
  const mitigated=effect(turn(shielded),'burnTick')[0];
  assert.equal(mitigated.amount,82);
  assert.equal(mitigated.shield,200);

  const shadow=fixture('h06',{formation:['h06','h07','h11','h06','h07','h11']});
  shadow.enemies[3].shield=200;
  burn(shadow.enemies[3],'a0');
  const amplified=effect(turn(shadow,shadow.enemies[3]),'burnTick')[0];
  assert.equal(amplified.amount,120);
  assert.equal(amplified.shield,200);

  const ink=fixture('h01',{refine:5});
  ink.actor.atk=101;
  ink.enemies[0].hp=0;
  ink.enemies[1].status.curse=1;
  const capped=effect(cast(ink),'curseExplosion');
  assert.equal(capped.length,3);
  assert(capped.every(hit=>hit.target==='e1' && hit.amount===252));
});

test('自动必杀先耗怒，行动前甘露不会显示未消耗的旧怒气',()=>{
  const before=fixture('h01',{formation:['h01','h03','h02','h04','h05','h06']});
  before.actor.rage=100;
  before.actor.hp-=200;
  before.actor.status.dew=2;
  before.actor.dew={source:'a1',rate:.08};
  const ultimate=turn(before,before.actor,true);
  assert.equal(ultimate.kind,'ultimate');
  assert.equal(ultimate.hits[0].effect,'healDew');
  assert.equal(ultimate.hits[0].timing,'before');
  assert.equal(ultimate.hits[0].rage,0);
  assert.equal(before.actor.rage,0);
});
