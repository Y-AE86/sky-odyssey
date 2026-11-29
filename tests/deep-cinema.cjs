'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const ctx=vm.createContext({performance});
ctx.window=ctx;
for(const name of ['data','save','battle-engine','assets','battle-vfx']){
  const file=name+'.js';
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js',file),'utf8'),ctx,{filename:file});
}
const {Battle,BattleVfx,Save,art}=ctx.Sky;

function prepare(id,stars,rank=0,formation){
  const save=Save.fresh(0);
  save.owned=['h01','h02','h03','h04','h05','h08','h09','h10','h11'];
  save.formation=formation ?? [id,...save.owned.filter(hero=>hero!==id && hero!=='h05').slice(0,5)];
  save.stars[id]=stars;
  if(id!=='h05' && formation?.includes('h05'))save.stars.h05=3;
  if(rank){
    save.weaponBag.push({uid:'w1',weaponId:id,refine:rank,level:0});
    Save.equipWeapon(save,id,'w1');
  }
  const battle=Battle.create(save,{kind:'campaign',id:1},()=>.05);
  const actor=battle.units[0];
  actor.rage=100;
  for(const unit of battle.units.filter(unit=>unit.side==='enemy'))unit.hp=unit.maxHp=3000;
  return {battle,actor};
}
function cinematic(battle,actor){
  const visual=Object.fromEntries(battle.units.map(unit=>[unit.key,structuredClone(unit)]));
  visual[actor.key].rage=0;
  const action=Battle.cast(battle,actor.slot);
  const vfx=new BattleVfx(null,null,visual);
  for(const id of ['h01','h02','h03','h04','h05','h06'])
    vfx.atlases.set(id,{key:id,layout:art.ultimateVfx(id)});
  vfx.vfxVideos.set(actor.heroId,{video:{readyState:4,seeking:false}});
  vfx.playVideoFx=()=>({completed:new Set()});
  const plan=vfx.plan(action,0);
  assert(plan.presentation);
  return {action,visual,plan};
}

function verifyLedger({visual,action,plan}){
  const values=new Map(), commits=new Map();
  for(const event of plan.presentation.events){
    const {hit,index,commit}=event, node=visual[hit.target];
    const original=action.hits[index];
    if(!event.stateOnly)values.set(index,(values.get(index)||0)+hit.amount);
    const delta=event.stateOnly?0:hit.kind==='damage'?-hit.amount:hit.kind==='heal'?hit.amount:0;
    assert.equal(node.hp+delta,hit.hp,'every raw and split event follows current HP');
    if(commit){
      assert(!commits.has(index),'each raw event commits exactly once');
      assert.equal(hit.hp,original.hp);
      assert.equal(hit.shield,original.shield);
      if(hit.rage!==undefined || !plan.presentation.support)assert.equal(hit.rage,original.rage);
      else assert(plan.presentation.events.some(late=>late.stateOnly && late.hit.target===hit.target));
      commits.set(index,event.due);
    }
    for(const field of ['hp','shield','rage','status'])if(hit[field]!==undefined)node[field]=hit[field];
  }
  assert.equal(commits.size,action.hits.length);
  action.hits.forEach((hit,index)=>assert.equal(values.get(index)||0,hit.amount));
  const final=new Map(action.hits.map(hit=>[hit.target,hit]));
  for(const [key,hit] of final)assert.equal(visual[key].rage,hit.rage);
}

test('觉醒墨姬转火沿用同一套九拍，三次真实命中逐笔落账',()=>{
  const {battle,actor}=prepare('h01',5);
  actor.atk=1500;
  battle.units.find(unit=>unit.key==='e0').hp=35;
  battle.units.find(unit=>unit.key==='e1').hp=600;
  const trace=cinematic(battle,actor);
  const chunks=trace.plan.presentation.events.filter(event=>event.count);
  assert.equal(chunks.length,9);
  assert.deepEqual(Array.from(new Set(chunks.map(event=>event.hit.target))),['e0','e1','e2']);
  assert.equal(chunks.at(-1).due,2060);
  verifyLedger(trace);
});

test('薇尔觉醒五发各拆三段，2150 毫秒仍是终拍',()=>{
  const {battle,actor}=prepare('h05',5);
  const trace=cinematic(battle,actor);
  const chunks=trace.plan.presentation.events.filter(event=>event.count);
  assert.equal(chunks.length,15);
  assert.deepEqual(Array.from(chunks.filter(event=>event.commit),event=>event.due),[350,850,1350,1750,2150]);
  verifyLedger(trace);
});

test('瑶光先治疗净化，再在 2000ms 合并显示真实回怒，含六星自身回怒',()=>{
  const {battle,actor}=prepare('h10',6,5);
  for(const ally of battle.units.filter(unit=>unit.side==='ally')){
    ally.hp=Math.max(1,Math.round(ally.hp*.35));
    ally.rage=30;
    ally.status.curse=2;
  }
  actor.rage=100;
  const trace=cinematic(battle,actor);
  const events=trace.plan.presentation.events;
  const phases=events.filter(event=>event.stateOnly);
  assert.equal(phases.length,6);
  assert(phases.every(event=>event.due===2000 && !event.count));
  assert(events.some(event=>event.hit.kind==='heal' && event.due===1000 && event.hit.status.curse===0 && event.hit.rage===undefined));
  assert.equal(phases.find(event=>event.hit.target===actor.key).hit.rage,82);
  verifyLedger(trace);
});

test('瑶光治疗后的薇尔协战保留敌方伤害，末位友军额外治疗先于回怒',()=>{
  const {battle,actor}=prepare('h10',6,5,['h10','h01','h02','h03','h04','h05']);
  const allies=battle.units.filter(unit=>unit.side==='ally');
  for(const ally of allies){
    ally.hp=Math.round(ally.maxHp*.35);
    ally.status.curse=2;
  }
  const trace=cinematic(battle,actor);
  const events=trace.plan.presentation.events;
  const bonus=events.find(event=>event.hit.target==='a5' && event.hit.effect==='cleanseBonus' && !event.stateOnly);
  assert.equal(bonus.due,1000);
  assert(bonus.hit.amount>0);
  const assist=events.filter(event=>event.hit.effect==='assist');
  assert.equal(assist.length,1);
  assert(assist[0].due>2000 && assist[0].hit.amount>0 && assist[0].commit && !assist[0].stateOnly);
  assert.equal(events.filter(event=>event.stateOnly && event.hit.target.startsWith('e')).length,0);
  verifyLedger(trace);
});

test('冰灵追击保留真伤与结算快照，辅助冰伤不消耗主 CG 拍子',()=>{
  const {battle,actor}=prepare('h02',5,5);
  battle.units.find(unit=>unit.key==='e0').status.freeze=1;
  const trace=cinematic(battle,actor);
  const hits=trace.plan.presentation.events;
  assert.equal(hits.filter(event=>event.count).length,24);
  assert(hits.some(event=>event.hit.effect==='frostShatter' && !event.count));
  assert(hits.some(event=>event.hit.effect==='frostSplash' && !event.count));
  verifyLedger(trace);
});
