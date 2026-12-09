# 源码

用 Node.js 在仓库根目录启动 `node 源码/server.cjs`，打开 [本机试玩](http://localhost:7177)。

- `game.mjs` 绘制站台和 HUD，连接摄像头与键盘输入。
- `combat.mjs` 处理波次、命中、撞怪、连击、充能和血量。
- `gestures.mjs` 用 MediaPipe 检测手和脸。握拳前伸以手掌相对脸部尺寸的增长判定，举手用脸部检测框推算头顶位置。
