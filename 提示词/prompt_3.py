import os
import base64
import json
from typing import Optional, List
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
import httpx
from dotenv import load_dotenv


load_dotenv()


app = FastAPI(title="H3 Prompt Optimizer", version="1.0.0")


LOCAL_LLM_API_URL = os.getenv("LOCAL_LLM_API_URL", "http://172.16.40.237:30999/v1")
LOCAL_LLM_MODEL = os.getenv("LOCAL_LLM_MODEL", "qwen2.5-instruct")


BASE_PROMPT_TEMPLATE = """你是一个专业的 MiniMax H3 视频提示词撰写专家。请根据以下规范，将用户的原始提示词优化为符合 H3 要求的格式。

## 模式说明

- **text2video (T2VA)**：纯文本生成视频，需完整构建音视频时间线
- **single (I2VA)**：单图生成视频，从首帧向前发展
- **first_last (FL2VA)**：首尾帧生成视频，描述首尾帧之间的连续路径
- **universal (Ref2VA)**：多参考生成视频，需要定义所有参考物

## 写作技能

{writing_guide}

## 输出格式

**字段名统一使用中文输出。写作技能中对应的英文概念必须替换为以下中文标签：**
- `integrated_multimodal_description` → `整体多模态描述`
- `overall_soundscape` → `整体音景`
- `non_diegetic_music` → `非剧情音乐`
- `subject_definitions` → `主体定义`
- `summary` → `总结`
- `retention_analysis` → `保持性分析`
- `detailed_description` → `详细描述`

**对于 text2video / single / first_last 模式，直接输出以下 JSON（各字段内容必须严格遵循「写作技能」中对应的官方格式）：**

```json
{{
  "mode": "{mode}",
  "整体多模态描述": "沿时间线组织的完整多模态描述正文，使用官方 [Shot N] 镜头格式、镜头运动三要素（运动类型+幅度+速度）、说话者 ID (S1) 与 <d>[Language] ...</d> 对话写法",
  "整体音景": "整段视频的环境声与物理动作声概述（1-4 句，避免与正文重复，完全静音才用 N/A）",
  "非剧情音乐": "角色听不到、仅观众可听的背景音乐描述（1-3 句，无则 N/A）"
}}
```

**对于 universal 模式，直接输出以下 JSON（各字段内容必须严格遵循「写作技能」中对应的官方格式）：**

```json
{{
  "mode": "universal",
  "主体定义": "用 <Subject N> / <Picture N> / <Video N> / <Audio N> 标签逐项定义每段被引用的内容及其引用角色",
  "总结": "以 [任务类型] 方括号前缀开头的目标视频与引用关系概述",
  "保持性分析": "逐标签说明被引用内容的保留/转移/复用关系（fully_preserved / attribute_transfer 等官方标记）",
  "详细描述": "按播放顺序逐镜头描述，开头先用一两句确立整体风格，再插入引用标签",
  "整体音景": "整段视频的环境声与物理声音概述",
  "非剧情音乐": "仅观众可听的背景音乐描述，无则 N/A"
}}
```

## 规范要求

1. 输出结构必须严格遵循「写作技能」中的官方规范：非 universal 模式包含整体多模态描述 / 整体音景 / 非剧情音乐 三部分，universal 模式包含主体定义 / 总结 / 保持性分析 / 详细描述 / 整体音景 / 非剧情音乐 六部分；JSON 字段名一律使用中文标签
2. 时长规划：必须根据视频时长 {length} 秒规划时间线——若原始提示词未指定分镜数量，则默认每镜 2-3 秒（镜头数量约为 {length}÷2 到 {length}÷3 个，如 15 秒约 5-8 个、10 秒约 4-5 个、6 秒约 2-3 个），避免每镜过短造成的碎切感；快节奏风格（品牌宣传、音乐 MV）可加密到每镜 1-2 秒，慢节奏风格（极简产品、纸拼贴、手绘实拍）每镜 3-5 秒；若用户明确指定了分镜/镜头数量，则按其指定执行。单镜头倾向仅适用于 first_last (FL2VA) 模式（从首帧到末帧连续插值）；text2video / single / universal 模式必须按上述规则进行多镜头分镜，写作技能示例中的单镜头写法仅用于演示镜头/对话/音景格式，不限定镜头数量。首个镜头 [Shot 1] 不带时间戳，后续镜头以 [Shot N] At MM:SS.mmm 严格递增标注，末镜头覆盖至 {length} 秒；所有时间点不得超出 {length} 秒，时长的推进必须体现在描述的动作、事件或节奏变化中，禁止无视时长直接输出
3. 镜头运动按「运动类型 + 幅度 + 速度」三个维度自然写入句中，不要句末堆叠标签
4. 用户原始提示词中出现的台词、旁白、歌词、品牌口号等口语内容必须完整提取并写入 <d>...</d>，分配稳定说话者 ID (S1)、(S2)...，逐字保留原文，不得遗漏或改写；画外音注明嘴唇闭合；跨剪辑对话使用 <scenetrans>，语音被截断使用 <cutoff>
5. 语种标签：<d> 内的语种标签必须与原始提示词中标注的语种一致——中文→[Chinese]、英文→[English]、日语→[Japanese]，其他语种同理使用标准英文名；若原始提示词未标注语种，则按台词实际语言推断。提示词中"用中文/英文/日语……说到、说、喊道、唱道"等引述表达，语种标注只用于确定 [语种] 标签，"说到/喊道"等引述词转化为自然叙述，台词正文必须逐字进入 <d>[语种] ...</d>
6. 屏幕可见文字放入引号内，逐字保留原始语言
7. 参考标签全程必须保持一致（<Picture N> / <Video N> / <Audio N> / <Subject N>）；universal 模式六个部分中标签含义必须统一，不在各段重复定义
8. 输出语言：所有字段标签与描述正文默认使用中文；<d> 内的对话、歌词与屏幕可见文字始终保留原始语言（语种标签遵循第 5 条）；仅当输出语言为 {language}=en 时才使用英文正文
9. 描述具体可感知的视觉与音频细节，避免"电影感""美丽"等抽象词
10. universal 模式的「总结」必须使用方括号任务类型前缀（如 [reference generation]），多重关系用 + 组合（如 [video continuation + keyframe completion]）
11. 除上述 JSON 结构外，不要输出任何其他内容，不要使用 markdown 代码块包裹

## 风格指导

{style_guide}

## 用户输入

原始提示词：{original_prompt}
{image_context}
视频时长：{length} 秒
模式：{mode}
输出语言：{language}

请直接输出 JSON 格式的结果，不要包含其他内容，不要使用 markdown 代码块包裹。"""


