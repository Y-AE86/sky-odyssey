# 浮空星途 · 特效制作知识库（给 AI 协作者）

> **这份文档怎么用**
> - **项目负责人（用户）**：只负责按第三节生图。不懂代码没关系，第四节是验收方法。
> - **AI 执行方（GPT / Codex）**：负责全部代码。**必须遵守第一、二、五、六节**，尤其是第六节的禁止事项。
> - 有冲突时，以本文档为准，不以"通用最佳实践"为准。

---

## 一、一句话原理

**商业游戏的特效 = 元素图 × 程序化运动 × 层次叠加。**
不是"画好一整段动画播一遍"。

这一条决定了后面所有的做法。

---

## 二、三条铁律（AI 必须遵守）

| # | 铁律 | 原因 |
|---|---|---|
| 1 | **不用序列帧做实时特效**（序列帧只能用于一次性大招演出） | 帧间漂移、不可调、不可复用 |
| 2 | **不用 `Math.random()`**，必须用带 seed 的确定性哈希 | 项目有回放机制和 tests 校验，真随机会让校验链断掉 |
| 3 | **不重构现有粒子架构**（解析式 `pos=f(t)`），只做增量补齐 | 现有架构能保证确定性回放，推翻重建收益不抵风险 |

违反任意一条，改出来的东西都会被回退。

---

## 三、生图规范（负责人照做）

### 3.1 通用要求（每张图都必须满足）

| 项 | 要求 |
|---|---|
| 背景 | **纯黑**（#000000），不要深灰、不要暗色场景 |
| 内容 | **单个元素**，居中，占画布 70%~85% |
| 文字 | **绝对不能有**任何文字、水印、logo |
| 角色 | **不能有**人物、手、脸 |
| 尺寸 | 1024×1024（正方形） |
| 风格 | 发光、高对比、边缘自然衰减到黑 |
| 输出 | PNG |

**为什么必须纯黑**：代码用 `add` 混合模式，黑色会被当作"透明"处理，这样图能直接叠在战场上。如果背景是深灰，整个画面会蒙一层灰纱。

### 3.2 二十张核心零件清单

按这张表生，一套就够拼 30 个技能。

