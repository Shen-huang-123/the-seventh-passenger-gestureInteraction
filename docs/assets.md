# 素材来源

## 三维站台

本地渲染模块 `public/three.mjs` 来自 npm 的 `three@0.169.0` 中的 `build/three.module.min.js`，文件头保留随包提供的完整 MIT 许可。站台、列车、座椅、灯箱和车票由代码构建，复用下列地面、锈蚀金属纹理和检票员原画。

## 第一人称拳臂

2026-12-13 使用 OpenAI ImageGen 生成 `public/assets/guard.png` 透明双姿势图集。左侧防守，右侧直拳，左右手镜像共用。仅键鼠和触屏模式绘制，体感保留真实双手。

## 终章检票员

2026-12-13 使用 OpenAI ImageGen 为本项目生成原创检票员透明全身图 `public/assets/inspector.png`。战斗登场、闪避、反击和死亡特写共用该图。

普通拳、重拳和连锁碰撞采用 DavidW 的 [Punch SFX](https://opengameart.org/content/punch-sfx)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）第 3、4、7 段。裁切静音、调整速度与电平后转为 MP3，游戏按力度混入低频。

13 段原创器乐循环使用合成琴音、弦乐铺底、金属敲击、低鼓和滤波噪声编制。菜单与选关使用 platform，练习使用 practice。剧情按场景使用 glass、rain、memory、reach，救援延续 reach。四关战斗分别使用 rails、storm、bells、depart。尾声、通关和失败分别使用 dawn、home、lost。文件名为 score-曲名.mp3。

51 句角色对白和 2 句终章提醒使用 [Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice) 离线合成。主角使用 Ryan，黑雨衣、门后的人和同伴使用 Aiden，妈妈使用 Serena，风衣女人使用 Vivian。4 句站台广播保留 [Kokoro v1.1 中文模型](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 通过 [sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) 合成的音色 4。电话及录像收窄频带，门后和广播增加回声。仓库只分发成品音频。

剧情敲击使用 Kenney 的 [Impact Sounds](https://kenney.nl/assets/impact-sounds)（[CC0](https://creativecommons.org/publicdomain/zero/1.0/)，[采样包镜像](https://github.com/Boyquotes/kenney-impact-sounds-for-godot)）。混合玻璃、金属、木质和软质碰撞采样并调整衰减，导出 knock-glass、knock-iron 和 knock-hand 三份 MP3，每份依次包含三段半秒采样。

击倒声使用 Ogrebane 的 [Monster Sound Pack, Volume 1](https://opengameart.org/content/monster-sound-pack-volume-1) 和 Exewin 的 [Death sounds](https://opengameart.org/content/death-sounds-0)，均为 [CC0](https://creativecommons.org/publicdomain/zero/1.0/)。按游荡者、爬行者、重影分别选取两组素材，变速、混合、加入落地声与空间反射，导出六段 fall 系列 MP3。

剧情使用 90 幅独立画面。ImageGen 生成的 `story-12.jpg` 至 `story-95.jpg` 共 84 幅，另 6 幅沿用车窗倒影、手机录像、门缝、车票、撤离和同伴原画。每幅 1672×941。旧分格图集已移除。

首页题字 [title.png](../public/assets/title.png) 由 ImageGen 为《第七位乘客》生成。图片未加载时保留中文文字标题。

死亡突脸近景由 ImageGen 参照本项目怪物生成。scare-walker.jpg、scare-crawler.jpg 和 scare-brute.jpg 依次对应游荡者、爬行者和重影。

当前三种怪物由 ImageGen 原创绘制。游荡者 walker-sheet.png 为三列两行，爬行者 crawler.png 和重影 brute.png 为两列两行。美术方向参考 [EA 的怪物设计访谈](https://www.ea.com/ea-studios/ea-sports/news/inside-dead-space-2-new-necromorph-nightmare) 与 [PlayStation 对民俗恐怖造型的介绍](https://blog.playstation.com/2025/09/22/four-ways-silent-hill-f-evolves-the-series-formula/)。旧版低多边形模型可按[生成说明](../models/README.md)重建。

ImageGen 生成的剧情与终章战斗素材均在 `public/assets/`。序章开门用 `arrival.jpg`，钟楼车票特写用 `ticket.jpg`，乘客撤离用 `evacuation.jpg`，守门战斗用 `guard.jpg`，结局用 `ending.jpg`。透明图集 `people.png` 左半为撑门同伴，右半为撤离乘客。

主菜单封面 `public/assets/last-train-cover.png` 由用户提供，画面右侧为半开的车门与车窗人影。

战斗与手势练习使用的站台背景 `public/assets/abandoned-platform.png` 由用户提供。

「车窗倒影」剧情插图 `public/assets/window-reflection.png` 由用户提供。游戏显示时裁掉原图底部的空对话框。

终章同伴插图 [companion.png](../public/assets/companion.png) 由 ImageGen 生成，用于车门对白与拉手互动。

雨夜广场和沉没钟楼的两张战斗背景（`rain-plaza.jpg`、`clock-hall.jpg`），以及对应的清场插图（`phone-recording.jpg`、`gate-hand.jpg`）均由用户提供。网页使用 JPEG 压缩版本。

| 素材 | 作者 | 许可 | 用途 |
| --- | --- | --- | --- |
| [Concrete Floor 02](https://polyhaven.com/a/concrete_floor_02) | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | [项目内 1K 漫反射纹理](../public/assets/concrete-floor.jpg) 用于战斗站台的透视地面，游戏内叠加阴影和灯光。 |
| [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) | Rob Tuytel | [CC0 1.0](https://polyhaven.com/license) | [项目内 1K 纹理](../public/assets/rusted-metal.jpg)，混合在战斗中的列车外壳上。 |