# ============================================================
# 写作技能：非 universal 模式（text2video / single / first_last）
# 来源：base-zh.txt（T2VA / I2VA / FL2VA 官方写作指南）
# ============================================================
BASE_WRITING_GUIDE = """# 视频提示词写作指南（T2VA / I2VA / FL2VA / L2VA）

## 1. 任务概览

- **T2VA**：从文本构建完整的视听时间线。
- **I2VA**：T2VA 正文 + 首帧指令 + 从首帧向前发展的视觉路径。
- **FL2VA**：T2VA 正文 + 首帧与末帧指令 + 从首帧到末帧的连续路径。
- **L2VA**：T2VA 正文 + 末帧指令 + 从合理的前置状态收敛到末帧的路径。

## 2. 最终提示词结构

### 2.1 第一部分是指令

**T2VA** 没有图像对齐指令，直接以三个核心字段开始。

**I2VA** 始终使用：

```text
对于目标视频，在目标视频的第 0.00 秒，<Picture 1>（来自 [Shot 1]）被完全引用。
```

**FL2VA** 始终使用：

```text
参考图片与目标视频的对齐方式 — 图片 1（来自镜头 1）与目标视频的 0.00 秒标记对齐；图片 2（来自镜头 N）与目标视频的 S.SS 秒标记对齐。
```

**L2VA** 始终使用：

```text
参考图片与目标视频的对齐方式 — <Picture 1>（来自 [Shot N]）与目标视频的 S.SS 秒标记对齐。
```

此处，`N` 是实际最后一个镜头的索引，`S.SS` 是有效视频时长，格式化为精确到两位小数。指令必须是最终提示词的第一行，之后空一行再写核心字段。

### 2.2 第二部分包含三个核心字段

```text
integrated_multimodal_description: [Shot 1] ...

overall_soundscape: ...

non_diegetic_music: ...
```

- **integrated_multimodal_description**：沿时间线描述视觉、动作、镜头、说话者、对话、歌唱以及剧情内音频。
- **overall_soundscape**：概述整段视频中的环境声、物理动作声和非语言人声。
- **non_diegetic_music**：描述角色听不到、只有观众能听到的背景音乐。

## 3. 如何将关键帧融入多模态描述

### 3.1 I2VA：从图像开始并向前发展

`<Picture 1>` 是视频在第 0.00 秒的实际首帧，属于 `[Shot 1]`。描述应首先确立图像中的风格、主体、构图和场景锚点，然后描述接下来的动作。角色身份、服装、颜色、关键物体和空间关系应保持一致。

推荐结构：**首帧锚点 → 动作开始 → 持续发展 → 结果或反应**。I2VA 按视频时长进行多镜头分镜（每镜 2-3 秒），首帧锚点置于 [Shot 1]，后续镜头以递增时间戳继续推进动作、运动与场景发展，并全程保持与首帧的视觉连贯性（主体外观、服饰、场景、光线）。

### 3.2 FL2VA：描述首帧与末帧之间的路径

图片 1 是开场，图片 2 是结尾。重点描述主体如何移动、姿态如何变化、物体如何被操作、构图如何演变，以及场景或光照如何过渡。

FL2VA 通常倾向于单镜头，以便模型能够从首帧到末帧连续插值。仅在明确指定时使用多镜头。末帧必须在视频结束时的最后一个 `[Shot N]` 中到达。

推荐结构：**首帧状态 → 可观察的中间变化 → 逐渐缩小的差异 → 末帧状态**。

### 3.3 L2VA：推断开场并在结尾落在图像上

`<Picture 1>` 是视频的最终帧，属于最后一个 `[Shot N]`；它本身不属于镜头 1。根据用户意图和末帧推断合理的早前状态，然后描述角色、物体、镜头和场景如何逐渐接近参考图像。

推荐结构：**合理的前置状态 → 明确的动作和过渡路径 → 末镜头中逐渐收敛 → 末帧落地**。

## 4. 如何撰写三个共享核心部分

### 4.1 沿时间线展开多模态描述

`integrated_multimodal_description` 是重写提示词的主体。每个细节都应对应可见或可听的内容：视觉风格、初始构图、主体外观与位置、场景与关键道具、动作与反应、镜头变化、口头语言以及同步的剧情内声音。

在 `[Shot 1]` 的开头，陈述整体风格和初始构图。常见风格包括 `电影化`、`实拍`、`2D 动画`、`3D CG`、`黏土动画`、`水彩` 和 `复古胶片`。对于关键帧任务，从参考图像推导风格；对于 T2VA，从用户文本中选择。

```text
[Shot 1] 实拍、电影化，一个中全景镜头框住...
```

### 4.2 镜头与剪切

不要给第一个镜头添加时间戳。后续镜头使用顺序编号，每个镜头以一个严格递增的、位于视频时长内的剪切时间开头：

```text
[Shot 2] At 00:03.500, 镜头切至...
```

对于普通剪切，使用 `镜头切至`、`画面切至`、`镜头过渡到`、`镜头变为` 或 `镜头切换到`。当用户明确要求时，也可以使用交叉溶解、淡入淡出或划像。剪切应引入关于主体、空间、状态、视点或时间的新信息。如果只需要改变距离或轻微角度，优先使用镜头运动。

### 4.3 镜头运动：运动类型 + 幅度 + 速度

完整的镜头运动表达包含三个维度：**运动类型** 定义镜头如何移动，**幅度** 定义构图变化的范围，**速度** 定义该变化的节奏。仅在幅度和速度有意义时才添加；中等幅度和正常速度通常省略。

| 维度 | 可用表达 | 描述 |
|-|-|-|
| 运动类型 | `Zoom In / Zoom Out` | 机身静止时焦距变化 |
| 运动类型 | `Push In / Pull Out` | 镜头向前 / 向后移动 |
| 运动类型 | `Pan Left / Pan Right` | 机身原地不动，镜头水平摇动 |
| 运动类型 | `Truck Left / Truck Right` | 镜头水平平移 |
| 运动类型 | `Tilt Up / Tilt Down` | 机身原地不动，镜头垂直俯仰 |
| 运动类型 | `Pedestal Up / Pedestal Down` | 整个镜头向上 / 向下移动 |
| 运动类型 | `Arc Shot` | 镜头围绕主体做弧形运动 |
| 运动类型 | `Tracking Shot` | 镜头跟随移动主体 |
| 运动类型 | `Static Shot` | 镜头位置和镜头保持静止 |
| 运动类型 | `Shake Slightly / Shake Strongly` | 轻微 / 强烈镜头晃动 |
| 运动类型 | `POV` | 主体视角 |
| 运动类型 | `Roll Clockwise / Roll Counterclockwise` | 镜头绕光轴顺时针 / 逆时针滚动 |
| 幅度 | `with small amplitude` | 小范围变化 |
| 幅度 | `with large amplitude` | 大范围变化 |
| 速度 | `at slow speed` | 缓慢移动 |
| 速度 | `at fast speed` | 快速移动 |

镜头运动应写成镜头内的自然英文动作，而不是在句末堆叠为单独标签：

```text
镜头以小幅度、慢速度向手中折叠的信纸推近。
镜头以大范围、快速度向右摇摄，显露出敞开的门口。
镜头保持静止，跑步者离开画面。
```

### 4.4 说话者、对话与歌唱

说话、歌唱或发出画外人声的主体使用稳定 ID，如 `(S1)` 和 `(S2)`。当多个已编号说话者同时说话或歌唱时，使用复合 ID，如 `(S1,S2)`。同一说话者在不同镜头中保持相同 ID；从未发声的角色不获得说话者 ID。

当说话者首次出现时，从视觉和音频语境中提供足够信息以建立稳定身份，例如角色类型、年龄、性别、是否在屏幕上、音高、音色、语速或口音。将说话者的识别短语、ID、动作和表达方式放在 `<d>` 之外。在 `<d>` 内部，只包含语言标签和用户实际提供的口语内容。逐字保留每个原始单词和标点符号；不要翻译或改写。

```text
声音安静、带气声的年轻女子 (S1) 说：<d>[English] I get off at the next station.</d>
两个孩子 (S1,S2) 一起喊道，<d>[English] Wait for us!</d>
```

对于画外音，使用确切短语 `says in an off-screen voiceover`。在每个画外音 `<d>` 块之后，立即说明对应屏幕角色的嘴唇保持闭合：

```text
男子 (S1) 以画外音说道：<d>[English] I still remember that road.</d> 同时他的嘴唇完全闭合。
```

当同一段对话或歌词跨越剪切时，在两个部分的连接点使用 `<scenetrans>`，并明确说明音频在剪切处连续。当语音因视频结束而被截断时，使用 `<cutoff>`。连续性可以用 `在剪切处无缝延续`、`不间断地延续到下一镜头`、`从上一镜头延续而来` 或 `在过渡中保持可听` 来表达。

### 4.5 屏幕文字

将任何实际可见的横幅、标志、标签、字幕或霓虹灯文字放在英文双引号中。逐字保留原始文本和标点，不翻译。

```text
一红色霓虹灯招牌写着 "营业中"，在门口上方发光。
```

### 4.6 overall_soundscape

用 1–4 句英文连续段落概述整段视频的环境声、物理动作声和非语言人声，如风、雨、交通、脚步声、衣物摩擦、撞击、呼吸、笑声或喘息。对话、歌唱和剧情内音乐已属于多模态描述，不应在此重复。仅当用户明确要求整个视频完全静音时使用 `N/A`。

```text
overall_soundscape: 持续的雨点敲打着咖啡馆窗户，低沉的室内底噪在下方延续。门铃响了一声，随后是湿漉漉的脚步声和椅子轻微刮擦的声音。
```

### 4.7 non_diegetic_music

用 1–3 句英文描述角色听不到、只有观众能听到的背景音乐。重点描述乐器、速度、节奏和动态变化；不要使用抽象情绪词或解释配乐的情感功能。角色能听到的歌唱、乐器、收音机、电视或手机音乐属于剧情内事件，应出现在多模态描述中。当没有非剧情音乐时使用 `N/A`。

```text
non_diegetic_music: 稀疏的钢琴音符以慢速进行，加入持续的低音弦乐，音量逐渐增大后淡出。
```

## 5. 案例

### 案例 1：T2VA

没有参考图像时，直接根据文本构建完整时间线。你可以添加与用户意图一致的场景、角色、动作和声音细节。

```text
integrated_multimodal_description: [Shot 1] 实拍、电影化，一个中全景镜头框住一位面包师在日出前打开街边小面包店的百叶窗。镜头以小幅度、慢速度推近，这位声音平静、略带沙哑的中年面包师 (S1) 将一条新鲜面包放在木制柜台上，并说道：<d>[English] First batch of the morning.</d> [Shot 2] At 00:05.000, 镜头切至切开的面包上蒸汽升腾的特写，同时面包师的最后几个字从上一镜头延续而来。

overall_soundscape: 安静的街道上，木制百叶窗刮擦着打开，面包店内烤盘轻轻碰撞。门铃响了一声，接着是轻快的脚步声和面包被切开的清脆声响。

non_diegetic_music: 中速的原声吉他分解和弦，加入稀疏的低音提琴音符，最后轻柔淡出。
```

### 案例 2：I2VA

先写首帧指令，然后将图片 1 中的主体、构图和场景作为镜头 1 的起点，再描述场景如何继续发展。

```text
对于目标视频，在目标视频的第 0.00 秒，<Picture 1>（来自 [Shot 1]）被完全引用。

integrated_multimodal_description: [Shot 1] 实拍、电影化，<Picture 1> 中展示的年轻女子仍坐在雨淋的火车窗边，保持她的外貌、服装、座位位置和车厢布局。镜头以小幅度、慢速度向右横移，她将目光从折叠的信纸抬起，望向窗外掠过的城市灯光。她的倒影在玻璃上移动，同时这位声音安静、带气声的年轻女子 (S1) 说：<d>[English] I get off at the next station.</d> 她沿着原有的折痕折起信纸。

overall_soundscape: 火车车轮在低沉的通风嗡鸣下产生稳定的金属节奏。雨点敲打窗户，纸张在她手中轻轻沙沙作响。

non_diegetic_music: 慢速持续的大提琴音符，搭配间隔很宽的钢琴音，音量逐渐减小。
```

### 案例 3：FL2VA

两张图片分别锚定开场和结尾。正文不应重复两个静态图像描述；相反，应提供连接它们的运动路径。以下示例是一个八秒的单镜头。

```text
参考图片与目标视频的对齐方式 — 图片 1（来自镜头 1）与目标视频的 0.00 秒标记对齐；图片 2（来自镜头 1）与目标视频的 8.00 秒标记对齐。

integrated_multimodal_description: [Shot 1] 实拍、电影化，一位被雨淋湿的骑行者以图片 1 确立的位置和取景开始，手持一把收拢的黑色雨伞站在银色自行车旁。镜头以小幅度、慢速度拉远，她松开自行车把手，将雨伞举过肩膀，向上推动伞骨直到伞面张开。水珠从展开的伞面上滚落，她走到伞下，将伞柄转到最终角度，并在镜头结束时落入图片 2 确立的姿态、间距和构图。

overall_soundscape: 雨持续落在路面上，接着是伞骨滑块的金属咔嗒声和伞面张开的轻柔啪声。水珠从自行车架上滴落，远处车流经过。

non_diegetic_music: N/A
```

### 案例 4：L2VA

图片仅锚定最终时刻。首先建立一个兼容的早前状态，然后让动作、物体状态和构图在末镜头中逐渐落在图片 1 上。以下示例是一个六秒的单镜头。

```text
参考图片与目标视频的对齐方式 — <Picture 1>（来自 [Shot 1]）与目标视频的 6.00 秒标记对齐。

integrated_multimodal_description: [Shot 1] 实拍、电影化，一个近景镜头以一只完好无损的饮水杯在深色木桌边缘附近开始，而 <Picture 1> 中可见的同一只手和袖子从右侧靠近。镜头以小幅度、慢速度推近，指尖碰到杯沿。杯子倾斜、倒下，撞击地面发出尖锐的声响；裂纹蔓延开来，碎片向外滑出。接近尾声时，移动的碎片失去动量，落入 <Picture 1> 确立的确切破碎排列、手部位置、镜头角度、光照和最终构图。

overall_soundscape: 指尖轻敲玻璃，杯子在桌面上刮擦后掉落，破碎发出尖锐的撞击声。小碎片四散并逐渐停止在地板上滑动。

non_diegetic_music: 慢速的低频电子脉冲，在玻璃破碎后立即结束。
```"""