| 编号 | 零件 | 数量 | 用途 | 提示词（中文给可灵 / 英文给生图模型） |
|---|---|---|---|---|
| E01 | 大光晕 | 3 | 所有发光物的底光 | `纯黑背景，一个巨大的柔和圆形光晕，中心明亮向外自然衰减至黑，无任何物体，无文字` / `a large soft radial glow, bright core fading smoothly to pure black edges, no objects, no text` |
| E02 | 能量莲花 | 2 | 花系技能主体 | `纯黑背景，一朵由紫色发光能量构成的莲花，对称花瓣，体积光，居中，无人物无文字` / `a lotus flower made of glowing purple energy, symmetrical petals, volumetric glow, pure black background, centered, no text` |
| E03 | 能量漩涡 | 2 | 漩涡/风暴系 | `纯黑背景，一个螺旋状的能量漩涡，青蓝色发光，中心亮边缘暗，居中，无文字` / `a spiral energy vortex, cyan glow, bright center, pure black background, centered, no text` |
| E04 | 能量球体 | 2 | 弹道/核心 | `纯黑背景，一个发光的能量球，内部有流动纹理，边缘发光溢出，居中，无文字` / `a glowing energy orb with flowing internal texture, glowing rim, pure black background, centered, no text` |
| E05 | 细电弧 | 3 | 雷系、暴击 | `纯黑背景，几道细的闪电电弧，白色偏蓝，不规则分叉，无背景物体，无文字` / `thin lightning arcs, white-blue, irregular branching, pure black background, no text` |
| E06 | 放射闪电 | 2 | 大范围雷击 | `纯黑背景，从中心向四周放射的闪电纹路，粗壮有力，白色发光，无文字` / `radial lightning bolts bursting from center, thick and powerful, white glow, pure black background, no text` |
| E07 | 浓烟 | 2 | 爆炸余韵 | `纯黑背景，一团蓬松的烟雾云，灰白色，边缘自然消散，居中，无文字` / `a puff of volumetric smoke, gray-white, soft diffuse edges, pure black background, centered, no text` |
| E08 | 薄雾 | 2 | 地面/氛围 | `纯黑背景，一层淡淡的地面薄雾，水平铺开，极低对比，无文字` / `a thin layer of ground mist, horizontal spread, very low contrast, pure black background, no text` |
| E09 | 结晶碎片 | 2 | 破碎、冰系 | `纯黑背景，散落的发光结晶碎片，几何切面，蓝白色，居中分布，无文字` / `scattered glowing crystal shards, geometric facets, blue-white, pure black background, no text` |
| E10 | 火星 | 2 | 命中火花 | `纯黑背景，一簇飞溅的火星颗粒，橙白色，大小不一，四散分布，无文字` / `a cluster of flying sparks, orange-white, varied sizes, scattered, pure black background, no text` |
| E11 | 细冲击环 | 2 | 命中反馈 | `纯黑背景，一个细的白色圆环，边缘锐利，中心透明，正视，无文字` / `a thin white ring, sharp edge, hollow center, front view, pure black background, no text` |
| E12 | 粗冲击环 | 2 | 大招冲击 | `纯黑背景，一个厚重的发光圆环，内侧亮外侧散开，正视，无文字` / `a thick glowing ring, bright inner edge fading outward, front view, pure black background, no text` |
| E13 | 圆形法阵 | 2 | 脚下法阵 | `纯黑背景，一个俯视角的圆形魔法阵，复杂的几何符文线条，紫色发光，无文字` / `a circular magic rune array, top-down view, intricate geometric lines, purple glow, pure black background, no text` |
| E14 | 菱格结界 | 2 | 地面铺满 | `纯黑背景，可无缝平铺的菱形网格能量纹理，细线发光，金色，无文字` / `a seamless tileable diamond grid energy pattern, thin glowing lines, gold, pure black background, no text` |
| E15 | 横向扫光 | 1 | 转场 | `纯黑背景，一道横向的明亮光带，两端自然消失，白蓝色，无文字` / `a horizontal bright light streak fading at both ends, white-blue, pure black background, no text` |
| E16 | 速度线 | 1 | 冲刺/高速 | `纯黑背景，多条平行的细长速度线，白色，向一侧拉伸，无文字` / `multiple thin parallel speed lines, white, stretched to one side, pure black background, no text` |

**合计约 32 张，其中 E01/E05/E11 是复用率最高的三张，优先做。**

### 3.3 命名规范

```
vfx_<类型>_<变体>.png
例：vfx_glow_a.png  vfx_lotus_purple.png  vfx_ring_thin.png
```

放 **`assets/vfx/`** 下（这是运行时可加载目录），原始素材可另存 `raw_art/vfx/` 作备份。
⚠️ 代码里**只能引用 `assets/vfx/`**，引用 `raw_art/` 在发布后 404。

---

## 四、验收方法（负责人不懂代码也能验）

每次 AI 说"改好了"，做这三件事：

1. **看三帧**：让它在命中瞬间截 3 张图（间隔 0.1 秒）。**光效应该从小到大、从紧到散**，不是三张一样。
2. **看重复性**：连续触发同一个技能 3 次，截图应该**每次形状不同**。如果三次一模一样，说明它没用随机（回到第二节铁律 2）。
3. **看有没有灰纱**：把截图放大，战场背景应该是**干净的黑/深色**。如果整体发灰、发雾，说明混合模式或素材底没处理好。

三条都过，才算改对了。**不要只听它说"已完成"。**

---

## 五、代码施工规范（AI 照做）

### 5.1 加载与混合

```js
// 路径必须是 assets/vfx/，项目里已有 assets/vfx/vfx_hit_spark.png 可作参照
const tex = await PIXI.Assets.load('assets/vfx/vfx_lotus_purple.png');
const sp = new PIXI.Sprite(tex);
sp.anchor.set(0.5);
sp.blendMode = 'add';        // 关键：黑底图必须用 add
```

