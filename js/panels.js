(function (S) {
  "use strict";

  const P = {};
  const money = value => Number(value).toLocaleString("zh-CN");
  const percent = value => value.toLocaleString("zh-CN", {style:"percent"});
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[char]);
  const state = () => S.ui.state;
  const hero = id => S.D.hero(id);
  const photo = (id, kind, className = "") => '<img draggable="false" alt="" class="' + className + '" src="' + escape(S.art(id, kind)) + '">';
  const act = (action, value = "") => 'data-panel="' + action + '" data-value="' + escape(value) + '"';
  const tab = (text, action, value, active, label="") => '<button type="button" class="pn-tab' + (active ? ' on' : '') +
    '" aria-pressed="' + active + '" '+(label?' aria-label="'+escape(label)+'" ':'')+act(action, value) + '>' + text + '</button>';
  const button = (text, action, value = "", color = "gold", disabled = false) =>
    '<button type="button" class="pn-button ' + color + '" ' + act(action, value) + (disabled ? " disabled" : "") + '>' + text + '</button>';
  const titleNames = {roster:"星灵养成", gacha:"星穹召唤", campaign:"航线推图"};
  const glyphs = {arrow:'→',back:'‹',close:'×',check:'✓'};
  const navArt = {orbit:'gacha',ranks:'formation',flag:'codex',duel:'formation',star:'gacha'};
  const itemArt = {coin:'coin',diamond:'gem',ticket:'ticket',shards:'shard',core:'core',weaponTicket:'weapon_ticket',ember:'weapon_ember'};
  const gearArt = {blade:0,castle:3,crown:1};
  function image(url, cls="pn-mark") {
    return '<img class="'+cls+'" alt="" draggable="false" src="'+escape(url)+'">';
  }
  const factionBadge = name => image(S.art.faction(name));
  function mark(key) {
    if(key==='lock') return '<span class="pn-mark pn-lock" aria-hidden="true"></span>';
    if(glyphs[key]) return '<span class="pn-mark pn-symbol" aria-hidden="true">'+glyphs[key]+'</span>';
    if(key==="weaponTicket" || key==="ember"){
      const art=S.art.optional("items/item_"+itemArt[key]+".png");
      return image(art || S.art.item(itemArt[key]),art?"pn-mark pn-luminous-item":"pn-mark");
    }
    if(itemArt[key]) return image(S.art.item(itemArt[key]));
    if(navArt[key]) return image(S.art.icon(navArt[key]));
    if(gearArt[key]!==undefined) return image(S.art.gear(gearArt[key],"UR"));
    return '';
  }
  function resource(key, label, amount) {
    return '<span class="pn-resource" title="' + label + '">' + mark(key) + '<span>' + label + '</span><b>' + money(amount) + '</b></span>';
  }
  function header(title, resources = "", actions = "") {
    return '<header class="pn-head"><button type="button" data-action="home" aria-label="返回主城" class="pn-home">' + mark("back") + '</button><h1>' + title + '</h1><span class="pn-head-rule"></span><div class="pn-currencies">' + resources + '</div>' + actions + '</header>';
  }
  function framedGear(slot, rarity) {
    const grade=(rarity || "R").toLowerCase();
    return '<span class="pn-itemframe grade-'+grade+'"><span>'+image(S.art.gear(slot,rarity || "R"))+'</span>'+
      '<img alt="" src="assets/ui/frame_'+grade+'.png"></span>';
  }
  function costText(amount, unit) {
    const key={"星币":"coin","晶核":"core","星钻":"diamond","张唤星券":"ticket","星兵券":"weaponTicket","星铸余烬":"ember"}[unit];
    return '<span class="pn-cost">'+mark(key)+'<strong>'+money(amount)+'</strong> '+unit+'</span>';
  }
  function resGroup() {
    const s = state();
    return resource("coin","星币",s.coins) + resource("core","晶核",s.cores);
  }
  const subviews = ["共鸣与升星","星装","本命武装","技能详情","觉醒星轨"];
  const skillTypes = [["skill_basic","普攻",1],["skill_ult","必杀",1],["skill_passive","被动",3],
    ["skill_awaken","觉醒",5],["skill_awaken","星辉",6]];
  const awakeningNodes = [[1,0,"起始"],[3,2,"星脉"],[5,3,"命星"],[6,4,"星辉"]];
  const statLabels = {hp:"生命",atk:"攻击",def:"防御",speed:"速度",crit:"暴击率",hit:"命中",healing:"治疗效果",
    heal:"治疗效果",control:"控制命中"};
  const backdrop = (url,cls) => url ? image(url,cls) : "";
  const weapon = id => S.D.weapon(id);
  const weaponLabel = id => weapon(id)?.name || hero(id)?.weapon || "";
  function weaponFrame(id) {
    const grade=(weapon(id)?.rarity || "UR").toLowerCase();
    return '<span class="pn-itemframe pn-weapon-frame grade-'+grade+'"><span>'+ (id ? photo(id,"weapon","pn-mark") : mark("blade")) +
      '</span><img alt="" src="assets/ui/frame_'+grade+'.png"></span>';
  }
  function weaponDetail(id) {
    const w=weapon(id);
    return w?.description || w?.desc || "";
  }
  function weaponBonuses(item,host) {
    const bonus=S.Save.weaponStats(item,host);
    return Object.entries(bonus).filter(([stat,n])=>statLabels[stat] && n>0).map(([stat,n])=>
      '<span>'+statLabels[stat]+' <b>+'+(/^(crit|hit|heal|healing|control)$/.test(stat)?percent(n):money(Math.round(n)))+'</b></span>').join("");
  }
  function forge(h) {
    const s=state(), item=S.Save.weaponFor(s,h.id), id=item?.weaponId || h.id;
    const linked=item?.weaponId===h.id, cost=item && S.Save.weaponEnhanceCost(item);
    return '<div class="pn-weapon pn-forge">'+backdrop(S.art.panelBackdrop("forge"),"pn-panel-bg")+
      '<div class="pn-weapon-emblem">'+photo(id,"weapon")+'</div><div class="pn-weapon-copy"><div class="pn-forge-caption"><p>'+
      (linked ? "本命共鸣 · 全额属性" : item ? "借用 · 白值 50%" : "专武槽空置 · 本命图鉴") + '</p>' +
      (item ? '<b>Lv.'+item.level+'　R'+item.refine+'</b>' : "")+'</div><h2>'+escape(weaponLabel(id))+'</h2>' +
      (item ? '<div class="pn-weapon-bonus">'+weaponBonuses(item,h.id)+'</div>' : '<p>穿戴后获得属性。本命星灵可激活专属词条。</p>') +
      '<p class="pn-forge-trait">'+(item && !linked?'借用中的专武联动未激活。':escape(weaponDetail(id)))+'</p>' +
      (item ? '<div class="pn-forge-ranks" aria-label="精炼 '+item.refine+' / 5">'+
          Array.from({length:5},(_,i)=>'<i class="'+(i<item.refine?'on':'')+'">R'+(i+1)+'</i>').join("")+
          '<small>同名专武自动精炼</small></div>' : '')+
      '<div class="pn-forge-actions">'+button(item?"更换专武":"选择专武","weapon-picker","","cyan")+
      (item ? button(item.level>=50 ? "已满级" : '<span>强化专武</span><small><span title="星币">'+mark("coin")+money(cost.coins)+
        '</span><span title="晶核">'+mark("core")+money(cost.cores)+'</span></small>',
        "weapon-enhance",item.uid,"gold",item.level>=50 || s.coins<cost.coins || s.cores<cost.cores)+
        '<button class="pn-link" '+act("weapon-unequip")+'>卸下</button>' :
        '<button class="pn-link" '+act("weapon-summon",h.id)+'>星兵专武池 '+mark("arrow")+'</button>')+'</div></div></div>';
  }
  function awakening(h,count) {
    const node=awakeningNodes.find(([star])=>star===P.awaken) || awakeningNodes[1];
    const [star,skillIndex,title]=node, skill=h.skills[skillIndex], unlocked=count>=star;
    return '<div class="pn-awakening">'+backdrop(S.art.panelBackdrop("awakening"),"pn-panel-bg")+
      '<div class="pn-awake-head"><h2>觉醒星轨</h2><span>当前 '+count+' 星</span></div>'+
      '<div class="pn-awake-track" aria-label="星级机制">'+awakeningNodes.map(([level,index,label])=>
        '<button type="button" class="pn-awake-node'+(count>=level?' unlocked':'')+(star===level?' on':'')+
        '" aria-pressed="'+(star===level)+'" '+act("awake-node",level)+'>'+
        image(S.art.badge(skillTypes[index][0]))+'<b>'+level+' 星</b><span>'+label+'</span></button>').join("")+'</div>'+
      '<div class="pn-awake-detail"><small>'+star+' 星 · '+title+' · '+(unlocked?'已解锁':'未解锁')+'</small><h3>'+
      escape(skill?.name || title)+'</h3><p>'+escape(skill?.desc || "")+'</p></div></div>';
  }
  function rosterPanel(h) {
    const s = state(), count = s.stars[h.id], fragments = s.shards[h.id] || 0, cost = S.Save.upgradeCost(s);
    const st = S.Save.stats(s, h.id);
    if (P.rosterTab === 0) {
      const threshold = S.Save.starCost(s, h.id), maxed = count >= 6;
      return '<div class="pn-resonance"><div class="pn-level"><div><p>战队共鸣等级</p><div class="pn-big-number"><small>Lv.</small>' + String(s.level).padStart(2,"0") + '</div></div>' +
        '<div class="pn-orbitseal">' + image(S.art.badge("badge_resonance")) + '</div><div class="pn-level-action"><p>全队共享等级</p>' + button("共鸣升级","upgrade","","cyan") +
        '<small>' + costText(cost.coins,"星币") + ' · ' + costText(cost.cores,"晶核") + '</small></div></div>' +
        '<div class="pn-tristat">' + [["生命",st.hp],["攻击",st.atk],["防御",st.def]].map(([label,v]) => '<span><small>' + label + '</small><b>' + money(v) + '</b></span>').join("") + '</div>' +
        '<div class="pn-star-up"><div><p>星灵升星</p><div class="pn-starlight" aria-label="' + count + '星">' + Array.from({length:6},(_,i) => '<i class="' + (i<count?'lit':'') + '">✦</i>').join("") + '</div><small>' + (maxed ? "觉醒已解锁" : mark('shards')+' 角色碎片 ' + fragments + ' / ' + threshold) + '</small></div>' +
        button(maxed ? "星级已满" : "升星","star",h.id,"gold",maxed || fragments<threshold) + '</div></div>';
    }
    if (P.rosterTab === 1) {
      const kit=S.Save.equippedUpgrade(s,h.id);
      const native=S.Save.weaponFor(s,h.id);
      return '<div class="pn-equipment"><div class="pn-inline-title"><h2>星装配置</h2><div class="pn-kit-actions">' + button("一键配装","auto-equip",h.id,"cyan") + button('<span>一键强化</span><small>'+mark("coin")+money(kit.cost)+'</small>',"enhance-all",h.id,"gold",!kit.items.length || s.coins<kit.cost) + '</div></div><div class="pn-equip-grid">' +
        S.D.slots.map((label,i) => {
          const item = s.bag.find(it => it.uid === s.equipment[h.id]?.[i]);
          const bonus = item && S.Save.gearStats(item);
          const primary = bonus ? '<span class="pn-gear-stat" title="装备基础加成"><small>'+ (bonus.atk ? '攻击':'生命')+'</small><strong>+'+money(Math.round(bonus.atk || bonus.hp))+'</strong></span>' : '';
          return '<button class="pn-equip-slot" ' + act("gear-slot", i) + '>' + framedGear(i,item?.rarity) +
            '<span><small>' + label + '</small><b>' + escape(item?.name || "未装备") + '</b><em>' + (item ? escape(item.rarity) + '　+' + item.level : "选择星装") + '</em></span>'+primary+'</button>';
        }).join("") +
        '<button type="button" class="pn-equip-slot pn-native-slot" data-slot="4" '+act("weapon-picker")+'>'+
        weaponFrame(native?.weaponId || h.id)+'<span><small>第 5 格 · 本命专武</small><b>'+
        escape(native ? weaponLabel(native.weaponId) : "未装备")+'</b><em>'+
        (native ? 'Lv.'+native.level+'　R'+native.refine : "选择专武")+'</em></span>'+
        '<span class="pn-native-arrow" aria-hidden="true">'+mark("arrow")+'</span></button></div></div>';
    }
    if (P.rosterTab === 2) return forge(h);
    if (P.rosterTab === 4) return awakening(h,count);
    const selected = h.skills[P.skill], requirement=skillTypes[P.skill][2];
    return '<div class="pn-skills"><div class="pn-skill-row">' + skillTypes.map(([icon,label],i) =>
      '<button type="button" class="pn-skill' + (i===P.skill ? ' on' : '') + '" aria-pressed="' + (i===P.skill) + '" ' + act("skill",i) + '>' +
      image(S.art.badge(icon)) + '<small>' + label + '</small></button>').join("") + '</div><div class="pn-skill-detail"><p>' +
      skillTypes[P.skill][1]+(requirement>1?' · '+requirement+' 星'+(count>=requirement?'已解锁':'解锁'):'')+
      '</p><h2>' + escape(selected?.name || skillTypes[P.skill][1]) + '</h2><p>' + escape(selected?.desc || "") + '</p></div></div>';
  }
  function roster() {
    const s = state();
    if (!s.owned.includes(P.hero)) P.hero = s.owned[0];
    const h = hero(P.hero);
    const filtered = S.D.heroes.filter(x => s.owned.includes(x.id) && (!P.faction || x.faction===P.faction));
    return '<section class="pn-page pn-roster" aria-label="星灵养成">' + header(titleNames.roster,resGroup()) +
      '<div class="pn-portrait ' + (P.view==="poster" ? "art" : "chibi") + '">' + photo(h.id,P.view) + '</div>' +
      '<div class="pn-art-pick">' + tab("立绘","art","poster",P.view==="poster") + tab("Q版","art","chibi",P.view==="chibi") + '</div>' +
      '<div class="pn-hero-caption"><span class="pn-rarity">' + h.rarity + '</span><span class="pn-faction">' + factionBadge(h.faction) + h.faction +
      '</span><h2>' + escape(h.name) + '</h2><div>' + escape(h.role) + ' <i></i> 战力 ' + money(S.Save.power(s,h.id)) + '</div></div>' +
      '<div class="pn-roster-panel pn-glass"><nav class="pn-tabs">' + subviews.map((x,i)=>tab(x,"roster-tab",i,i===P.rosterTab)).join("") +
      '</nav><div class="pn-roster-content">' + rosterPanel(h) + '</div></div>' +
      '<div class="pn-hero-strip"><div class="pn-filters"><span>已拥有 ' + s.owned.length + ' / ' + S.D.heroes.length + '</span>' +
      ["",...S.D.factions].map(x=>'<button type="button" ' + act("filter",x) + ' aria-pressed="' + (P.faction===x) + '" class="' + (P.faction===x?"on":"") + '">' + (x?factionBadge(x)+x:"全部") + '</button>').join("") +
      '</div><div class="pn-hero-list">' + (filtered.length ? filtered.map(x => '<button class="pn-hero-pick' + (x.id===h.id?' on':'') + '" aria-label="查看' + escape(x.name) + '" '+act("hero",x.id)+'>' + S.ui.frame(x.id) + (s.formation.includes(x.id)?'<i>上阵</i>':'') + '</button>').join("") : '<small>尚未获得此阵营星灵</small>') +
      '</div><div class="pn-formation-go">' + button("调整 6 人站位","formation") + '</div></div></section>';
  }
  function formation() {
    const s = state(), bench=s.owned.filter(id=>!s.formation.includes(id));
    const order=s.formation.map((id,slot)=>({id,slot,speed:S.Save.stats(s,id).speed})).sort((a,b)=>b.speed-a.speed || a.slot-b.slot);
    return dialog("六人编队", '<div class="pn-formation-layout"><div class="pn-formation-board">' + [0,1].map(row =>
      '<div class="pn-form-row"><em>'+ (row===0?"前排":"后排") +'</em>' + s.formation.slice(row*3,row*3+3).map((id,i) => {
        const idx=row*3+i, h=hero(id);
        return '<button class="pn-position' + (idx===P.formSlot?' on':'') + '" aria-label="' + (row===0?"前":"后") + '排' + (i+1) + '号位 ' + escape(h.name) + '" ' + act("position",idx) + '>' +
          '<span class="pn-order" title="我方出手顺序">'+(order.findIndex(unit=>unit.id===id)+1)+'</span>'+S.ui.frame(id) +
          '<b>'+escape(h.name.split(" · ")[0])+'</b><small class="pn-profession">'+escape(h.role.split(" · ")[1].replace(/^[前后]排/,""))+'</small></button>';
      }).join("") + '</div>').join("") + '<small>' + (P.formSlot==null ? "数字为我方出手顺序。依次选择两个阵位可互换。" : "已选阵位，可点另一阵位或候补星灵换位。") + '</small></div>' +
      '<aside class="pn-form-side"><h3>阵营羁绊</h3>' + S.Save.bonds(s.formation).map(b =>
        '<div class="pn-bond-block"><div class="pn-bond' + (b.tier ? ' on' : '') + '">' + factionBadge(b.faction) +
        '<b>'+b.faction+'</b><small>'+b.count+' 人</small><em>' + (b.tier ? '+' + Math.round(b.bonus*100) + '%' : '未激活') + '</em></div>'+
        (b.mechanisms || []).map(m=>'<p class="pn-bond-mechanism'+(b.count>=m.tier?' on':'')+'"><b>'+m.tier+' 人</b>'+escape(m.description)+'</p>').join("")+'</div>').join("") +
      '<p class="pn-bond-rule">同阵营上阵 2 / 4 / 6 人，生命、攻击与防御分别提升 6% / 12% / 20%。</p><h3>候补星灵</h3><div class="pn-bench">' + (bench.length ? bench.map(id=>'<button '+act("bench",id)+'>'+S.ui.frame(id)+'<small>'+escape(hero(id).name.split(" · ")[0])+'</small></button>').join("") : '<p>已拥有的星灵均已上阵</p>') +
      '</div></aside></div>');
  }
  function gearPicker() {
    const s = state(), slot = P.gearSlot, equipped=s.equipment[P.hero]?.[slot];
    const items=s.bag.filter(it=>it.slot===slot).sort((a,b)=>((b.uid===equipped)-(a.uid===equipped)) || b.level-a.level);
    return dialog(S.D.slots[slot]+" · 星装库", '<div class="pn-bag-list">' + items.map(it=>{
      const wearer=s.owned.find(id=>s.equipment[id]?.includes(it.uid));
      return '<div class="pn-bag-item">' + framedGear(slot,it.rarity) + '<div><b>' + escape(it.name) + ' +' + it.level + '</b><small>' + (wearer ? escape(hero(wearer).name) + ' 装备中' : '待装备') + '</small></div>' +
        (it.uid===equipped ? button('<span>强化</span><small>'+mark("coin")+money(S.Save.enhanceCost(it))+'</small>',"enhance",it.uid,"cyan",it.level>=50 || s.coins<S.Save.enhanceCost(it)) : button(wearer ? "占用中" : "装备","equip",it.uid,"gold",!!wearer)) + '</div>';
    }).join("") + '</div>');
  }
  function weaponPicker() {
    const s=state(), equipped=S.Save.weaponFor(s,P.hero), h=hero(P.hero);
    const available=[...s.weaponBag].sort((a,b)=>Number(b.weaponId===h.id)-Number(a.weaponId===h.id) ||
      b.refine-a.refine || b.level-a.level);
    const rows=available.map(item=>{
      const owner=s.owned.find(id=>s.equippedWeapon[id]===item.uid);
      const same=item.uid===equipped?.uid;
      return '<div class="pn-bag-item">'+weaponFrame(item.weaponId)+'<div><b>'+escape(weaponLabel(item.weaponId))+
        ' · Lv.'+item.level+' / R'+item.refine+'</b><small>'+
        (item.weaponId===h.id?"本命共鸣":"共享白值 50%")+(owner?' · '+escape(hero(owner).name)+' 装备中':'')+'</small></div>'+
        button(same?"已装备":owner?"转移装备":"装备","weapon-equip",item.uid,same?"dark":"gold",same)+'</div>';
    }).join("");
    const footer='<div class="pn-weapon-picker-actions">'+
      (equipped?button("卸下专武","weapon-unequip","","dark"):"")+
      button("前往专武池","weapon-summon",h.id,"cyan")+'</div>';
    return dialog(h.name+" · 专武库",'<div class="pn-bag-list">'+(rows || '<p class="pn-picker-empty">专武库暂无装备。</p>')+
      '</div>'+footer,"pn-weapon-picker");
  }
  function dialog(title, body, className = "") {
    return '<div class="pn-scrim"><section class="pn-dialog pn-glass ' + className + '" role="dialog" aria-modal="true" aria-label="' + escape(title) + '"><div class="pn-dialog-title"><h2>'+escape(title)+'</h2><button aria-label="关闭" '+act("dismiss")+'>'+mark("close")+'</button></div>'+body+'</section></div>';
  }
  const poolLooks={
    standard:{tab:"常驻星池",title:"群星回响",hero:"h02",preview:["h07","h09","h10"]},
    up:{tab:"当期 UP",title:"幽冥墨莲",hero:"h01",preview:["h01","h08","h11"]},
    faction_donghuang:{tab:"东煌星域",title:"东煌星域池",hero:"h09"},
    faction_shenghui:{tab:"圣辉星域",title:"圣辉星域池",hero:"h04"},
    faction_jiqiao:{tab:"机巧星域",title:"机巧星域池",hero:"h08"},
    faction_miying:{tab:"秘影星域",title:"秘影星域池",hero:"h11"},
    weapon:{tab:"星兵专武",title:"星兵专武池"}
  };
  const poolOrder=["standard","up","faction_donghuang","faction_shenghui","faction_jiqiao","faction_miying","weapon"];
  const poolInfo = id => S.Save.pools.find(pool=>pool.id===id);
  const isWeaponPool = () => P.pool==="weapon";
  const heroShort = id => hero(id).name.split(" · ")[0];
  function poolRules(id) {
    if(id==="standard")return S.D.heroes.length+" 位星灵常驻，同品质均分概率。";
    if(id==="up")return "UR 星灵中，幽冥墨姬占 "+percent(S.Save.poolRates.up)+"。";
    if(id==="faction_shenghui" || id==="faction_jiqiao")
      return "SSR 定向 "+percent(poolInfo(id).focus)+"，UR 保底另赠本阵营碎片 ×15。";
    if(id!=="weapon")return "UR 与 SSR 均有 "+percent(poolInfo(id).focus)+" 概率定向本阵营。";
    return "星兵券优先，余额不足自动以 "+S.Save.weaponPrice+" 星钻 / 抽补齐。";
  }
  function drawCost(s,n,weaponPool) {
    const cost=weaponPool && S.Save.weaponCost(s,n);
    return weaponPool ?
      (cost.weaponTickets ? '<span class="pn-draw-cost" title="星兵券">'+mark("weaponTicket")+'×'+cost.weaponTickets+'</span>' : '')+
      (cost.diamonds ? '<span class="pn-draw-cost" title="星钻">'+mark("diamond")+money(cost.diamonds)+'</span>' : '') :
      '<span class="pn-draw-cost" title="唤星券">'+mark("ticket")+'×'+n+'</span>';
  }
  function poolFeature(s,look,pool) {
    const wish=s.weaponWish.id, weaponPool=pool.weapon, id=weaponPool?(wish || "h01"):look.hero;
    const h=hero(id), w=weaponPool && weapon(id), banner=S.art.poolBanner(P.pool);
    return '<div class="pn-gacha-action-art'+(banner?" banner":"")+(weaponPool && !banner?" weapon-art":"")+'">'+
      (banner ? image(banner,"pn-pool-banner") : photo(id,weaponPool?"weapon":"poster"))+'</div>'+
      '<div class="pn-feature"><div><strong>'+(w?.rarity || h.rarity)+'</strong><span>'+
      (weaponPool ? (wish?"已定轨 · ":"预览 · ")+escape(h.name) : h.faction + '　·　' + escape(h.role))+
      '</span></div><h2>'+escape(weaponPool?weaponLabel(id):h.name)+'</h2><span>'+
      escape(weaponPool?(wish?"本命联动专武":"选定心愿后可积累命定值"):h.ult)+'</span></div>';
  }
  function gacha() {
    const s=state(), pool=poolInfo(P.pool), look=poolLooks[P.pool], weaponPool=pool.weapon;
    const pity=S.Save.poolPity(s,P.pool), {ur,ssr,weapon:weaponRate}=S.Save.poolRates;
    const resources=resource("diamond","星钻",s.diamonds)+(weaponPool?
      resource("weaponTicket","星兵券",s.weaponTickets)+resource("ember","星铸余烬",s.weaponEmbers):
      resource("ticket","唤星券",s.tickets));
    const preview=look.preview || S.D.heroes.filter(h=>h.faction===pool.faction).map(h=>h.id);
    const spotlight=weaponPool ? '<div class="pn-weapon-wish"><div><small>命定定轨</small><b>'+
      escape(s.weaponWish.id?weaponLabel(s.weaponWish.id):"尚未选择心愿")+'</b><span>'+
      (s.weaponWish.id && s.weaponWish.misses?'下一把必出心愿专武':"命定值 "+s.weaponWish.misses+" / 1")+
      '</span></div>'+button("设定心愿","weapon-wish","","cyan")+'</div>' :
      '<div class="pn-featured-list" aria-label="核心星灵预览">'+preview.map(id=>'<div>'+S.ui.frame(id)+
      '<span>'+heroShort(id)+'</span><small>'+hero(id).rarity+'</small></div>').join("")+
      '<div class="pn-rate-note"><span>基础概率</span><b>UR '+percent(ur)+'</b><b>SSR '+percent(ssr)+'</b></div></div>';
    return '<section class="pn-page pn-gacha pn-gacha-expanded'+(weaponPool?" pn-weapon-pool":"")+'" aria-label="星穹召唤">'+
      backdrop(S.art.panelBackdrop("gacha"),"pn-gacha-stage")+
      header(titleNames.gacha,resources,'<button type="button" class="pn-guide-link" '+act("guide")+'>'+
        mark("flag")+'阵容攻略</button>')+
      '<nav class="pn-tabs pn-pool-tabs" aria-label="召唤卡池">'+poolOrder.map(id=>{
        const type=poolInfo(id);
        const icon=type.faction?factionBadge(type.faction):type.weapon?mark("weaponTicket"):"";
        return tab(icon+'<span>'+poolLooks[id].tab+'</span>',"pool",id,id===P.pool,type.name);
      }).join("")+'</nav>'+poolFeature(s,look,pool)+
      '<div class="pn-summon-panel pn-glass"><div class="pn-pool-data"><div class="pn-inline-title"><h2>'+look.title+
      '</h2><button type="button" aria-label="概率说明" title="概率说明" class="pn-question" '+act("rates")+'>?</button></div>'+
      '<p>'+poolRules(P.pool)+'</p>'+spotlight+
      '<div class="pn-pity"><div><strong>'+(weaponPool?"专武保底":pool.faction?"阵营共享 UR 保底":"UR 保底进度")+
      '</strong><b>'+pity.count+'<small> / '+pity.limit+'</small></b></div>'+
      S.ui.bar(pity.count/pity.limit*100,"cyan")+'<small>再召唤 '+(pity.limit-pity.count)+' 次必得 '+
      (weaponPool?'专武 · 基础 '+percent(weaponRate):'UR')+'</small></div>'+
      '<div class="pn-summon-buttons">'+[1,10].map(n=>button((n===1?"单次召唤":"十连召唤")+drawCost(s,n,weaponPool),
        "draw",n,n===1?"cyan":"gold",weaponPool && !S.Save.weaponCost(s,n).affordable)).join("")+'</div>'+
      '<div class="pn-gacha-links">'+(weaponPool?
      '<button class="pn-exchange-link" '+act("weapon-redeem")+'>余烬兑换 '+mark("arrow")+'</button>' :
      '<button class="pn-exchange-link" '+act("exchange-dialog",1)+'>星钻兑券 '+mark("arrow")+'</button>')+'</div></div></div></section>';
  }
  function rates() {
    const {ur,ssr,weapon:weaponRate}=S.Save.poolRates, pool=poolInfo(P.pool);
    if(pool.weapon)return dialog("专武召唤规则",'<div class="pn-rates"><div class="pn-rate-values"><span><em>UR / SSR 专武</em><b>'+
      percent(weaponRate)+'</b></span></div><p>连续 '+(pool.pityLimit-1)+' 抽未得专武时，第 '+pool.pityLimit+
      ' 抽必得。每次获得专武后重计。</p>'+
      '<p>选中心愿后，获得其他专武会积累 1 点命定值。下一把专武必中心愿。切换心愿保留已有命定值。</p>'+
      '<p>每抽获得 1 星铸余烬，未抽得专武时另得强化晶核。重复专武自动精炼，满 R5 的重复专武转换为额外余烬。</p></div>');
    return dialog("召唤概率", '<div class="pn-rates"><div class="pn-rate-values">' +
      [["UR",ur],["SSR",ssr]].map(([grade,rate])=>'<span><em>'+grade+'</em><b>'+percent(rate)+'</b></span>').join("") +
      '</div><p>'+poolRules(P.pool)+' '+(pool.faction?'四个阵营池共享一个计数。':'当期 UP 与常驻池分别计数。')+
      '连续 59 抽未得 UR，第 60 抽必得 UR。获得 UR 后重计。</p>'+
      '<p>当期 UP 或常驻池的首次十连有开航礼遇。重复获得的星灵会转为碎片。</p></div>');
  }
  const teamGuides=[
    {id:"burn",title:"东煌灼烧引爆队",heroes:["h09","h01","h03","h04","h07","h02"],weapons:["h09","h01"],
      tactic:"凰姬叠烧，墨姬引爆诅咒，玉笛补足续航。",scene:"高防首领 · 长线爬塔",
      links:[["前往东煌池","faction_donghuang"],["定轨凤枪","h09"]]},
    {id:"freeze",title:"冰雷永冻控杀队",heroes:["h02","h08","h07","h04","h10","h03"],weapons:["h02","h08"],
      tactic:"冰灵延长冻结，希露破甲，望舒提速回怒。",scene:"可冻结的精英队 · 星环演武",
      links:[["前往东煌池","faction_donghuang"],["前往机巧池","faction_jiqiao"]]},
    {id:"assassin",title:"秘影切后秒杀队",heroes:["h11","h06","h07","h04","h10","h05"],weapons:["h11","h06"],
      tactic:"莉莉丝削弱敌方后排，暗冕接斩，望舒供能。",scene:"敌方后排治疗 · 远程阵容",
      links:[["前往秘影池","faction_miying"]]},
    {id:"shield",title:"圣辉反伤协战队",heroes:["h04","h10","h05","h08","h03","h07"],weapons:["h04","h05"],
      tactic:"艾莉娅施盾反伤，瑶光净化，薇尔协战补枪。",scene:"多段攻击 · 持久战",
      links:[["前往圣辉池","faction_shenghui"],["前往机巧池","faction_jiqiao"]]}
  ];
  function guide() {
    const s=state(), held=new Set(s.weaponBag.map(item=>item.weaponId));
    return dialog("阵容攻略",'<div class="pn-guide-grid">'+teamGuides.map(team=>{
      const artwork=S.art.guideBanner(team.id), heroCount=team.heroes.filter(id=>s.owned.includes(id)).length;
      const weaponCount=team.weapons.filter(id=>held.has(id)).length;
      return '<article class="pn-guide-card" data-guide="'+team.id+'"><header>'+
        (artwork ? image(artwork,"pn-guide-art") : photo(team.heroes[0],"poster","pn-guide-art"))+
        '<h3>'+team.title+'</h3><span>已拥有 · 星灵 '+heroCount+'/'+team.heroes.length+' · 专武 '+weaponCount+'/'+team.weapons.length+'</span></header>'+
        '<div class="pn-guide-card-body"><div class="pn-guide-team">'+team.heroes.map((id,i)=>{
          const has=s.owned.includes(id);
          return '<span class="'+(has?'owned':'missing')+(i<3?' core':'')+'" title="'+escape(hero(id).name)+' · '+(has?'已拥有':'未拥有')+'">'+
            S.ui.frame(id)+'<small>'+heroShort(id)+'</small><i aria-label="'+(has?'已拥有':'未拥有')+'">'+(has?'✓':'—')+'</i></span>';
        }).join("")+'</div><p>'+team.tactic+'</p><small class="pn-guide-scenario">'+team.scene+'</small>'+
        '<div class="pn-guide-armory" aria-label="推荐专武">'+team.weapons.map(id=>{
          const has=held.has(id);
          return '<span class="'+(has?'owned':'missing')+'" title="'+(has?'已拥有':'未拥有')+'">'+
            photo(id,"weapon","pn-mark")+escape(weaponLabel(id))+'<i aria-label="'+(has?'已拥有':'未拥有')+'">'+(has?'✓':'—')+'</i></span>';
        }).join("")+'</div><div class="pn-guide-actions">'+team.links.map(([label,id])=>
          button(label,id.startsWith("faction_")?"guide-pool":"guide-wish",id,id.startsWith("faction_")?"dark":"gold")).join("")+'</div></div></article>';
    }).join("")+'</div>',"pn-guide-dialog");
  }
  function weaponCatalog(redeem) {
    const s=state(), ids=S.D.weapons.map(item=>item.id), cost=S.Save.weaponRedeemPrice;
    const title=redeem?"星铸余烬兑换":"选择心愿专武";
    const note=redeem?costText(s.weaponEmbers,"星铸余烬")+'　每把消耗 '+cost+'。':
      "同一时间只可定轨一把专武。切换心愿保留当前命定值。";
    return dialog(title,'<p class="pn-catalog-note">'+note+'</p><div class="pn-weapon-catalog">'+ids.map(id=>{
      const current=s.weaponWish.id===id, name=escape(weaponLabel(id));
      const item=s.weaponBag.find(it=>it.weaponId===id);
      return '<article class="'+(!redeem && current?'on':'')+'">'+weaponFrame(id)+'<div><b>'+name+'</b><small>'+
        (item?'已拥有 R'+item.refine:'尚未获得')+' · '+weapon(id).rarity+'</small></div>'+
        button(redeem?"兑换 ×"+cost:current?"已定轨":"设为心愿",redeem?"weapon-redeem-confirm":"weapon-wish-set",id,
          redeem?"gold":"cyan",redeem?s.weaponEmbers<cost:current)+'</article>';
    }).join("")+'</div>',"pn-catalog-dialog");
  }
  function exchangeDialog() {
    const need=P.exchangeCount;
    return dialog("兑换唤星券",'<div class="pn-exchange-info">'+mark("ticket")+'<h3>'+costText(need*160,"星钻")+'　→　'+costText(need,"张唤星券")+'</h3><p>当前持有 '+money(state().diamonds)+' 星钻</p>'+button("确认兑换","exchange",need)+'</div>');
  }
  function results() {
    const one=P.draws.length===1, ready=P.revealed, weaponPool=isWeaponPool();
    return '<div class="pn-draw-results' + (ready?' instant':'') + (one?' single':'') + '" role="dialog" aria-modal="true" aria-label="召唤结果">' +
      '<div class="pn-reveal-light"></div><header><h2>召唤结果</h2><div class="pn-reveal-actions"><button '+act("skip")+(ready?' hidden':'')+' class="pn-skip">跳过动画 '+mark("arrow")+'</button>'+
      (one?'':'<button '+act("draw",10)+(ready?'':' hidden')+(weaponPool && !S.Save.weaponCost(state(),10).affordable?' disabled':'')+
        ' aria-label="'+(weaponPool?'再抽十次专武':'再抽十次，消耗十张唤星券')+'" class="pn-repeat pn-button gold">再抽十次 '+
        drawCost(state(),10,weaponPool)+'</button>')+'</div></header>'+
      '<div class="pn-result-grid">' + P.draws.map((r,i)=>{
        if(r.type==="weapon" || r.type==="material"){
          const weaponReward=r.type==="weapon";
          const detail=weaponReward ? (r.isNew?"首次获得":r.overflow?"满阶转化":"精炼至 R"+r.refine) :
            "晶核 ×"+money(r.cores);
          return '<div class="pn-result-card result-'+r.rarity.toLowerCase()+'" data-reward="'+r.type+'"'+
            (weaponReward?' data-weapon="'+escape(r.id)+'"':'')+' style="--i:'+i+'"><div class="pn-result-front weapon-reward">'+
            '<small>'+r.rarity+'</small><div class="pn-weapon-result-art">'+(weaponReward?weaponFrame(r.id):mark("core"))+'</div>'+
            '<b>'+escape(weaponReward?weaponLabel(r.id):"强化晶核")+'</b><em>'+detail+
            '<span>'+mark("ember")+' 余烬 +'+money(r.embers)+'</span></em></div></div>';
        }
        const h=hero(r.id);
        return '<div class="pn-result-card result-'+r.rarity.toLowerCase()+'" data-hero="'+r.id+'" style="--i:'+i+'"><div class="pn-result-front illustrated">'+
          photo(r.id,"poster","pn-card-scene")+'<small>'+r.rarity+'</small>'+S.ui.frame(r.id)+'<b>'+escape(h.name)+'</b><em class="'+(r.isNew?'is-new':'')+'">'+
          (r.isNew?'NEW · 初次相遇':mark("shards")+' 碎片 ×'+r.shards)+
          (r.bonusShards?'<span class="pn-bonus-shards" title="'+escape(hero(r.bonusShards.id).name)+'">'+mark("shards")+
            ' 附赠'+heroShort(r.bonusShards.id)+' ×'+r.bonusShards.amount+'</span>':'')+'</em></div></div>';
      }).join("")+'</div>'+button(weaponPool?"收下":"收下星灵","dismiss")+'</div>';
  }

  const trialIcons = {tower:"castle", boss:"crown", arena:"duel"};
  const chapterNames = ["浮空星港","齿轮云巅"];
  const mapNodes = [[9,60],[29,37],[48,59],[67,28],[89,45]];
  function chapterTitle(chapter) {return '第' + (chapter===1?'一':'二') + '章';}
  function campaign() {
    const s=state();
    return '<section class="pn-page pn-campaign" aria-label="'+(P.trials?"星穹试炼":"航线推图")+'">'+
      header(P.trials?"星穹试炼":titleNames.campaign,resource("ranks","战力",S.Save.power(s))) +
      '<nav class="pn-camp-modes">'+tab("主线航线","mode","campaign",!P.trials)+tab("星穹试炼","mode","trials",P.trials)+'</nav>' + (P.trials?trialPanel():mapPanel())+'</section>';
  }
  function mapPanel() {
    const s=state(), stage=S.D.stages[P.stage-1], stages=S.D.stages.filter(x=>x.chapter===P.chapter);
    const reached=s.cleared;
    const chosen=stage.chapter===P.chapter && stage.id<=reached+1;
    const trail=mapNodes.map(([x,y])=>x+','+y).join(" ");
    return '<div class="pn-map"><div class="pn-map-title"><p>'+chapterTitle(P.chapter)+'</p><h2>'+chapterNames[P.chapter-1]+'</h2></div>' +
      '<div class="pn-chart" aria-label="星轨航线"><svg class="pn-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="'+trail+'" fill="none" stroke="rgba(220,204,160,.8)" stroke-width=".45" stroke-dasharray="1.2 1.2" vector-effect="non-scaling-stroke"/>'+
      '<polyline points="'+trail+'" fill="none" stroke="rgba(238,215,157,.33)" stroke-width=".8"/></svg>' +
      stages.map((v,i)=>{const [x,y]=mapNodes[i], unlocked=v.id<=reached+1;
        return '<button class="pn-route-node'+(v.id===stage.id && unlocked?' on':'')+(!unlocked?' locked':'')+'" style="left:'+x+'%;top:'+y+'%" aria-label="'+v.code+' '+v.name+'" '+act("stage",v.id)+(unlocked?'':' disabled')+'><i>'+mark(unlocked?(v.id<=reached?"check":i===4?"crown":"star"):"lock")+'</i><b>'+v.code+'</b><small>'+v.name+'</small></button>';}).join("") +
      '</div><div class="pn-map-chapters">' + [1,2].map(i=>tab(chapterTitle(i),"chapter",i,P.chapter===i)).join("") + '<span>已通关　'+reached+' / 10</span></div></div>' +
      (chosen?'<article class="pn-intel pn-glass"><p class="pn-section-tag">'+mark("flag")+'战前情报</p><div class="pn-intel-title"><small>'+stage.code+'</small><h2>'+stage.name+'</h2></div><div class="pn-enemy-title"><b>敌方阵容</b><small>推荐战力　'+money(stage.power)+'</small></div><div class="pn-enemies">'+stage.enemies.map((id,i)=>'<div data-hero="'+id+'" title="'+(i<3?'前排':'后排')+' · '+escape(hero(id).name)+'">'+S.ui.frame(id)+'<small>'+escape(hero(id).name.split(" · ")[0])+'</small></div>').join("")+'</div>'+
      '<div class="pn-reward"><small>'+(stage.id<=reached?'首通奖励已领取':'首通奖励')+'</small><span>'+mark("diamond")+money(stage.reward.diamonds)+'</span><span>'+mark("ticket")+stage.reward.tickets+'</span></div>'+button("出征","start-route",stage.id)+'</article>':
      '<article class="pn-intel pn-glass pn-locked-intel">'+mark("lock")+'<h2>航线尚未解锁</h2><p>完成第一章全部 5 关，即可启航齿轮云巅。</p></article>');
  }
  function trialPanel() {
    const s=state(), entries=S.D.trials, tr=entries.find(t=>t.kind===P.trial)||entries[0];
    const status={tower:"已通关 "+s.tower+" / 30 层",boss:"最高伤害 "+money(s.bossBest),arena:"累计胜场 "+s.arenaWins};
    const next=S.D.bossThresholds.find(t=>t>s.bossBest);
    const details={tower:[s.tower>=30?"星穹高塔已登顶":"挑战第 "+(s.tower+1)+" 层","每层首通可领取星钻与共鸣晶核。"],
      boss:[next?"下一档 "+money(next)+" 伤害":"所有伤害档位已达成","按本场总伤害刷新纪录，首次突破档位可领取奖励。"],
      arena:["当前 "+Math.floor(s.arenaWins/3+1)+" 段","挑战六人镜像队伍，累计胜场升段领取唤星券。"]};
    const rewards = {
      tower:[s.tower>=30?'首通奖励已领完':'首通奖励', [['gem','星钻'],['core','共鸣晶核']]],
      boss:next ? ['突破档位奖励',[['gem','星钻'],['core','共鸣晶核']]] : ['挑战奖励',[['coin','星币'],['core','共鸣晶核']]],
      arena:['胜场奖励',[['ticket','唤星券']]]
    };
    const [rewardTitle,items] = rewards[tr.kind];
    return '<div class="pn-trial-selection">'+entries.map(t=>'<button class="pn-trial-card'+(t.kind===tr.kind?' on':'')+'" '+act("trial",t.kind)+' aria-pressed="'+(t.kind===tr.kind)+'">'+
      image(S.art.banner(t.kind),'pn-trial-art')+'<i>'+mark(trialIcons[t.kind])+'</i><div><h2>'+t.name+'</h2><span class="pn-trial-status">'+status[t.kind]+'</span></div>'+mark("arrow")+'</button>').join("")+
      '</div><article class="pn-trial-intel pn-glass"><div class="pn-trial-cover">'+image(S.art.banner(tr.kind),'pn-trial-art')+'<h3>'+tr.name+'</h3></div>'+
      '<div class="pn-trial-brief"><h2>'+details[tr.kind][0]+'</h2><p>'+details[tr.kind][1]+'</p></div>'+
      '<div class="pn-trial-rewards"><small>'+rewardTitle+'</small><div>'+items.map(([key,name])=>'<span>'+image(S.art.item(key))+name+'</span>').join('')+'</div></div>'+
      button("挑战"+tr.name,"start-trial",tr.kind,"crimson",tr.kind==="tower" && s.tower>=30)+'</article>';
  }
  function overlay() {
    switch (P.overlay) {
    case "formation": return formation();
    case "gear": return gearPicker();
    case "weapon-picker": return weaponPicker();
    case "weapon-wish": return weaponCatalog(false);
    case "weapon-redeem": return weaponCatalog(true);
    case "guide": return guide();
    case "draws": return results();
    case "exchange": return exchangeDialog();
    case "rates": return rates();
    default: return "";
    }
  }
  function paint() {
    const prior=document.activeElement?.dataset;
    const focusSelector=prior?.panel ? 'button[data-panel="'+CSS.escape(prior.panel)+'"][data-value="'+CSS.escape(prior.value || '')+'"]' : '';
    const html=P.page==="roster"?roster():P.page==="gacha"?gacha():campaign();
    S.ui.root.innerHTML=html + overlay();
    const dialog=S.ui.root.querySelector('[role="dialog"]');
    if (dialog) S.ui.root.querySelector('.pn-page').inert=true;
    const scope=dialog || S.ui.root;
    const next=focusSelector ? scope.querySelector(focusSelector) : null;
    if (next && !next.disabled) next.focus({preventScroll:true});
    else if (dialog) dialog.querySelector('button:not(:disabled):not([hidden])')?.focus({preventScroll:true});
  }
  function commit(action, success) {
    action();
    S.ui.save();
    if (success) S.ui.toast(success);
  }
  const navigationSounds=new Set(["roster-tab","skill","awake-node","art","hero","filter","pool","guide-pool","mode",
    "chapter","stage","trial","formation"]);
  const upgradeSounds=new Set(["upgrade","star","enhance-all","enhance","weapon-enhance","weapon-redeem-confirm"]);
  function onClick(e) {
    const target=e.target.closest("button[data-panel]");
    if (!target||target.disabled) return;
    const key=target.dataset.panel, v=target.dataset.value, n=Number(v), s=state();
    try {
      if(key==="dismiss")S.sound("back");
      else if(navigationSounds.has(key))S.sound("tab");
      else if(!upgradeSounds.has(key) && key!=="draw" && !(key==="exchange" && P.requestedDraw))S.sound("tap");
      switch (key) {
      case "roster-tab": P.rosterTab=n; break;
      case "skill": P.skill=n; break;
      case "awake-node": P.awaken=n; break;
      case "art": P.view=v; break;
      case "hero": P.hero=v; P.skill=1; break;
      case "filter": {
        P.faction=v;
        const matching=s.owned.find(id=>hero(id).faction===v);
        if (v && matching && hero(P.hero).faction!==v) P.hero=matching;
        break;
      }
      case "upgrade": commit(()=>S.Save.upgrade(s),"全队共鸣等级已提升"); break;
      case "star": commit(()=>S.Save.starUp(s,v),"升星成功"); break;
      case "auto-equip": commit(()=>S.Save.autoEquip(s,v),"已配装当前可用的最强星装"); break;
      case "enhance-all": commit(()=>S.Save.enhanceAll(s,v),"已穿戴星装各强化一级"); break;
      case "gear-slot": P.gearSlot=n; P.overlay="gear"; break;
      case "equip": commit(()=>S.Save.equip(s,P.hero,P.gearSlot,v),"星装已装备"); break;
      case "enhance": commit(()=>S.Save.enhance(s,v),"星装强化成功"); break;
      case "weapon-picker": P.overlay="weapon-picker"; break;
      case "weapon-equip":
        commit(()=>S.Save.equipWeapon(s,P.hero,v),"专武已装备"); P.overlay=""; P.rosterTab=2; break;
      case "weapon-unequip":
        commit(()=>S.Save.equipWeapon(s,P.hero,null),"专武已卸下"); P.overlay=""; break;
      case "weapon-enhance": commit(()=>S.Save.enhanceWeapon(s,v),"专武强化成功"); break;
      case "weapon-summon": S.ui.go("gacha",{pool:"weapon"}); return;
      case "formation": P.formSlot=null; P.overlay="formation"; break;
      case "position":
        if (P.formSlot==null) P.formSlot=n;
        else { if (P.formSlot!==n) commit(()=>S.Save.assign(s,P.formSlot,s.formation[n]),"站位已互换"); P.formSlot=null; }
        break;
      case "bench":
        if (P.formSlot==null) {S.ui.toast("请先选择要替换的阵位");return;}
        commit(()=>S.Save.assign(s,P.formSlot,v),"出战阵容已调整"); P.formSlot=null; break;
      case "pool": P.pool=v; break;
      case "guide": P.overlay="guide"; break;
      case "guide-pool": P.pool=v; P.overlay=""; break;
      case "guide-wish":
        commit(()=>S.Save.setWeaponWish(s,v),"已定轨"+weaponLabel(v)); P.pool="weapon"; P.overlay=""; break;
      case "weapon-wish": P.overlay="weapon-wish"; break;
      case "weapon-wish-set":
        commit(()=>S.Save.setWeaponWish(s,v),"已定轨"+weaponLabel(v)); P.overlay=""; break;
      case "weapon-redeem": P.overlay="weapon-redeem"; break;
      case "weapon-redeem-confirm": {
        const grant=S.Save.redeemWeapon(s,v);
        S.ui.save();
        S.ui.toast(grant.overflow?"满阶专武已转换为星铸余烬":
          grant.isNew?"已兑换"+weaponLabel(v):weaponLabel(v)+"已精炼至 R"+grant.refine);
        break;
      }
      case "rates": P.overlay="rates"; break;
      case "exchange-dialog": P.exchangeCount=n; P.requestedDraw=0; P.overlay="exchange"; break;
      case "exchange":
        commit(()=>S.Save.exchange(s,n),"已兑换 "+n+" 张唤星券"); P.overlay="";
        if (P.requestedDraw) {const count=P.requestedDraw; P.requestedDraw=0; draw(count);}
        break;
      case "draw":
        if (!isWeaponPool() && s.tickets<n) {
          S.sound("tap");P.exchangeCount=n-s.tickets; P.requestedDraw=n; P.overlay="exchange";
        } else draw(n);
        break;
      case "skip":
        finishReveal(true); return;
      case "mode": P.trials=v==="trials"; break;
      case "chapter": P.chapter=n; P.stage=Math.min(n*5,Math.max((n-1)*5+1,s.cleared+1)); break;
      case "stage": P.stage=n; break;
      case "trial": P.trial=v; break;
      case "start-route": S.ui.go("battle",{kind:"campaign",id:n}); return;
      case "start-trial": S.ui.go("battle",{kind:v,id:v==="tower"?s.tower+1:v==="arena"?s.arenaWins+1:1}); return;
      case "dismiss": P.overlay=""; P.requestedDraw=0; break;
      default: return;
      }
      if(upgradeSounds.has(key))S.sound("upgrade");
      paint();
    } catch (err) { S.ui.toast(err.message || "操作未完成"); }
  }
  function draw(count) {
    P.draws=S.Save.draw(state(),P.pool,count); S.ui.save();
    S.sound("summon");
    P.revealed=state().settings.powerSave || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    P.overlay="draws";
  }
  function finishReveal(skipped) {
    const results=S.ui.root.querySelector(".pn-draw-results");
    if(!results || P.revealed)return;
    P.revealed=true;
    if(skipped)results.classList.add("instant");
    const skip=results.querySelector(".pn-skip"), repeat=results.querySelector(".pn-repeat");
    const wasFocused=document.activeElement===skip;
    skip.hidden=true;
    if(repeat)repeat.hidden=false;
    if(wasFocused)(repeat || results.querySelector('[data-panel="dismiss"]')).focus({preventScroll:true});
  }
  function onReveal(event) {
    if(event.animationName==="pn-flip" && event.target.matches(".pn-result-card:last-child"))finishReveal(false);
  }
  function onKey(event) {
    if(event.key==="Escape" && P.overlay) {event.preventDefault();S.sound("back");P.overlay="";P.requestedDraw=0;paint();}
    if(event.key==="Tab" && P.overlay){
      const buttons=S.ui.root.querySelectorAll('[role="dialog"] button:not(:disabled):not([hidden])');
      if(!buttons.length) return;
      const first=buttons[0],last=buttons[buttons.length-1];
      if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
    }
  }
  function destroy() {
    S.ui.root.removeEventListener("click",onClick);
    S.ui.root.removeEventListener("animationend",onReveal);
    document.removeEventListener("keydown",onKey);
    P.overlay=""; P.draws=[];
  }
  function render(page, options = {}) {
    destroy();
    const s=state();
    const pool=poolOrder.includes(options.pool)?options.pool:"standard";
    const overlay=page==="roster" && options.formation?"formation":
      page==="gacha" && options.overlay==="weapon-redeem"?"weapon-redeem":"";
    Object.assign(P, {page,hero:options.hero||s.owned[0],view:"poster",
      rosterTab:Number.isInteger(options.rosterTab) && subviews[options.rosterTab] ? options.rosterTab : 0,
      faction:"",skill:1,awaken:3,formSlot:null,pool,
      stage:Math.min(10,Math.max(1,options.stage||s.cleared+1)),trial:"tower",trials:!!options.trials,
      overlay,requestedDraw:0});
    P.chapter=S.D.stages[P.stage-1].chapter;
    paint();
    S.ui.root.addEventListener("click",onClick);
    S.ui.root.addEventListener("animationend",onReveal);
    document.addEventListener("keydown",onKey);
  }
  S.panels={render,destroy};
})(window.Sky = window.Sky || {});