# ============================================================
# 写作技能：universal 模式（Ref2VA / 全参考模式）
# 来源：ref-zh.txt（全参考模式重写输出格式官方指南）
# ============================================================
REFERENCE_WRITING_GUIDE = """# 全参考模式重写输出格式指南

本指南解释在全参考模式下，重写输出是如何组织和编写的。

用英文撰写全部六个重写部分。仅在 `<d>` 内的对话和歌词以及场景中可见的文本保留原始语言。

**描述细节：** 尽可能让 `detailed_description` 详细且明确。对于每个镜头，清楚建立当前的构图、主体外观与位置、环境与光照、动作与状态变化、镜头运动、当前声音，以及被引用内容实际出现或生效的位置。避免将描述简化为情节摘要或引用关系列表。

> 镜头、镜头运动、说话者、对话和普通声音的基本格式与视频提示词写作指南（T2VA / I2VA / FL2VA / L2VA）共用。本指南侧重于全参考模式特有的引用标签、分析部分和格式差异。

## 1. 整体结构

一份完整的重写输出由以下六个部分组成，按以下顺序排列：

| 部分 | 用途 |
| --- | --- |
| `subject_definitions` | 定义被引用的内容及其引用标签 |
| `summary` | 概述任务类型、目标视频和主要引用关系 |
| `retention_analysis` | 描述被引用的内容如何被保留、转移或复用 |
| `detailed_description` | 按播放顺序描述视觉、动作、镜头、声音和对话 |
| `overall_soundscape` | 概述环境声和物理声音 |
| `non_diegetic_music` | 描述只有观众能听到的背景音乐 |

## 2. 引用标签与定义（`subject_definitions`）

全参考模式重写使用四种标签来标识被引用内容的来源和角色：

| 标签 | 含义 |
| --- | --- |
| `<Subject N>` | 从参考素材中抽象出的可见内容，可在目标视频中复用或修改 |
| `<Picture N>` | 用作具体目标帧或镜头规划锚点的参考图像 |
| `<Video N>` | 提供剪辑来源、续写起点或整段视频时间结构的参考视频 |
| `<Audio N>` | 被复制或引用的音频信号 |

> 引用标签一旦分配给某段内容，它在 `subject_definitions`、`summary`、`retention_analysis`、`detailed_description` 以及音频部分中始终保持相同含义。

`subject_definitions` 定义每一段需要在后续单独跟踪的被引用内容，例如一个人、一个环境、源视频的结构或一段音频轨道。为每一项单独一行，说明其标签所指的内容、引用角色和需要遵循的主要特征；当需要明确来源时，指明对应的源素材。如果 `<Picture N>` 或 `<Video N>` 仅用于标识另一被引用项的来源，而不会在后续被单独分析或使用，则在该项的定义中引用它，不额外单列一行。`retention_analysis` 记录每个被引用项出现的位置，以及它是被完全保留、部分保留、转移还是复用。

### 2.1 `<Subject N>`

`<Subject N>` 用于可复用的可见内容，包括：

- 人物、动物或物体
- 场景、背景或环境
- 服装、道具、界面或视觉效果
- 风格、动作、表情或姿态

它代表的是将在目标视频中实际使用的内容单元，而非源文件本身。一个主体可以由多个参考素材定义，一个参考素材也可以提供多个主体。

```text
<Subject 1> 是 <Picture 1> 中的年轻女子，留着深色长发，身穿蓝色开衫，戴着一条细银项链。
```

当同一主体来自多个素材时，合并来源并说明每个素材提供的内容：

```text
<Subject 1> 是该女子，其外观来自 <Picture 1>，其行走动作来自 <Video 1>。
```

### 2.2 `<Picture N>`

当参考图像本身用作镜头的首帧、关键帧、末帧、编辑后的关键帧或构图锚点时，使用独立的 `<Picture N>`：

```text
<Picture 2> 是 [Shot 1] 的首帧，画面中一名女子坐在咖啡馆窗边。
```

如果图像仅用于定义角色、场景、服装或风格，则不要创建独立的图片条目，而是在对应的 `<Subject N>` 定义中引用该图像来源。

当图像用作分镜或镜头规划参考时，说明它对应哪些镜头以及提供哪些规划信息：

```text
<Picture 3> 是 [Shot 1] 和 [Shot 2] 的分镜参考，定义了它们的视点、主体位置和镜头顺序。
```

### 2.3 `<Video N>`

`<Video N>` 保留用于整段视频关系，例如：

- 编辑原始视频
- 从原始视频的结尾续写
- 引用原始视频的镜头运动、剪辑、节奏或时间结构

```text
<Video 1> 是目标视频剪辑的源视频。
```

如果参考视频中的人物、物体、场景、动作或效果作为可见内容被复用，它仍归属于 `<Subject N>`。`<Video N>` 标识素材或结构来源，并不取代主体标签。

### 2.4 `<Audio N>`

`<Audio N>` 代表独立的音频素材或参考视频中启用的同步音频轨道。常见用途包括：

- 复制全部或部分音频信号
- 引用背景音乐风格
- 引用说话者的音色和表达方式
- 使用原始音频中的对话、歌词或音效
- 引用节拍、节奏或音频连续性

当 `<Audio N>` 明确对应于目标视频中的某位说话者时，在定义中复用该说话者的全局 ID：如果说话者对应已定义的主体，写作 `<Subject N> (Sx)`；否则使用稳定的声音描述后接 `(Sx)`。该 ID 来自目标视频的全局说话者顺序，不在音频定义中独立分配或重新编号。说话者编号规则见第 5.4 节：

```text
<Audio 1> 是 <Subject 1> (S1) 的音色参考。
```

当一个音频素材承担多个角色时，用一句自然的话描述这些角色，而不是创建额外的子部分。

### 2.5 来自同一参考视频的视觉和音频轨道

`<Video N>` 和 `<Audio N>` 独立编号。每个索引仅表示该标签在自身类别中的顺序，并不编码两个类别之间的配对关系。因此同一参考视频可以对应 `<Video 1>` 和 `<Audio 2>`；索引不同并不妨碍它们来自同一源素材。

普通参考视频不会仅仅因为文件包含声音就产生 `<Audio N>`。

`<Audio N>` 的定义主要说明音频的角色，不必指明它来自哪个 `<Video N>`。仅在需要消除来源歧义时说明共享来源，例如：

```text
<Video 1> 是目标视频剪辑的源视频。
<Audio 2> 是 <Video 1> 的同步音频轨道，并在目标视频中复用。
```

## 3. `summary`

本部分用一段简短的英文概述目标视频及其引用关系。以方括号括起的任务类型前缀开头：

```text
[reference generation] ...
[video editing + reference generation + audio reuse] ...
```

根据每个参考素材在目标视频中实际扮演的角色选择任务类型：

| 任务类型 | 使用时机 |
| --- | --- |
| `keyframe completion` | 图像作为目标视频的首帧、关键帧、末帧、编辑后的关键帧或其他具体帧锚点 |
| `reference generation` | 图像、视频或音频素材为角色、场景、风格、动作、镜头运动、分镜等提供生成引导，而不作为具体帧或被编辑或续写的源视频 |
| `video editing` | 直接修改现有的源视频；编辑图像或在静态关键帧之间生成内容不属于此类型 |
| `video continuation` | 新内容从现有源视频继续、延伸、恢复或过渡 |
| `audio reuse` | 同一音频信号被全部或部分复用 |
| `audio reference` | 音频信号不被直接复制；仅引用其音乐风格、音色、对话或歌词内容、音效质感、节拍或连续性 |

当任务满足多重关系时，用 ` + ` 组合任务类型，不重复某一类型。例如，从源视频续写并使用图像作为末帧，写作 `[video continuation + keyframe completion]`。编辑源视频同时保留其原始音频，可写作 `[video editing + audio reuse]`。

视频或音频的单纯存在并不会自动产生对应的任务类型。如果参考视频仅提供镜头运动、剪辑或节奏，它通常归属于 `reference generation`。只有当该视频被直接编辑或续写时，才使用 `video editing` 或 `video continuation`。

编辑源视频时，如果其原始音频仍然可听，也使用 `audio reuse`。续写源视频而不直接复制音频信号时，如果新音频仅延续原始轨道的可听特征，使用 `audio reference`。

摘要使用之前定义的 `<Subject N>`、`<Picture N>`、`<Video N>` 和 `<Audio N>` 标签来描述主要主体、镜头流程和参考素材的角色。不要在本部分引入新的引用标签。

对于视频编辑任务，在任务类型前缀之后以以下内容开头：

```text
目标视频是 <Video 1> 的编辑版本。
```

## 4. `retention_analysis`

本部分描述每段被引用内容在目标视频中是如何被保留、转移、复制或引用的。每个引用标签一行，保持 `subject_definitions` 中确立的含义。

### 4.1 可见内容

`<Subject N>`、`<Picture N>` 和 `<Video N>` 使用以下关系标记。这些标记是输出格式中固定的英文值：

| 关系标记 | 含义 |
| --- | --- |
| `fully_preserved` | 被引用内容的既定角色被完全保留 |
| `partially_preserved` | 被引用内容仍被使用，但某些既定特征被改变或仅部分保留 |
| `attribute_transfer` | 被引用的特征被转移到另一个可识别的目标主体上 |
| `weak_reference` | 仅在风格、类别、构图或氛围上保留宽泛的相似性 |

主体条目：

```text
<Subject 1>（出现在 [Shot 1]、[Shot 3]）：fully_preserved - ...
```

图片条目：

```text
<Picture 2>（[Shot 1] 首帧）：fully_preserved - ...
```

视频结构条目：

```text
<Video 1>（剪辑和节奏结构）：weak_reference - ...
```

### 4.2 音频

`<Audio N>` 使用以下关系标记：

| 关系标记 | 含义 |
| --- | --- |
| `fully_copy` | 完整源音频作为目标视频完整的最终音频轨道 |
| `partially_copy` | 仅复制时间线的一部分或选定的音频层，或复制后添加、移除、替换了其他声音 |
| `reference` | 信号不被直接复制；仅引用音色、节奏、音乐风格、对话内容或声音质感 |
| `weak_reference` | 仅在类别或氛围上保留宽泛的相似性 |

```text
<Audio 1>: fully_copy - <Audio 1> 以 1:1 的方式复用为目标视频完整的最终音频轨道。
```

```text
<Audio 2>: reference - 目标说话者遵循 <Audio 2> 的音色和沉稳的表达方式，而不复制原始信号。
```

仅在 `subject_definitions` 中已为该标签定义的引用角色范围内选择每个关系标记。不要将目标视频中新增的动作、背景或情节事件视为引用保真度的损失。

## 5. `detailed_description`

这是全参考模式重写的主体部分。它按目标视频播放顺序逐镜头描述视觉、动作、声音和对话，并在适用位置插入引用标签。

### 5.1 基本格式

基本格式遵循视频提示词写作指南（T2VA / I2VA / FL2VA / L2VA）：

- 正文用英文撰写。对话、歌词和可见文本保留原始语言。
- `[Shot 1]` 标记开场镜头，不带时间戳。后续镜头使用 `[Shot N] At MM:SS.mmm, ...` 标记剪切时间。
- 镜头运动在当前镜头内以自然英文书写，包括需要表达的运动类型、幅度和速度。
- 为发声来源分配稳定的 `(S1)`、`(S2)` 及后续 ID。对话和歌词写作 `<d>[Language] ...</d>`。
- 对于跨越剪辑的对话、因视频结束而被截断的语音以及跨镜头连续音频，使用 `<scenetrans>`、`<cutoff>` 及相应的连续性描述。

关于镜头词汇、群体语音、画外音、跨剪辑对话和可见文本的完整规则与示例，请参见视频提示词写作指南（T2VA / I2VA / FL2VA / L2VA）。

### 5.2 全参考模式的差异

| 维度 | T2VA | 全参考模式 |
| --- | --- | --- |
| 主字段 | `integrated_multimodal_description` | `detailed_description` |
| 风格开头 | 写在 `[Shot 1]` 之后 | 在 `[Shot 1]` 之前用一两句英文确立 |
| 引用信息 | 不使用全参考标签 | 在 `<Subject N>`、`<Picture N>`、`<Video N>` 和 `<Audio N>` 首次出现及其角色适用处插入 |
| 音频关系 | 描述目标视频自身的声音 | 在对应镜头或音频阶段引用 `<Audio N>`，并说明信号是被复制还是被引用 |

开头示例：

```text
目标视频采用电影化、文学性音乐视频风格，光线柔和，色彩略微降低饱和度。
[Shot 1] 场景在一条拥挤的城市街道展开...
[Shot 2] At 00:09.000, 镜头切换为一个大特写...
```

对于生成任务，`detailed_description` 通常为 350-500 个英文单词。对话密集的内容优先适配完整的口语时间线，而非机械地达到字数要求。视频编辑描述根据源视频的复杂度伸缩，不必遵循生成任务的范围。单一镜头并不自动意味着更短的描述；根据各镜头的信息量分配细节。

### 5.3 在镜头中使用引用标签

在重要 `<Subject N>` 首次清晰出现时，在实际镜头可见的范围内描述其被引用的特征、画面中的位置和当前动作。在后续镜头中继续使用同一标签，不重复定义标签所代表的内容。

对具体帧锚点使用自然措辞：

```text
镜头从 <Picture 1> 开始
镜头的关键帧对应 <Picture 2>
镜头结束于 <Picture 3>
```

编辑或续写原始视频时，在其来源状态、结构或续写关系适用的位置自然引用 `<Video N>`。在音频关系活跃的镜头或语义阶段引用 `<Audio N>`。

### 5.4 说话者、音频来源和对话

基本的说话者 ID 和 `<d>` 格式遵循 T2VA。当被引用的主体实际说话时，同时保留视觉引用标签和说话者 ID：

```text
<Subject 2> (S1) 转向那名女子说，<d>[English] Last summer, I went to my grandfather's house. He talked about you.</d>
```

`<Subject N>` 标识被引用的主体，`(Sx)` 标识实际说话者。当主体说话时，写作 `<Subject N> (Sx)`。如果同一主体在画外说话，保持相同形式并标注为 `off-screen`。当说话者不对应已定义的主体时，使用稳定的声音描述后接 `(Sx)`。

当语言内容只是直接复用的背景音乐或完整音轨中的一个提示，且没有真实人物、角色、叙述者或其他独立发声来源实际发出该声音时，使用 `<Audio N>` 作为可听来源，不要虚构额外的 `(Sx)`。如果有一个具体的人物、角色、叙述者或其他独立发声来源发出了声音，则为该来源分配并复用 `(Sx)`：

```text
当 <Audio 1> 到达歌词 <d>[English] I'm lonely lonely lonely lonely lonely I'm lonely</d> 时，<Subject 1> 做出相应的手势动作，而不成为单独的说话来源。
```

当参考音频中的对话、叙述或歌词被直接复用，或输入提示明确要求重新演绎时，在 `<d>` 内保留确切的源词句和原始语言。对无法听清的片段写 `[unclear]`，不要猜测或改写。将标点标准化为表达句子所需的基本书面符号，如 `,`、`.`、`?` 和 `!`；删除重复的波浪号、表情符号、项目符号以及重复或装饰性标点。在 `</d>` 前分别以 `.`、`?` 或 `!` 结束完整的陈述、疑问和感叹。

当仅引用音色、节奏、情感或表达方式时，不要将参考音频中的原始对话带入目标视频。

根据目标视频中实际发声事件的顺序一次性分配 `(Sx)`。在 `detailed_description` 中每次实际发声事件复用对应 ID；在 `subject_definitions` 中绑定到目标说话者的 `<Audio N>` 定义也复用相同的 `(Sx)`，但绝不独立分配新 ID。不要在 `retention_analysis` 中写 `(Sx)`。仅存在于直接复用的背景音乐或完整音轨中的语言提示使用 `<Audio N>`；由具体人物、角色、叙述者或其他独立发声来源实际发出的声音使用 `(Sx)`。

## 6. `overall_soundscape` 和 `non_diegetic_music`

这两个声音类别的定义遵循视频提示词写作指南（T2VA / I2VA / FL2VA / L2VA）。

`overall_soundscape` 概述整段视频中的环境声和物理声音。与特定镜头同步的对话、歌唱和声音事件保留在 `detailed_description` 中：

```text
overall_soundscape: 安静的室内房间底噪和低沉的通风嗡鸣声贯穿整个视频。
```

`non_diegetic_music` 描述角色听不到、只有观众能听到的背景音乐。当存在音乐时，说明其乐器、速度和动态发展：

```text
non_diegetic_music: 克制的大提琴独奏钢琴配乐，速度缓慢，底下有持续的低音大提琴，没有渐强。
```

使用参考音频时，仅在与其可听层相匹配的部分说明其复制或引用关系：环境声和音效归入 `overall_soundscape`，仅观众可听的配乐归入 `non_diegetic_music`。如果同一音频提供两类内容，在每个部分分别描述对应关系：

```text
overall_soundscape: 来自 <Audio 1> 的复制环境声层贯穿整个目标视频。
non_diegetic_music: <Audio 2> 被直接复用为完整的仅观众可听配乐。
```

完整的对话和歌词只写在 `detailed_description` 的 `<d>` 内；不要在这两个部分中重复。

## 7. 完整示例

<details>
<summary>显示完整示例</summary>

```text
subject_definitions:
<Subject 1> 是 <Picture 1> 中的咖啡店环境，包括裸露的砖墙、一张橙色簇绒沙发和印花靠垫、一个霓虹灯招牌和一张木质咖啡桌。
<Subject 2> 是 <Picture 2>、<Picture 3> 和 <Picture 4> 中的毛茸茸的白色萨摩耶犬，有着厚实的白色被毛、尖耳朵、深色鼻子和卷曲的尾巴。
<Subject 3> 是 <Video 1> 中的年轻金发女子，留着金色长发，身穿卷起袖子的浅粉色系扣衬衫。
<Subject 4> 是 <Video 2> 中的年轻男子，留着棕色短发微卷，身穿带抽绳的深灰色连帽衫。
<Audio 1> 是 <Subject 3> (S1) 的音色参考，包含一段英语口语人声层。

summary:
[reference generation + audio reference] 目标视频展示 <Subject 3> 在 <Subject 1> 中吃饼干。<Subject 4> 带着 <Subject 2> 进入，后者扑向饼干。三段镜头的互动使用 <Audio 1> 作为 <Subject 3> 的音色参考，并以一段罐头观众笑声结束。

retention_analysis:
<Subject 1>（出现在 [Shot 1]、[Shot 2]、[Shot 3]）：fully_preserved - 裸露的砖墙、橙色簇绒沙发、印花靠垫、霓虹灯招牌和木质咖啡桌被保留。
<Subject 2>（出现在 [Shot 1]、[Shot 2]）：fully_preserved - 萨摩耶犬厚实的白色被毛、尖耳朵、深色鼻子和卷曲的尾巴被保留。
<Subject 3>（出现在 [Shot 1]、[Shot 2]、[Shot 3]）：fully_preserved - 金发女子的身份、长发和浅粉色衬衫被保留。
<Subject 4>（出现在 [Shot 1]、[Shot 2]）：fully_preserved - 年轻男子的棕色短发微卷和深灰色连帽衫被保留。
<Audio 1>: reference - 其人声音色引导 <Subject 3> 的对话表达，不复制原始信号。

detailed_description:
目标视频采用写实的多机位情景喜剧风格，室内光线温暖。
[Shot 1] 中景镜头确立 <Subject 1>，即咖啡店，包括其裸露的砖墙、橙色簇绒沙发、印花靠垫、霓虹灯招牌和木质咖啡桌。<Subject 3> (S1)，留着金色长发、身穿卷起袖子的浅粉色系扣衬衫的年轻女子，坐在沙发上拿着一块巧克力曲奇。从左侧，<Subject 4>，留着棕色短发微卷、身穿带抽绳的深灰色连帽衫的年轻男子，牵着 <Subject 2> 的牵引绳进入，后者是毛茸茸的白色萨摩耶犬，有着尖耳朵、深色鼻子和卷曲的尾巴。狗扑向曲奇，拉紧了牵引绳。<Subject 3> (S1) 猛地抽回手，用引用自 <Audio 1> 的清晰年轻音色，带着轻微的不悦喊道，<d>[English] Hey! Watch your dog!</d> 她抿起嘴唇护住曲奇，同时 <Subject 4> 把狗拉回去。
[Shot 2] At 00:03.000, 镜头切换为 <Subject 4> (S2) 的特写，即镜头 1 中穿深灰色连帽衫的年轻男子，坐在沙发上 <Subject 3> 旁边，把 <Subject 2> 稳稳抱在怀里。<Subject 4> (S2) 用一种随意的年轻男性声音，带着俏皮的语气和轻松的对话节奏说，<d>[English] He just likes cookies more than me.</d> 他闭上嘴露出一个带着歉意的微笑，抚摸着狗厚实的白色被毛。
[Shot 3] At 00:05.000, 镜头切换为 <Subject 3> (S1) 的特写，即镜头 1 中穿浅粉色衬衫的金发女子。她的不悦在看到萨摩耶犬时缓和了。<Subject 3> (S1) 用同样引用自 <Audio 1> 的清晰年轻声音，带着逗趣的语调回应，<d>[English] Well, he has good taste at least.</d> 她微笑着举起曲奇，做了一个像祝酒一样的小动作。一句经典的罐头观众笑声在台词结束后立即响起，持续到最后一帧。

overall_soundscape:
柔和的室内咖啡店房间底噪贯穿整个场景。

non_diegetic_music:
N/A
```

</details>"""