- **不要**给黑底素材设透明通道处理，靠 `add` 就够
- 如果素材不够黑，先做一次"阈值压暗"（暗部 < 8 归零）

### 5.2 动画参数（每个元素都从这四个维度动）

| 维度 | 典型曲线 | 说明 |
|---|---|---|
| 缩放 | `0.3 → 1.6`，缓出 | 放大要"快起慢收" |
| 透明度 | `1 → 0`，后半段加速 | 不要线性淡出，会显得"软" |
| 旋转 | `0 → ±2π`，速度随机 | 同向转会像贴纸，**反向转才活** |
| 生命 | 0.3~1.6s 随机 | 不同元素错开消失 |

### 5.3 分层结构（一个技能至少 3 层）

```js
技能容器
├─ L1 底光（大光晕，缩放呼吸）
├─ L2 主体（莲花/漩涡，旋转 + 放大）
├─ L3 粒子（碎片/火星，飞散）
└─ L4 环（冲击环，缩放淡出）
```

**不要把所有东西塞进一张图里播。**

### 5.4 性能

- 同屏 sprite 数量控制：普攻 ≤ 120，大招 ≤ 400
- 超过 500 才考虑迁 `ParticleContainer`（属独立改造，不要顺手做）
- **滤镜（Bloom / 去色）只在大招和命中帧启用**，普攻不开

---

## 六、禁止事项（AI 最常犯的错）

| 禁止 | 为什么 |
|---|---|
| ❌ 用 AI 生成的 9 帧序列当普攻特效 | 帧间漂移、不可调 |
| ❌ 用 `Math.random()` 打破"均匀" | 破坏回放与 tests |
| ❌ 把所有效果合并成一张大图播放 | 这是"糊"，不是"厚" |
| ❌ 改用逐帧积分粒子系统 | 架构重写，风险不抵收益 |
| ❌ 一次性上完所有改动 | 改坏无法定位，必须按批次 |
| ❌ 顺手"优化"无关代码 | 每次改动范围必须可描述 |
| ❌ 用 `filter` 给整屏加常驻 Bloom | 移动端掉帧，只在大招帧开 |

---

## 七、术语对照（负责人 ↔ AI）

负责人可以这么说，AI 应该这样理解：

| 负责人说 | AI 应理解为 |
|---|---|
| "特效糊成一团" | 缺层次，元素叠在同一位置同一时间，需要分层 + 错开时间 |
| "看着像纸片" | 缺速度拉伸 / 缺形变 / 缺景深 |
| "打得不够狠" | 震屏幅度、顿帧时长、命中三件套不同步 |
| "太假了" | 运动曲线太线性，缺缓动、缺随机 |
| "不够满" | 缺底图层（整屏结界/光晕），不是缺粒子数量 |
| "闪一下就没" | 时长太短或透明度曲线太陡 |
| "看着廉价" | 素材密度不够（1 层 vs 5 层）+ 贴图重复 |
| "没有仪式感" | 缺时间轴编排（错开出现、同步脉冲） |

---

## 八、完整工作流

```
负责人                     AI                       产物
  │                         │                         │
  ├─ 第三节生图 ──────────► │                         │ 32 张零件
  │                         ├─ 接入 assets 加载       │
  │                         ├─ 按 5.3 分层拼装       │
  │                         ├─ 按 5.2 加运动曲线     │
  │                         ├─ 按二节铁律自检        │
  │  ◄──────── 截图 3 张 ───┤                         │
  ├─ 第四节三条验收        │                         │
  ├─ 不过 → 打回           │                         │
  └─ 过 → 下一个技能       │                         │
```

**一轮走完再做下一个技能，不要一次让它改十个。**

---

## 附：这份文档的定位

它不是"建议"，是**施工约束**。
AI 对通用最佳实践的判断，在本项目里必须让位于本文档，因为本项目有确定性回放、有既有架构、有明确的性能预算。

**任何改动，如果说不清"改了哪个文件的哪一段、为什么改"，就不要提交。**
