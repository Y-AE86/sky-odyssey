'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const pools=['standard','up','faction_donghuang','faction_shenghui','faction_jiqiao','faction_miying','weapon'];
const marks={standard:'11 / 60',up:'22 / 60',weapon:'39 / 40'};
const optional=/\/assets\/(?:banners\/(?:banner_gacha_|guide_team_)|ui\/bg_(?:gacha_stage|weapon_forge|awakening_panel)|items\/item_weapon_).*\.png$/;
const guideLinks=[
  ['burn','guide-pool','faction_donghuang','faction_donghuang'],
  ['burn','guide-wish','h09','weapon'],
  ['freeze','guide-pool','faction_donghuang','faction_donghuang'],
  ['freeze','guide-pool','faction_jiqiao','faction_jiqiao'],
  ['assassin','guide-pool','faction_miying','faction_miying'],
  ['shield','guide-pool','faction_shenghui','faction_shenghui'],
  ['shield','guide-pool','faction_jiqiao','faction_jiqiao']
];

async function hitTargets(p,selector){
  const result=await p.locator(selector).evaluateAll(elements=>elements.map(node=>{
    const {x,y,width,height}=node.getBoundingClientRect();
    const top=document.elementFromPoint(x+width/2,y+height/2);
    return {label:node.textContent.trim(),x,y,width,height,visible:!!top && node.contains(top)};
  }));
  assert(result.length,'Missing controls '+selector);
  assert(result.every(control=>control.visible && control.width>=20 && control.height>=16),
    selector+' '+JSON.stringify(result));
  return result;
}
function disjoint(first,second){
  return first.x+first.width<=second.x+1 || second.x+second.width<=first.x+1 ||
    first.y+first.height<=second.y+1 || second.y+second.height<=first.y+1;
}
async function decodedVisible(p,selector){
  return p.locator(selector).evaluateAll(async imgs=>Promise.all(imgs.map(async img=>{
    await img.decode();
    assertImage();
    function assertImage(){if(!img.naturalWidth)throw Error('Missing '+img.src);}
    return new URL(img.src).pathname;
  })));
}
async function screenshotReady(p,spec,name,screenshot){
  await p.locator('#toast').waitFor({state:'hidden'});
  await p.evaluate(()=>document.fonts?.ready.then(()=>true));
  await screenshot(p,spec,'progression-'+name);
}
async function nextDraw(p,rolls){
  await p.evaluate(rolls=>{
    const draw=Sky.Save.draw;
    Sky.Save.draw=(state,id,count)=>{
      Sky.Save.draw=draw;
      let i=0;
      return draw(state,id,count,()=>rolls[i++]);
    };
  },rolls);
}