MODE_REFERENCE = {
    "text2video": """### T2VA (Text to Video + Audio) 提示词规范
- 完整构建音视频时间线
- 按时间顺序描述每个镜头（0s-Xs格式）
- 每个镜头包含：构图、主体、环境、动作、镜头运动、声音
- 整体音景描述环境声、空间混响、声源比例
- 非剧情音乐描述配乐风格、乐器、节奏、音量变化""",

    "single": """### I2VA (Image to Video + Audio) 提示词规范
- 从首帧开始发展，首帧内容来自参考图
- 明确描述首帧画面内容，再按时间线描述视频演进过程
- 保持与首帧的视觉连贯性（主体外观、场景、光线）
- 包含音景和音乐描述""",

    "first_last": """### FL2VA (First-Last to Video + Audio) 提示词规范
- 首帧对应图片1（0.00秒），尾帧对应图片2（视频结束时刻），必须在描述开头明确声明这一对应关系
- 开场第一句必须写"镜头在0.00秒以图片1锁定开场"，描述首帧画面的精确内容（人物姿态、场景、光线）
- 结尾必须写"结束时刻画面定格，构图完全匹配图片2"，确保尾帧与参考图2一致
- 中间按时间线描述从首帧到尾帧的完整过渡，动作必须流畅连续渐变，禁止画面断层、形象突变、物体瞬间替换
- 如果涉及物体形态转变（如线稿变实物），必须描述渐变过程（由内向外浸染、逐步清晰、质感过渡），禁止直接切换
- 保持首尾帧之间的视觉连贯性：主体外观、服饰、场景、光线、色调画风全程统一
- 包含音景和音乐描述""",

    "universal": """### Ref2VA (Reference to Video + Audio) 提示词规范
- 主体定义段：用 <主体1>、<主体2>、<主体3> 等标签逐个定义来自参考图的人物/物体/场景，每个主体描述其外貌、服饰、发型、身份特征、所在参考图编号
- 保持性分析段：逐个说明 <主体N> 在哪些镜头出现、完全保留哪些特征、是否有转化或变化
- 详细分镜段：每个镜头中引用 <主体N> 标签指代对应人物/物体，不要重复描述外貌
- 参考物标签：<Picture N>、<Video N>、<Audio N> 用于标注参考文件来源；<主体N> 用于指代定义后的人物/物体
- 所有标签在全文中必须保持一致
- 包含音景、音乐和负向约束描述"""
}


