# DESIGN.md — AI Media Studio

## 1. Aesthetic Point of View
- **Reference World**: 本地工作台 / 录音棚控制台 — 深色、低装饰、功能优先，像一台你天天用的仪器，不像一个产品落地页
- **Surface Polarity**: Architectural Dark（校准过的深灰，不是纯黑）
- **Density**: Balanced Product — 工作区紧凑，留白给呼吸，不堆卡片

## 2. Color Tokens (90% Neutral / 10% Accent)
- `--bg-canvas`: #101013 — 页面底色（带一点蓝灰调，不是纯黑）
- `--bg-surface`: #18181d — 面板 / 卡片
- `--bg-subtle`: #1f1f26 — 悬停 / 输入框 / 内嵌区域
- `--fg-primary`: #ececf0 — 主文字（对比 canvas >= 12:1）
- `--fg-secondary`: #9d9da8 — 辅助文字（对比 canvas >= 5.5:1）
- `--fg-muted`: #5e5e6a — 元数据 / 时间戳
- `--border-hairline`: rgba(255,255,255,.08) — 1px 结构线
- `--accent`: #e8573a — 唯一操作色（按钮、选中、焦点）
- `--accent-fg`: #ffffff — accent 上的文字（对比 >= 4.5:1）

## 3. Typography & Optical Rules
- **Display Font**: 系统 sans（-apple-system, "SF Pro Display", "Segoe UI", "PingFang SC"），700，tracking -0.025em，line-height 1.08
- **Body / UI Font**: 同族 400/500，max-width 64ch，line-height 1.6
- **Monospace Font**: ui-monospace, "SF Mono", Consolas — 时间戳、ID、指标、文件名，tabular-nums

## 4. Spatial Grid & Geometry
- **Max Container**: 1680px（工作台充分利用屏幕，不是落地页），gutter 32px
- **Primary Layout Motif**: 两栏工作区（左操作 / 右结果），1px hairline 分隔，不用阴影堆层次
- **Corner Radius Scale**: 6px 控件，10px 面板，不用 >10px 的圆角

## 5. Motion & Affordances
- **Curve & Timing**: cubic-bezier(0.22, 1, 0.36, 1) — 150ms 微交互，220ms 面板
- **Interactive States**: hover 变色（不用位移），active translateY(1px)，focus-visible 2px offset accent ring
- **Glassmorphism**: 只允许 topbar 用一次 backdrop-blur，其余位置全部实色

## 6. Anti-Patterns Specific to This Brand
- 不用 radial-gradient 做"氛围光"
- 不用 backdrop-blur 超过 1 处
- 不用 hover:translateY / hover:scale 做卡片悬浮
- 不用 pill 形（border-radius: 99px）包裹每个小标签 — 用 4px 圆角
- 不用装饰性 SVG 图标填版面 — 功能性图标最多，装饰性图标为零
