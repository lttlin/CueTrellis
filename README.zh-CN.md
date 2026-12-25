# CueTrellis

[English](README.md)  ·  [给渡船留一口气 ↗](https://lttlin.github.io/CueTrellis/)

两条字幕撞在了一起，裁去重叠的时间，台词原样保留。

![SRT 字幕时间修复](docs/preview.zh.png)

## 给渡船留一口气

1. 前两句字幕有 280 毫秒重叠。
2. 勾选截短选项，让前一句在下一句开始时结束。
3. 整体后移 250 毫秒。导出后第一条的起始时间应为 00:00:00,900。

## 试试向前平移

把示例提前一秒。所有字幕起始时间都回到零或之后才能导出。

### 会覆盖原字幕吗？

另存新的 SRT，文本框一直保留原始时间码。 使用带序号的 UTF-8 字幕，起始时间须递增。最多 2000 条，文件不超过 500 KB。

## 本地运行

浏览器打开 \`index.html\` 即可。使用 Node.js 22 或更新版本可以运行 \`npm test\` 检查核心逻辑，或用 \`npm run build\` 生成静态目录 \`dist/\`。无需安装依赖。

灵感来自 [KnifeLemon/Filee](https://github.com/KnifeLemon/Filee)。本项目的实现和示例均独立编写。

[图文指南](https://lttlin.github.io/zh/tools/cuetrellis/) · [MIT](LICENSE)