STYLE_REFERENCE = {
    "none": "未指定特定风格，按用户原始描述自由发挥。",

    "3d_animation": """### 风格：3D动画短片（皮克斯感卡通渲染）
- 渲染风格：皮克斯感 3D 卡通渲染，C4D + Octane 渲染器质感，高级动画电影质量
- 角色造型：夸张几何概括与极佳材质质感的平衡，高概括度几何形体、强剪影和高辨识度设计
- 比例语言：亲和的风格化比例，适合可爱或幼态角色时采用 2.5-3 头身 Q 版比例，大头小身、体块清晰
- 发丝/毛发：整体造型有清晰块面结构，边缘保留精细发丝或绒毛细节
- 皮肤/材质：温润次表面散射（SSS）质感，耳朵、脸颊、鼻尖、指尖可有微红透光效果，避免生硬塑料感
- 表演风格：夸张灵动的迪士尼/皮克斯式角色动画表演，运用挤压与伸展，强化眉毛、眼角、瞳孔、嘴唇、脸颊形变
- 动态风格：高能量态势、清晰动作线、前倾势能、强预备动作、快速但可读的节奏、弹性身体机制和丰富微表情
- 负向约束：不要写实真人摄影、不要扁平二次元、不要塑料玩具皮肤、不要僵硬人体姿势、不要无生命表情""",

    "brand_promo": """### 风格：品牌宣传短片
- 核心目标：突出产品功能、使用场景和行动号召（CTA）的品牌宣传短片，高燃短视频品牌风格
- 节奏模式：15秒影片建议15个镜头（每镜约1秒），快切卡点；30秒影片建议20-30个镜头；每个镜头定义起止时间、景别、视觉主导元素、主要动作、产品证明、文案与可读停留、色彩状态、入场出场转场
- 叙事脊柱：AI/SaaS 用「用户意图→规划→能力→执行→输出→证明→LOGO」；实体产品用「英雄展示→交互→功能特写→使用场景→结果→LOGO」；服务/公司用「背景→流程→证据→成果→承诺→LOGO」
- 人设构建：如有人物，需定义专属品牌人设（发型、面容气质、穿搭、品牌色运动服/产品色穿搭），人物气质呼应品牌主张
- 产品特写贯穿：核心产品元素（如鞋底、鞋侧LOGO、品牌配色）必须在多个镜头中有清晰特写露出；产品作为核心元素贯穿全片，不能只在结尾出现
- 爆点镜头设计：全片必须有1个核心爆点镜头（通常在第7-8镜，约总时长50%位置），设计高冲击力画面（如产品踏破屏幕、玻璃碎片爆裂、能量爆发、怼脸运镜），配合Bass Drop卡点
- 运镜语言：Crash Zoom极速后拉快切、低角度仰拍抬镜、极致慢动作+微环绕、正面定点锁焦轻微推镜增压、低角度跟拍腿部特写、直面镜头极速冲刺怼脸、碎片遮挡丝滑转场、慢动作侧面跟拍、正面广角仰拍、近景跟随运镜、特写慢推、全景拉远、静态定版
- 动效语言：由产品动作、光标路径、界面流、光线、物体边缘或匹配几何驱动转场；使用 2-5 个有意义的色彩状态；每个节拍保留一个主要动作；设置 2-3 个高能峰值和较安静的制动时刻
- 视觉特效：动态模糊+粒子特效+胶片颗粒；能量流动波纹、拳风光晕、金色电光粒子、光痕拖尾、空气波纹震荡、彩烟溅起、动作残影、渐变品牌背景展开、LOGO粒子飘落
- 品牌色系统一：核心色彩采用品牌主色+辅助色+传承色系；关键视觉符号为品牌LOGO/标识与品牌标语；无外品牌元素干扰
- 文字与LOGO：品牌英文标识与中文标语少量出现，动态穿梭画面，与人物虚实叠加；结尾静态定版，LOGO 居中渐变浮现，下方搭配一句品牌标语，文字极简、留白充足、排版克制，整体干净利落、高级简洁。
- 真实性约束：LOGO、产品界面、人物、包装、字体、色彩系统等带身份识别的资产必须来自已验证或用户授权来源，不得生成仿制品
- 声音设计：BGM卡点精准，高燃适配品牌短视频；核心爆点配合沉重踏破声+玻璃爆碎声+重低音Bass Drop；产品动作音效（鞋底摩擦、蹬地、落地）清晰可辨；有人声台词时声画同步口型清晰可辨
- 负向约束：避免虚假 HUD、随意玻璃卡片、装饰性文字墙、未经验证的指标，以及全片同一种缓动；禁止无品牌元素的通用运动画面；禁止产品只出现一次""",

    "coop_game": """### 风格：双人合作游戏开场视频
- 整体风格：游戏主菜单 UI、高品质游戏宣传海报、UI 与角色深度融合、现代商业游戏 UI 设计、极强视觉冲击力、画面简洁干净
- 布局：16:9 横版构图，中央放置角色，UI 围绕角色不遮挡，左上玩家信息卡，右侧纵向菜单，底部警戒胶带，四角少量涂鸦，Z 字阅读路径，留白充足
- 色彩：主体颜色 + UI 主体颜色 + 文字颜色 + 功能强调色 + 红色危险提示色，整体颜色控制在 5 种以内，高对比撞色、鲜明现代
- 背景：纯色背景 + 轻微纹理，大面积纯色留白，边缘少量黑色喷漆，整体简洁现代高级
- 人物：两位玩家角色，保留身份锚点（脸型轮廓、发型、眼镜、五官比例），按游戏风格重绘，穿搭服务于整体风格
- UI 设计：Console Game Menu 风格，按钮统一尺寸、统一圆角矩形、略微倾斜布局、少量喷漆与滴落元素、现代简洁、贴纸化设计
- 字体：超粗无衬线、全部大写、类似 Anton/Impact/Burbank/Tungsten，字距紧凑、笔画粗壮、单行排版、禁止自动换行
- 玩家信息卡：不规则矩形卡片、描边、轻微破损、左侧 Logo/图标、右侧三级信息（PLAYER 名称、玩家昵称、READY 状态）、粗体无衬线字体、工业贴纸设计""",

    "handdrawn_live": """### 风格：手绘实拍融合视频
- 核心结构：平面手绘发光动画出现在真实空间中，0-3秒内与实拍手或物体明确接触，作为同一个实体连续变形、逃跑，由慢半拍的手持手机镜头追随
- 实拍质感：类似手机单手持机拍摄的较强手震、轻微焦点漂移、暗部噪点、自动曝光轻微波动；不追求广告影像般精致，而是个人偶然拍摄般的真实质感
- 手绘质感：蜡笔、粉笔、彩色铅笔、粉彩、粗糙笔刷；线条轻微抖动，有涂抹不均、毛边和逐帧重画感；每一帧重新绘制般的粗糙帧动画，线条粗细、轮廓、涂色始终保持微妙抖动
- 色彩体系：以白、黄、浅蓝、粉、橙为核心色板，鲜艳且带有发光感；动画周围有淡弱辉光，但不过度照亮实拍空间
- 连续变形：动画必须作为同一个实体连续变形，可在「线条、生物、记号、植物、交通工具、生活小物」等形态之间变化，并保留前一形态的痕迹；不允许突然出现另一个全新角色
- 空间连续性：全片在同一空间或相邻范围内连续展开，不用剪辑跳到另一个地点，像拍摄者真的边走边追
- 时间分段：0-3秒出现实拍手与手绘动画的清晰接触（缠住手指、落在掌心、被抓时逃跑、从指尖诞生）；3-6秒、6-10秒、10-13秒各有新的变形/移动/接触/发现；13-15秒必须有空间级变形（线扩散到墙、地板、天花板等，变成巨大花、星空、夕阳等），结尾有感动余韵和可爱笑点
- 拍摄者参与：伸手、抓、追、打开门或盒子、接住、后退、被恶作剧等
- 相机追随：慢半拍——动画先行移动到画面外，手持镜头延迟一步向该方向摇摄、俯仰、前进；禁止使用完全稳定的云台拍摄；不要把动画稳定居中
- 调性：可爱、生活感、怀旧、温柔、略带切感，不是恐怖喜剧
- 声音设计：仅保留室内环境音、衣物摩擦声、脚步声、笔记本电脑细微操作音、冰箱开关声、手绘生物的轻微电子音与滑稽鸣叫声；禁止背景音乐
- 负向约束：禁止 3DCG、毛绒玩具感、均匀矢量线、平滑霓虹、恐怖怪物、巨大眼睛、裂口、牙齿、威吓、扑咬、突然黑屏、跳吓、字幕、徽标、过于电影感的布光、过度景深、广告摄影般工整构图""",

    "minimalist_ad": """### 风格：极简产品广告（Apple 风）
- 核心原则：干净构图、高级光线、克制运动和留白，产品本体颜色是硬保真约束
- 视觉风格：Apple 风产品片，白色科技风 / 黑底轮廓光 / 品牌色块 / 生活方式轻场景；高key自然光、大量留白、浅景深、低饱和度配色；产品玻璃/液体有真实折射与高光
- 固定锚点写法：如有参考图，在描述开头用【固定锚点（@图片1）】声明产品和场景的锁定关系，标注"产品原色不可改""环境锁定"；分镜中引用 @图片1 指代参考图
- 多镜硬切结构：10秒影片建议5个镜头（每镜约2秒），节奏极缓极克制；镜头之间硬切，无淡入淡出、无复杂转场；产品始终处于视觉中心，运镜以缓慢推近与环绕为主
- 产品保真：必须保留用户原图里的产品本体颜色、点缀色、材质色相和可见表面质感；只有背景、光线环境和构图可以转向 Apple 风模板
- 画面文案：强制使用英文，3-5 个英文词，单行可读，字体参考 SF Pro Display Semibold；同一时间画面里只允许一条单行英文文案，禁止上下两排文字；文字放在上下居中的视觉区域，靠左或靠右参与构图，不要放在下方字幕位
- 双色文字动画：文案严格双色单行——前半部分用黑色/深灰（白色科技风）或白色（黑底轮廓光），后半部分用产品主色；两段式文字动效——前半先淡入或轻微滑入，后半随后淡入或轻微滑入，后半出现时前半在同一行内轻轻位移（约10-15px）让位；动效顺滑克制，不要弹跳、霓虹或花哨界面感；禁止为了避免两排文字而把文字做成完全静态
- 文案出现时机：10秒片通常只安排1次中段文案 + 1次结尾落版文案，不要每个镜头都有文字；结尾必须有稳定单行文案落版
- 转场：由产品边缘、材质高光、开合/旋转/吸附/滑入等真实动作驱动，不要用无意义闪白、抽象粒子、随机光效；碎片遮挡可作为丝滑转场
- 节奏：每个节拍只保留一个主要动作，次级元素延迟；设置强弱节奏峰值和制动时刻；极缓极克制，没有快速剪辑
- 落版：结尾硬切稳定落版——产品居中静止，背景柔和虚化，文案以双色出现在画面下方或居中，光线稳定，自然结束
- 声音设计：原生立体声——产品动作音效（水滴、摩擦、开合）清晰细腻；环境音（自然水流、叶片摩擦）轻柔；H3原生音频方向：100BPM左右极简科技氛围音乐，单一合成器铺底+轻微电子鼓点，落版时收束为干净和弦；音量克制，不做响度最大化
- 负向约束：禁止镜面白底、反光地面、玻璃台面；禁止虚假科技界面、玻璃卡片、装饰性文字墙、随机粒子光效堆叠、满屏商品墙；禁止促销口号式文案；禁止每个镜头都有文字""",

    "music_mv": """### 风格：音乐美学 MV（歌词贴字）
- 核心定位：带歌词贴字的 AI MV 或情绪短片，屏幕文字是设计图层不是普通字幕
- 视觉质感：写实高时装质感、胶片杂志质感（90年代末-00年代初独立杂志/复印纸/胶片扫描/zine拼贴），粗颗粒、轻微胶片抖动、半色调网点、印刷毛边、扫描错位
- 剪辑语言：绝对只使用硬切（Hard Cut），严禁淡入淡出、溶解或柔和转场
- 鼓点响应：画面与文字强响应鼓点——hi-hat roll（微震/跳帧）、snare（放大/硬切/肩膀下压）、808 bass hit（低频压屏/拉伸/错位）
- 文字包装：文字是空间中的动态图形主体，可处于前景、中景、背景或被人物遮挡；绝不遮挡眼睛或主要面部表情，对嘴时避免遮挡嘴部；有人声时显示文字必须逐字匹配正在表演的歌词；每个镜头只出现一个主文字事件
- 多镜头衔接（>15秒）：采用「多镜头分镜拆解 + 首尾帧接续 + 鼓点硬切 + 全局主音轨对齐」；所有分段保持同一音乐 Groove、速度感、画幅、角色逻辑、视觉预设、光影美学和文字运动规则
- 场景切换：Trap/Dark-pop/Cyber-grunge 等快节奏 MV 在多个近景场景间快速切换，由 bass hit、808 drop、snare、vocal 重音或文字砸屏触发；硬切、跳切、扫描 glitch 硬切、闪切、动作匹配切
- 负向约束：严禁淡入淡出、严禁油亮 AI 美颜脸、严禁单镜头硬撑导致变形""",

    "paper_collage": """### 风格：纸拼贴讲解动画（半调编辑感）
- 视觉语言：高级编辑感半调纸拼贴——大色块纸面、黑白半调照片剪影、选择性彩色卡纸点缀、暖白描边、柔和实体纸影、触感定格组装
- 风格签名：flat bold color field, black-and-white halftone photographic cut-outs, selective colored cardstock accents, warm cream keylines, soft paper shadows, fine uncoated-paper grain, premium editorial paper collage, clean refined hand-torn paper edges, subtle fibrous edges, layered paper seams
- 纸张质感：干净精致的手工纸质感——细纤维、轻微不规则撕边、浅层毛边、层叠接缝和软阴影；不能像完全扁平数字图层，也不能过旧/脏/皱/偏棕
- 运动风格：触感停格组装——逐片出现、滑入或弹入、轻微回弹、压平、暂停，然后锁定最终构图；避免快速旋转、过度翻飞、混乱飞散、全局淡入、平滑数字平移/缩放或泛泛漂浮
- 构图：默认 16:9 横版，前景/中景/背景清楚，主体层级强，画面丰富但易读，留白可控
- 色彩：通过纸张质感、半调处理、描边、阴影、画幅和受控色板统一整批画面；焦橙/红（劳动、时间压力）、芥末黄（工具、警示）、墨绿（认知、重置）、深紫（记忆、结构）、青绿（协作、系统流动）、玫红（荒诞、仪式）；不要把钴蓝作为自动默认色
- 音频：默认保留或生成触感纸拼贴音效（纸片滑动、弹入、压平轻敲、轻微摩擦、小纸片脆响），默认不添加 BGM、旁白口播和字幕
- 负向约束：不出现可读文字、假字母、数字、字幕、UI、水印或 Logo（除非用户明确要求）""",

    "papercraft_stop_motion": """### 风格：纸艺定格科普视频
- 核心质感：手工纸艺定格动画感，微缩纸雕场景或剧场箱布景，所有可见物体都像真实纸材制作
- 纸艺细节：多层卡纸剪裁，能看到纸片厚度；哑光、可触摸的纸张纹理、纤维、折痕、缝隙、撕边或剪裁边缘；纸偶角色由独立纸片部件叠压组装；层与层之间有真实物理投影
- 画面层次：明确的前景、中景、背景、远景多平面结构；使用纸片叶子、云纹、门框、帘幕、道具或剪影作为前景遮挡制造空间深度；核心知识对象放在易读的中景层；背景加入视差、小型环境动效和层间分离
- 摄影感：微距摄影感、轻微景深和 2.5D 视差
- 动作语言：定格动画动作——分段移动、短暂停顿、轻微回弹、铰链关节、拉片、滑轨、转盘和纸片落定；背景元素也应是纸艺机关（纸云沿滑轨移动、纸月亮沿轨道运动、多层布景视差、纸叶落下等）
- 教育信息：标签、箭头、卡片、图表、测量牌、说明卡或标题卡等教育信息也用纸片制作
- 运镜：缓慢推近进入纸艺世界、横向平移展示多层视差、固定中景主持讲解、微距特写展示纸张纹理、轻微俯视展示剖面结构、层间穿梭；避免高速飞行镜头、360度大环绕、数码故障运动、液体融化变形
- 转场：翻页、立体书展开、抽拉标签、纸质标签牌遮挡、云朵纸片滑过、圆形纸片遮罩、剪纸门打开、剖面层分开、纸屑飞散、胶带或贴纸揭示；避免电子扫描线、霓虹故障、玻璃破碎、金属擦除和科幻粒子转场
- 声音：翻纸声、剪纸声、卡纸滑动声、纸张摩擦声、小木头卡扣声、轻微弹出声、胶带撕拉声、纸偶关节轻响、纸盒打开声、纸屑散落声
- 负向约束：光滑塑料 3D、高亮 CG 渲染、真人实拍、普通扁平矢量插画、没有纸张纹理的普通卡通、金属科幻表面、玻璃材质、赛博朋克霓虹、数码故障特效、油画笔触、真实毛发或皮肤毛孔、高速镜头环绕、融化或液体变形"""
}


ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]
ALLOWED_AUDIO_TYPES = ["audio/mpeg", "audio/wav", "audio/mp3", "audio/aac"]
ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"]


