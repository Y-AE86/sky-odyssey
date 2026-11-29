'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../js/data.js');
require('../js/save.js');
const {D,Save:S}=globalThis.Sky;

const weaponFields=['weaponBag','equippedWeapon','weaponTickets','weaponEmbers','weaponWish'];
const now=new Date(2026,10,29,12).getTime();
const pulls=(...rolls)=>{
  let at=0;
  return ()=>rolls[at++];
};
const omitWeapons=s=>{
  const save=structuredClone(s);
  for(const key of weaponFields)delete save[key];
  delete save.pity.weapon;
  delete save.pity.faction;
  return save;
};

test('version 1 migration keeps old progress and grants the native h01 weapon once',()=>{
  const s=S.fresh();
  assert.deepEqual(s.weaponBag,[]);
  const old=omitWeapons(s);
  Object.assign(old,{cleared:4,tower:5,arenaWins:3,diamonds:254,cores:231,level:12});
  old.stars.h01=4;
  old.shards.h01=17;
  old.pity.up.ur=31;
  old.pity.standard.ur=52;
  old.formation.reverse();
  const migrated=S.importJSON(JSON.stringify(old));
  assert.deepEqual(omitWeapons(migrated),old);

  const [item]=migrated.weaponBag;
  assert.deepEqual(item,{uid:'w_h01',weaponId:'h01',level:0,refine:1});
  assert.equal(migrated.equippedWeapon.h01,item.uid);
  assert.equal(S.stats(migrated,'h01').weaponRank,1);
  assert.deepEqual(S.poolPity(migrated,'weapon'),{count:0,limit:40,key:'weapon'});
  assert.deepEqual(S.importJSON(S.exportJSON(migrated)),migrated);

  const unowned=omitWeapons(s);
  unowned.owned=unowned.owned.filter(id=>id!=='h01').concat('h06');
  unowned.formation=unowned.formation.map(id=>id==='h01'?'h06':id);
  unowned.equipment.h01=Array(4).fill(null);
  const waiting=S.importJSON(JSON.stringify(unowned));
  assert.equal(waiting.weaponBag[0].weaponId,'h01');
  assert.equal(waiting.equippedWeapon.h01,null);
});

test('invalid or duplicate imported weapon records fail without accepting forged progress',()=>{
  const s=S.fresh();
  s.weaponEmbers=50;
  const item=S.redeemWeapon(s,'h01');
  S.equipWeapon(s,'h01',item.uid);
  for(const mutate of [
    v=>v.weaponBag.push({...v.weaponBag[0]}),
    v=>{v.weaponBag[0].refine=6;},
    v=>{v.weaponBag[0].level=51;},
    v=>{v.weaponBag[0].weaponId='h99';},
    v=>{v.equippedWeapon.h02=item.uid;},
    v=>{v.equippedWeapon.h11=item.uid;},
    v=>{v.equippedWeapon.h02='w_h11';},
    v=>{v.weaponEmbers=-1;},
    v=>{v.weaponWish={id:null,misses:1};},
    v=>{v.pity.weapon.draws=40;},
    v=>{delete v.weaponBag;}
  ]){
    const bad=structuredClone(s);
    mutate(bad);
    assert.throws(()=>S.importJSON(JSON.stringify(bad)),/存档/);
  }
});

test('seven pools expose distinct hard pity with shared counters for four faction pools',()=>{
  assert.deepEqual(S.pools.map(pool=>pool.id),
    ['up','standard','faction_donghuang','faction_shenghui','faction_jiqiao','faction_miying','weapon']);
  const s=S.fresh();
  s.tickets=90;
  for(let index=0;index<59;index++){
    const pool=S.pools[2+index%4];
    assert.equal(S.draw(s,pool.id,1,pulls(.8,.2))[0].rarity,'SSR');
    assert.equal(S.poolPity(s,'faction_donghuang').count,index+1);
  }
  const previous=s.shards.h10;
  const clear=S.draw(s,'faction_shenghui',1,pulls(.8,.99,.99))[0];
  assert.equal(clear.id,'h11');
  assert.deepEqual(clear.bonusShards,{id:'h10',amount:15});
  assert.equal(s.shards.h10,previous+15);
  assert.equal(S.poolPity(s,'faction_miying').count,0);
  assert.equal(S.poolPity(s,'standard').count,0);
  assert.equal(S.poolPity(s,'up').count,0);

  for(const id of ['up','standard']){
    s.pity[id].ur=59;
    assert.equal(S.draw(s,id,1,pulls(.8,.2))[0].rarity,'UR');
    assert.equal(S.poolPity(s,id).count,0);
  }
});

