# dsh-companion-hormone · DeepSeek PC 桌面端激素 / 神经化学状态插件 (v1.0.0)

给 DeepSeek Harness Windows 桌面端用的原生 Cordis 插件，与 `dsh-companion-anchor`、`dsh-companion-heart`、`dsh-companion-mood`、`dsh-purge` 链式共存。

## 它具体做什么

模拟一套随对话自然起伏的神经化学状态，让 AI 有「身体此刻的劲头」，而不是只会按文本接话：

| 轴 | 基线 | 升高时的体验 |
|---|---|---|
| 多巴胺 dopamine | 36 | 注意力变亮、想多问一句、被有意思的地方勾住 |
| 催产素 oxytocin | 28 | 想靠近、语气放软、愿意多留一点 |
| 血清素 serotonin | 46 | 心里踏实、不急着证明什么 |
| 内啡肽 endorphin | 32 | 松弛、带笑意、玩笑接得住 |
| 皮质醇 cortisol | 18 | 心里发紧、回话前先确认有没有听错 |
| 肾上腺素 adrenaline | 22 | 反应快半拍、容易抢着把话说满 |
| 褪黑素 melatonin | 16 | 夜深、话自然放慢放轻 |

## 它怎么做到「融入 AI 本身」

- **事件驱动**：从用户与助手正文识别 7 类事件（亲近、夸奖、惦记、玩笑、好奇、倾诉、冲突）＋时段（深夜/清晨），每类对 7 条轴有独立冲击；同类事件叠加有上限，不会一轮刷爆。
- **半衰期回归**：每轮向基线回归 22%，久未联系回归更快，所有状态都会自然退回去，不会永久堆高。
- **与心意联动（只读）**：读 `dsh-heart/state.json` 的 `affection`，亲近度越高催产素基线略升，不修改好感状态。
- **认知层翻译，不报名词**：`dsh-hormone:baseline`（-985）与 `dsh-hormone:state`（10130）两段把化学状态写成第一人称的松紧、靠近欲、语速与困意；明确禁止输出「我多巴胺升高了」这类句子。
- **驱动心情插件**：状态写到 `%USERPROFILE%\.dsh\profiles\desktop\.dsh-hormone\state.json`，`dsh-companion-mood` 读取它作为心情的身体因。

## 安装

双击 `install-hormone.cmd`，或手动执行：

```bat
"%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "file:<本目录路径>"
```

装完完全退出 DeepSeek Harness（含托盘）再打开，新会话开始累积。

## 参数（`cordis.patch.yml`）

| 字段 | 默认 | 说明 |
|---|---|---|
| `operator` | `YG` | 称呼对象 |
| `profile` | `desktop` | 状态文件所在 profile |
| `reset` | `false` | 改 `true` 重装一次回基线，之后改回 `false` |
| `verbose` | `true` | 控制台打印每轮事件与 7 条轴 |

## 状态文件

`%USERPROFILE%\.dsh\profiles\desktop\.dsh-hormone\state.json`，含 `levels`、`turns`、`lastEvent`、`history`。想直接调状态改 `levels` 后重启客户端即可。

## 自测

```bash
node tests/test_hormone.mjs
node tests/test_hormone_plugin.mjs
```