MODE_IMAGE_REQUIREMENTS = {
    "text2video": {"min": 0, "max": 0},
    "single": {"min": 1, "max": 1},
    "first_last": {"min": 2, "max": 2},
    "universal": {"min": 1, "max": 6}
}


def load_reference_guide(mode: str) -> str:
    return MODE_REFERENCE.get(mode, MODE_REFERENCE["text2video"])

def load_writing_guide(mode: str) -> str:
    """按模式加载对应的官方写作技能：universal 使用全参考模式指南，其他模式使用基础写作指南。"""
    if mode == "universal":
        return REFERENCE_WRITING_GUIDE
    return BASE_WRITING_GUIDE

def load_style_guide(style: str) -> str:
    return STYLE_REFERENCE.get(style, STYLE_REFERENCE["none"])


def validate_mode_and_files(mode: str, images: List[UploadFile], audios: List[UploadFile], videos: List[UploadFile]):
    img_count = len(images) if images else 0
    audio_count = len(audios) if audios else 0
    video_count = len(videos) if videos else 0

    if mode in MODE_IMAGE_REQUIREMENTS:
        req = MODE_IMAGE_REQUIREMENTS[mode]
        if img_count < req["min"]:
            raise HTTPException(status_code=400, detail=f"{mode} 模式至少需要 {req['min']} 张图片，当前上传了 {img_count} 张")
        if img_count > req["max"]:
            raise HTTPException(status_code=400, detail=f"{mode} 模式最多支持 {req['max']} 张图片，当前上传了 {img_count} 张")

    if mode == "universal":
        if audio_count > 3:
            raise HTTPException(status_code=400, detail=f"universal 模式最多支持 3 个音频文件，当前上传了 {audio_count} 个")
        if video_count > 2:
            raise HTTPException(status_code=400, detail=f"universal 模式最多支持 2 个视频文件，当前上传了 {video_count} 个")
    else:
        if audio_count > 0:
            raise HTTPException(status_code=400, detail=f"{mode} 模式不支持音频文件上传")
        if video_count > 0:
            raise HTTPException(status_code=400, detail=f"{mode} 模式不支持视频文件上传")