test('faction rate applies by rarity and no-UR pools grant shards only at hard pity',()=>{
  const s=S.fresh();
  s.tickets=10000;
  for (const pool of S.pools.filter(pool=>pool.faction)) {
    const heroes=D.heroes.filter(hero=>hero.faction===pool.faction);
    for (const [rarity,roll] of [['UR',.01],['SSR',.5]]) {
      const available=heroes.some(hero=>hero.rarity===rarity);
      let matches=0;
      for (let i=0;i<100;i++) {
        s.pity.faction.ur=0;
        const [result]=S.draw(s,pool.id,1,pulls(roll,(i+.5)/100));
        assert.equal(result.rarity,rarity);
        assert.equal(result.bonusShards,undefined);
        if (D.hero(result.id).faction===pool.faction) matches++;
      }
      assert.equal(matches,available?pool.focus*100:0,pool.id+' '+rarity);
    }
    s.pity.faction.ur=59;
    const [forced]=S.draw(s,pool.id,1,pulls(.98,.4,.9));
    assert.equal(forced.rarity,'UR');
    if (heroes.some(hero=>hero.rarity==='UR')) {
      assert.equal(forced.bonusShards,undefined);
    } else {
      assert.equal(D.hero(forced.bonusShards.id).faction,pool.faction);
      assert.equal(forced.bonusShards.amount,15);
    }
  }
});

test('weapon pulls spend their tickets before diamonds, hard pity and wish independently',()=>{
  const s=S.fresh();
  s.weaponTickets=1;
  s.diamonds=160;
  const originalTickets=s.tickets, originalCores=s.cores;
  assert.deepEqual(S.weaponCost(s,2),{weaponTickets:1,diamonds:160,affordable:true});
  S.setWeaponWish(s,'h01');
  s.pity.weapon.draws=38;
  const [material]=S.draw(s,'weapon',1,pulls(.95,.95));
  assert.deepEqual(material,{type:'material',id:'core',rarity:'SR',isNew:false,cores:1,embers:1});
  assert.equal(s.cores,originalCores+1);
  assert.equal(s.weaponTickets,0);
  assert.equal(s.diamonds,160);
  assert.equal(s.tickets,originalTickets);
  assert.equal(S.poolPity(s,'weapon').count,39);

  const [first]=S.draw(s,'weapon',1,pulls(.95,.999));
  assert.deepEqual([first.type,first.id,first.refine],['weapon','h11',1]);
  assert.equal(s.diamonds,0);
  assert.equal(s.weaponEmbers,2);
  assert.equal(s.weaponWish.misses,1);
  assert.equal(S.poolPity(s,'weapon').count,0);
  S.setWeaponWish(s,'h04');
  assert.equal(s.weaponWish.misses,1);
  s.weaponTickets=1;
  const [guaranteed]=S.draw(s,'weapon',1,pulls(.01,.999));
  assert.deepEqual([guaranteed.type,guaranteed.id,guaranteed.refine],['weapon','h04',1]);
  assert.equal(s.weaponWish.misses,0);
  assert.equal(s.weaponEmbers,3);
});

test('weapon duplicate refinement, maximum overflow, and redemption share one inventory slot',()=>{
  const s=S.fresh();
  s.weaponTickets=10;
  for(let index=1;index<=6;index++){
    const [result]=S.draw(s,'weapon',1,pulls(0,0));
    assert.equal(result.id,'h01');
    assert.equal(result.isNew,index===1);
    assert.equal(result.refine,Math.min(5,index));
    assert.equal(result.overflow,index===6);
    assert.equal(result.embers,index===6?1+S.weaponOverflow:1);
  }
  assert.equal(s.weaponBag.length,1);
  assert.equal(s.weaponBag[0].refine,5);
  assert.equal(s.weaponEmbers,6+S.weaponOverflow);
  assert.throws(()=>S.redeemWeapon(s,'h02'),/50/);
  s.weaponEmbers=100;
  const result=S.redeemWeapon(s,'h02');
  assert.equal(s.weaponEmbers,50);
  assert.equal(result.refine,1);
  assert.equal(S.redeemWeapon(s,'h02').refine,2);
  assert.equal(s.weaponEmbers,0);
  assert.equal(s.weaponBag.length,2);
  assert.equal(S.validate(s),s);
});