async function runProgression(browser,origin,spec,root,{action,panel,state,geometry,importProgress,screenshot}){
  const context=await browser.newContext({viewport:{width:spec.width,height:spec.height},
    deviceScaleFactor:spec.dpr,isMobile:!!spec.mobile,hasTouch:!!spec.mobile,reducedMotion:'reduce'});
  const p=await context.newPage(), issues=[], requests=new Set();
  p.setDefaultTimeout(14000);
  p.on('pageerror',err=>issues.push(err.message));
  p.on('console',message=>{if(message.type()==='error')issues.push(message.text());});
  p.on('response',response=>{if(response.status()>=400)issues.push(response.status()+' '+response.url());});
  p.on('requestfailed',request=>{
    if(request.failure()?.errorText!=='net::ERR_ABORTED')issues.push(request.failure()?.errorText+' '+request.url());
  });
  p.on('request',request=>{
    const url=new URL(request.url());
    if(/^https?:$/.test(url.protocol) && (spec.file || url.origin!==origin))issues.push('external '+url.href);
    requests.add(decodeURIComponent(url.pathname));
  });
  const shoot=(name)=>screenshotReady(p,spec,name,screenshot);
  try{
    if(spec.mobile){
      const cdp=await context.newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:44,right:35,top:0,bottom:0}});
    }
    await p.goto(spec.file?pathToFileURL(path.join(root,'index.html')).href:origin+'/index.html');
    await p.waitForFunction(()=>window.Sky?.ui?.state);
    const stage=await geometry(p,spec);
    const fixture=await p.evaluate(()=>{
      const save=Sky.Save.fresh();
      save.weaponBag=[{uid:'w_h01',weaponId:'h01',level:0,refine:1}];
      save.weaponTickets=1; save.weaponEmbers=50;
      save.pity.standard.ur=11; save.pity.up.ur=22; save.pity.faction.ur=34; save.pity.weapon.draws=39;
      save.stars.h01=5; save.shards.h01=60;
      return save;
    });
    await importProgress(p,fixture);

    await action(p,'event').click();
    assert.match(await p.locator('#overlay').innerText(),/星兵券/);
    await action(p,'claim-event').click();
    const supplies=await state(p);
    assert.deepEqual([supplies.weaponTickets,supplies.tickets,supplies.cores],
      [fixture.weaponTickets+1,fixture.tickets+1,fixture.cores+5]);
    await p.locator('#overlay').waitFor({state:'hidden'});

    await action(p,'gacha').click();
    await p.locator('.pn-gacha-expanded').waitFor();
    const tabStates={};
    for(const id of pools){
      await panel(p,'pool',id).click();
      const nav=p.getByRole('navigation',{name:'召唤卡池'});
      const active=nav.locator('[aria-pressed=true]');
      assert.equal(await nav.getByRole('button').count(),7);
      assert.equal(await active.count(),1);
      assert.equal(await active.getAttribute('data-value'),id);
      const label=await p.locator('.pn-pity b').innerText();
      assert.equal(label.replace(/\s+/g,' '),marks[id] || '34 / 60');
      const tabs=await hitTargets(p,'.pn-pool-tabs button');
      const header=await hitTargets(p,'.pn-head .pn-guide-link');
      const purchase=await hitTargets(p,'.pn-summon-buttons button');
      assert(tabs.every(tab=>disjoint(tab,header[0]) && purchase.every(button=>disjoint(tab,button))));
      assert(purchase.every(button=>disjoint(button,header[0])));
      const picture=(await decodedVisible(p,'.pn-gacha-action-art img'))[0];
      tabStates[id]={label,tabMenuWidth:Math.round(tabs.reduce((sum,tab)=>sum+tab.width,0)),picture};
      if(!spec.file || id==='weapon')await shoot('pool-'+id);
    }
    await panel(p,'rates').click();
    assert.match(await p.getByRole('dialog').innerText(),/第 40 抽必得/);
    await panel(p,'dismiss').click();

    await panel(p,'guide').click();
    const guide=p.getByRole('dialog',{name:'阵容攻略'});
    const cards=guide.locator('.pn-guide-card');
    assert.equal(await cards.count(),4);
    const guides=await cards.evaluateAll(cs=>cs.map(card=>({id:card.dataset.guide,
      ownership:card.querySelector('header>span').textContent.trim(),
      teammates:card.querySelectorAll('.pn-guide-team>span').length})));
    assert(guides.every(entry=>/星灵 [0-6]\/6 · 专武 [0-2]\/2/.test(entry.ownership) && entry.teammates===6));
    assert.match(guides.find(entry=>entry.id==='burn').ownership,/专武 1\/2/);
    await decodedVisible(p,'.pn-guide-art');
    const modal=await guide.boundingBox();
    assert(modal.x>=stage.x-1 && modal.x+modal.width<=stage.x+stage.width+1);
    await shoot('guide');
    const scrollable=guide.locator('.pn-guide-grid');
    if(await scrollable.evaluate(el=>el.scrollHeight>el.clientHeight+2)){
      await scrollable.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      await shoot('guide-bottom');
    }
    await panel(p,'dismiss').click();
    for(const [card,key,value,dest] of guideLinks){
      await panel(p,'guide').click();
      await guide.locator('[data-guide="'+card+'"] [data-panel="'+key+'"][data-value="'+value+'"]').click();
      assert.equal(await p.locator('.pn-pool-tabs [aria-pressed=true]').getAttribute('data-value'),dest);
      if(key==='guide-wish')assert.deepEqual((await state(p)).weaponWish,{id:'h09',misses:0});
    }

    await panel(p,'pool','weapon').click();
    await panel(p,'weapon-wish').click();
    assert.equal(await p.locator('.pn-weapon-catalog>article').count(),11);
    await shoot('weapon-wish');
    await panel(p,'weapon-wish-set','h01').click();
    await nextDraw(p,[.98,0]);
    await panel(p,'draw',1).click();
    const result=p.locator('.pn-result-card[data-weapon=h01]');
    await result.waitFor();
    assert.match(await result.innerText(),/精炼至 R2/);
    assert.match(await result.innerText(),/余烬 \+1/);
    await shoot('weapon-refine');
    const afterDraw=await state(p);
    assert.equal(afterDraw.weaponBag[0].refine,2);
    assert.equal(afterDraw.weaponTickets,fixture.weaponTickets);
    assert.equal(afterDraw.diamonds,fixture.diamonds);
    assert.equal(afterDraw.pity.weapon.draws,0);
    assert.deepEqual(afterDraw.weaponWish,{id:'h01',misses:0});
    await panel(p,'dismiss').click();

    await action(p,'home').click();
    await action(p,'roster').click();
    await panel(p,'hero','h01').click();
    await panel(p,'roster-tab',1).click();
    assert.equal(await p.locator('.pn-equip-grid .pn-equip-slot').count(),5);
    await hitTargets(p,'.pn-native-slot');
    await shoot('fifth-slot');
    await panel(p,'weapon-picker').click();
    await panel(p,'weapon-equip','w_h01').click();
    assert.match(await p.locator('.pn-forge').innerText(),/本命共鸣/);
    assert.equal((await state(p)).equippedWeapon.h01,'w_h01');
    const forgeBefore=await p.evaluate(()=>{
      const s=Sky.ui.state,item=Sky.Save.weaponFor(s,'h01');
      return {coins:s.coins,cores:s.cores,cost:Sky.Save.weaponEnhanceCost(item),rank:Sky.Save.stats(s,'h01').weaponRank};
    });
    assert.equal(forgeBefore.rank,2);
    await panel(p,'weapon-enhance','w_h01').click();
    const forged=await state(p);
    assert.deepEqual([forged.weaponBag[0].level,forged.coins,forged.cores],
      [1,forgeBefore.coins-forgeBefore.cost.coins,forgeBefore.cores-forgeBefore.cost.cores]);
    await panel(p,'weapon-enhance','w_h01').scrollIntoViewIfNeeded();
    await hitTargets(p,'.pn-forge [data-panel=weapon-enhance]');
    await shoot('weapon-forge');

    await panel(p,'hero','h02').click();
    await panel(p,'weapon-picker').click();
    assert.match(await panel(p,'weapon-equip','w_h01').innerText(),/转移装备/);
    await panel(p,'weapon-equip','w_h01').click();
    assert.match(await p.locator('.pn-forge').innerText(),/白值 50%/);
    const borrowed=await p.evaluate(()=>{
      const s=Sky.ui.state,w=Sky.Save.weaponFor(s,'h02');
      return {equipped:s.equippedWeapon,rank:Sky.Save.stats(s,'h02').weaponRank,
        white:Sky.Save.weaponStats(w,'h02'),native:Sky.Save.weaponStats(w,'h01')};
    });
    assert.deepEqual([borrowed.equipped.h01,borrowed.equipped.h02,borrowed.rank],[null,'w_h01',0]);
    assert.deepEqual(Object.values(borrowed.white),Object.values(borrowed.native).map(value=>value/2));
    await shoot('weapon-borrowed');
    await panel(p,'weapon-unequip').click();
    assert.equal((await state(p)).equippedWeapon.h02,null);

    await panel(p,'hero','h01').click();
    await panel(p,'roster-tab',4).click();
    const nodes={};
    for(const level of [1,3,5,6]){
      await panel(p,'awake-node',level).click();
      const detail=p.locator('.pn-awake-detail');
      assert.match(await detail.locator('small').innerText(),new RegExp(level+' 星.*'+(level===6?'未解锁':'已解锁')));
      nodes[level]=await detail.locator('h3').innerText();
      assert(nodes[level].length>1);
    }
    await hitTargets(p,'.pn-awake-node');
    await shoot('awake-locked');
    await panel(p,'roster-tab',0).click();
    await panel(p,'star','h01').click();
    await panel(p,'roster-tab',4).click();
    await panel(p,'awake-node',6).click();
    assert.match(await p.locator('.pn-awake-detail small').innerText(),/6 星.*已解锁/);
    assert.deepEqual([await p.locator('.pn-awake-node.unlocked').count(),(await state(p)).stars.h01],[4,6]);
    await shoot('awakening');

    await action(p,'home').click();
    await action(p,'bag').click();
    const overlay=p.locator('#overlay');
    assert.match(await overlay.innerText(),/星兵券/);
    assert.match(await overlay.innerText(),/星铸余烬/);
    await overlay.locator('[data-bag-tab=weapons]').click();
    assert.match(await overlay.innerText(),/忘川墨镰/);
    assert.match(await overlay.innerText(),/R2 · Lv\.1/);
    await action(p,'close').click();
    await action(p,'shop').click();
    await p.locator('#shop-weapon').selectOption('h02');
    await action(p,'redeem-weapon-shop').click();
    const afterShop=await state(p);
    assert.equal(afterShop.weaponEmbers,1);
    assert(afterShop.weaponBag.some(item=>item.weaponId==='h02' && item.refine===1));
    await shoot('ember-shop');

    const declared=await p.evaluate(()=>Sky.optionalArt || []);
    const loaded=[...requests].filter(url=>optional.test(url));
    assert(loaded.every(url=>declared.includes(url.split('/assets/').at(-1))));
    assert.deepEqual([...new Set(issues)],[]);
    return {name:spec.name,stage,tabStates,guides,guideLinks:guideLinks.length,nodes,
      optional:{registered:declared,requested:loaded},weapon:{refine:afterDraw.weaponBag[0].refine,
        level:forged.weaponBag[0].level,nativeRank:forgeBefore.rank,borrowedRank:borrowed.rank,
        afterRedemption:afterShop.weaponBag.map(item=>[item.weaponId,item.refine]),remainingEmbers:afterShop.weaponEmbers},
      supplies:{weaponTickets:supplies.weaponTickets,tickets:supplies.tickets},errors:issues};
  }catch(error){
    await screenshot(p,spec,'progression-failure').catch(()=>{});
    const location=await p.evaluate(()=>({page:document.getElementById('view')?.dataset.page,
      dialog:[...document.querySelectorAll('[role=dialog]:not([hidden])')].map(node=>node.getAttribute('aria-label')),
      toast:document.getElementById('toast')?.textContent})).catch(()=>null);
    throw new Error(spec.name+' '+error.stack+'\n'+JSON.stringify({issues,location}));
  }finally{await context.close();}
}
module.exports={runProgression};