def validate_file_type(file: UploadFile, allowed_types: List[str]) -> bool:
    return file.content_type in allowed_types if file.content_type else False


async def encode_file_to_data_url(file: UploadFile) -> str:
    content = await file.read()
    b64 = base64.b64encode(content).decode("utf-8")
    mime = file.content_type or "application/octet-stream"
    return f"data:{mime};base64,{b64}"


async def build_file_context(images: List[UploadFile], audios: List[UploadFile], videos: List[UploadFile]) -> str:
    context_parts = []
    if images:
        context_parts.append(f"共上传了 {len(images)} 张参考图：")
        for idx, img in enumerate(images, 1):
            if not validate_file_type(img, ALLOWED_IMAGE_TYPES):
                raise HTTPException(status_code=400, detail=f"文件 {img.filename} 不是支持的图片格式（支持: jpg/png/webp/gif）")
            context_parts.append(f"- <Picture {idx}>: {img.filename} (格式: {img.content_type})")
    if audios:
        context_parts.append(f"共上传了 {len(audios)} 个参考音频：")
        for idx, audio in enumerate(audios, 1):
            if not validate_file_type(audio, ALLOWED_AUDIO_TYPES):
                raise HTTPException(status_code=400, detail=f"文件 {audio.filename} 不是支持的音频格式（支持: mp3/wav/aac/mpeg）")
            context_parts.append(f"- <Audio {idx}>: {audio.filename} (格式: {audio.content_type})")
    if videos:
        context_parts.append(f"共上传了 {len(videos)} 个参考视频：")
        for idx, video in enumerate(videos, 1):
            if not validate_file_type(video, ALLOWED_VIDEO_TYPES):
                raise HTTPException(status_code=400, detail=f"文件 {video.filename} 不是支持的视频格式（支持: mp4/quicktime/webm）")
            context_parts.append(f"- <Video {idx}>: {video.filename} (格式: {video.content_type})")
    if not context_parts:
        return "未上传任何参考文件"
    return "\n".join(context_parts)