test('native weapon grants complete white values and rank while a borrowed weapon grants half',()=>{
  const s=S.fresh();
  s.weaponEmbers=50;
  const item=S.redeemWeapon(s,'h01');
  const hpBefore=S.stats(s,'h01');
  assert.equal(S.weaponFor(s,'h01'),null);
  const own=S.equipWeapon(s,'h01',item.uid);
  const design=D.weapon('h01');
  const full=S.weaponStats(own,'h01');
  const half=S.weaponStats(own,'h02');
  for (const stat of Object.keys(full)){
    assert.equal(full[stat],design.stats[stat] || 0,stat);
    assert.equal(half[stat],full[stat]/2,stat);
  }
  assert.equal(S.stats(s,'h01').atk,Math.round(hpBefore.atk+full.atk));
  assert.equal(S.stats(s,'h01').weaponRank,1);
  const oldCost=S.weaponEnhanceCost(own);
  const oldCoins=s.coins,oldCores=s.cores;
  assert.equal(S.enhanceWeapon(s,own.uid),1);
  assert.equal(s.coins,oldCoins-oldCost.coins);
  assert.equal(s.cores,oldCores-oldCost.cores);
  assert(S.weaponStats(own,'h01').atk>full.atk);

  S.equipWeapon(s,'h02',item.uid);
  assert.equal(S.weaponFor(s,'h01'),null);
  assert.equal(S.weaponFor(s,'h02').uid,item.uid);
  assert.equal(S.stats(s,'h02').weaponRank,0);
  S.equipWeapon(s,'h02',null);
  assert.equal(S.weaponFor(s,'h02'),null);
  assert.equal(S.validate(s),s);
});

test('failed spend, invalid RNG, and enhancement cap are atomic',()=>{
  const s=S.fresh();
  s.diamonds=0;
  const initial=structuredClone(s);
  assert.throws(()=>S.draw(s,'weapon',10),/不足/);
  assert.deepEqual(s,initial);
  s.weaponTickets=10;
  const atRisk=structuredClone(s);
  assert.throws(()=>S.draw(s,'weapon',10,pulls(0,0,0,0,1)),/随机/);
  assert.deepEqual(s,atRisk);
  assert.throws(()=>S.draw(s,'faction_jiqiao',10,pulls(.95,.3,NaN)),/随机/);
  assert.deepEqual(s,atRisk);
  s.weaponEmbers=50;
  const item=S.redeemWeapon(s,'h04');
  s.cores=0;
  const before=structuredClone(s);
  assert.throws(()=>S.enhanceWeapon(s,item.uid),/不足/);
  assert.deepEqual(s,before);
  s.weaponBag[0].level=50;
  assert.throws(()=>S.enhanceWeapon(s,item.uid),/无法/);
});

test('event, tower, and arena grant previously earned normal rewards and extra weapon tickets',()=>{
  const s=S.fresh(now);
  assert.deepEqual(S.claimEvent(s,now),{tickets:1,cores:5,weaponTickets:1});
  assert.throws(()=>S.claimEvent(s,now));
  s.tower=4;
  const finish=(kind,id)=>S.settle(s,{done:true,spec:{kind,id},win:true,units:[]});
  assert.equal(finish('tower',5).weaponTickets,2);
  assert.equal(finish('tower',5).weaponTickets,0);
  assert.equal(finish('arena',1).tickets,1);
  assert.equal(finish('arena',1).weaponTickets,1);
  const third=finish('arena',1);
  assert.deepEqual([third.tickets,third.weaponTickets],[3,2]);
  assert.equal(s.weaponTickets,7);
});

test('four faction thresholds preserve stat tiers and expose the additional rules',()=>{
  for (const faction of D.factions) {
    const id=D.heroes.find(hero=>hero.faction===faction).id;
    for (const [tier,bonus] of [[2,.06],[4,.12],[6,.20]]) {
      const bond=S.bonds(Array(tier).fill(id)).find(value=>value.faction===faction);
      assert.deepEqual([bond.count,bond.tier,bond.bonus],[tier,tier,bonus]);
      assert.deepEqual(bond.mechanisms.map(m=>m.tier),[4,6]);
      assert(bond.mechanisms.every(m=>m.description.length>5));
    }
  }
  const s=S.fresh();
  const speed=S.stats(s,'h10').speed;
  s.stars.h10=6;
  assert.equal(S.stats(s,'h10').speed,speed+12);
  s.stars.h08=5;
  const guard=S.stats(s,'h08').def;
  s.stars.h08=6;
  assert(S.stats(s,'h08').def>=Math.round(guard*1.18));
});