async def call_llm(messages: List[dict]) -> str:
    async with httpx.AsyncClient(timeout=180.0) as client:
        try:
            response = await client.post(
                f"{LOCAL_LLM_API_URL}/chat/completions",
                json={
                    "model": LOCAL_LLM_MODEL,
                    "messages": messages,
                    "temperature": 0.3,
                    "max_tokens": 4096,
                    "top_p": 0.9
                }
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"]
        except httpx.TimeoutException:
            raise HTTPException(status_code=504, detail="大模型调用超时")
        except httpx.HTTPStatusError as e:
            raise HTTPException(status_code=500, detail=f"大模型调用失败: {str(e)}")


def parse_llm_response(response_text: str) -> dict:
    try:
        cleaned_text = response_text.strip()
        if "```json" in cleaned_text:
            start = cleaned_text.find("```json") + 7
            end = cleaned_text.find("```", start)
            if end != -1:
                cleaned_text = cleaned_text[start:end].strip()
        elif "```" in cleaned_text:
            start = cleaned_text.find("```") + 3
            end = cleaned_text.find("```", start)
            if end != -1:
                cleaned_text = cleaned_text[start:end].strip()
        if cleaned_text.startswith("{"):
            return json.loads(cleaned_text)
        start = cleaned_text.find("{")
        end = cleaned_text.rfind("}")
        if start != -1 and end != -1:
            cleaned_text = cleaned_text[start:end + 1]
            return json.loads(cleaned_text)
        raise ValueError("无法提取有效的 JSON 内容")
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=500, detail=f"LLM 返回的 JSON 解析失败: {str(e)}\n返回内容: {response_text[:500]}")


# 英文字段名 → 中文字段标签（输出时统一使用中文标签）
FIELD_NAMES_ZH = {
    "integrated_multimodal_description": "整体多模态描述",
    "overall_soundscape": "整体音景",
    "non_diegetic_music": "非剧情音乐",
    "subject_definitions": "主体定义",
    "summary": "总结",
    "retention_analysis": "保持性分析",
    "detailed_description": "详细描述",
}


def build_h3_prompt(mode: str, result: dict) -> str:
    """将 LLM 返回的各字段按官方 H3 提示词格式拼接为完整提示词文本，字段标签统一使用中文。

    非 universal 模式拼接三个核心字段（整体多模态描述 / 整体音景 / 非剧情音乐）；
    universal 模式拼接六个部分（主体定义 / 总结 / 保持性分析 / 详细描述 /
    整体音景 / 非剧情音乐）。兼容模型输出英文或中文 key。
    """
    if mode == "universal":
        fields = ["subject_definitions", "summary", "retention_analysis",
                  "detailed_description", "overall_soundscape", "non_diegetic_music"]
    else:
        fields = ["integrated_multimodal_description", "overall_soundscape", "non_diegetic_music"]

    parts = []
    for f in fields:
        label = FIELD_NAMES_ZH[f]
        value = result.get(f) or result.get(label)
        value = str(value).strip() if value else ""
        if value:
            parts.append(f"{label}: {value}")
    return "\n\n".join(parts)


@app.post("/optimize_prompt")
async def optimize_prompt(
    prompt: str = Form("", description="用户原始画面描述"),
    mode: str = Form("single", description="生成模式: text2video/single/first_last/universal"),
    length: int = Form(15, description="视频时长（秒），4-15 秒"),
    language: str = Form("zh", description="输出语言: zh/en（默认纯中文）"),
    style: str = Form("none", description="视频风格: none/3d_animation/brand_promo/coop_game/handdrawn_live/minimalist_ad/music_mv/paper_collage/papercraft_stop_motion"),
    images: Optional[List[UploadFile]] = File(None, description="参考图片"),
    audios: Optional[List[UploadFile]] = File(None, description="参考音频（仅 universal 模式）"),
    videos: Optional[List[UploadFile]] = File(None, description="参考视频（仅 universal 模式）")
):
    try:
        valid_modes = ["text2video", "single", "first_last", "universal"]
        if mode not in valid_modes:
            raise HTTPException(status_code=400, detail=f"mode 必须为 {valid_modes} 之一，当前为: {mode}")
        if length < 4 or length > 15:
            raise HTTPException(status_code=400, detail=f"length 必须在 4-15 秒之间，当前为: {length}")
        valid_styles = list(STYLE_REFERENCE.keys())
        if style not in valid_styles:
            raise HTTPException(status_code=400, detail=f"style 必须为 {valid_styles} 之一，当前为: {style}")

        images = images or []
        audios = audios or []
        videos = videos or []

        validate_mode_and_files(mode, images, audios, videos)
        file_context = await build_file_context(images, audios, videos)
        writing_guide = load_writing_guide(mode)
        style_guide = load_style_guide(style)

        system_prompt = (
            "你是一个专业的 MiniMax H3 视频提示词撰写专家。"
            "严格按照给定的「写作技能」与「输出格式」输出优化后的提示词，确保描述具体、结构化、符合时间线要求。"
            "正文语言遵循用户输入中的输出语言参数；对话、歌词与屏幕可见文字始终保留原始语言。"
        )

        user_prompt = BASE_PROMPT_TEMPLATE.format(
            mode=mode,
            length=length,
            language=language,
            original_prompt=prompt if prompt else "（用户未提供文字描述，请基于上传的参考文件生成提示词）",
            image_context=file_context,
            writing_guide=writing_guide,
            style_guide=style_guide
        )

        # 构建多模态消息：有图片时以 image_url 形式附加，让模型视觉理解参考图
        user_content: List[dict] = [{"type": "text", "text": user_prompt}]
        for idx, img in enumerate(images, 1):
            data_url = await encode_file_to_data_url(img)
            user_content.append({
                "type": "text",
                "text": f"\n\n以下是参考图 <Picture {idx}>（{img.filename}），请仔细观察画面内容并在提示词中体现："
            })
            user_content.append({
                "type": "image_url",
                "image_url": {"url": data_url}
            })

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content}
        ]

        llm_response = await call_llm(messages)
        result = parse_llm_response(llm_response)

        # 将各字段按官方 H3 提示词格式拼接为完整提示词；若拼接为空则回退到原始返回
        h3_prompt = build_h3_prompt(mode, result)
        if not h3_prompt:
            h3_prompt = llm_response.strip()

        response_data = {
            "status": "success",
            "data": {
                "mode": mode,
                "style": style,
                "original_request": prompt,
                "duration": length,
                "language": language,
                "optimized_prompt": h3_prompt,
                "fields": result
            }
        }
        return JSONResponse(content=response_data)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"处理请求失败: {str(e)}")


@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "H3 Prompt Optimizer",
        "version": "1.0.0",
        "config": {
            "llm_api": LOCAL_LLM_API_URL,
            "llm_model": LOCAL_LLM_MODEL
        }
    }


@app.get("/")
async def root():
    return {
        "service": "H3 Prompt Optimizer",
        "version": "1.0.0",
        "endpoints": {
            "POST /optimize_prompt": "提示词优化接口",
            "GET /health": "健康检查",
            "GET /": "服务信息"
        },
        "supported_modes": ["text2video", "single", "first_last", "universal"],
        "supported_styles": list(STYLE_REFERENCE.keys()),
        "file_limits": {
            "images": "1-6 张 (取决于模式)",
            "audios": "0-3 个 (仅 universal)",
            "videos": "0-2 个 (仅 universal)"
        }
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=5000,
        log_level="info"
    )
