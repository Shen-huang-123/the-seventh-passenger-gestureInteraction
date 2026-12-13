# 第七位乘客 · 怪物模型

![游荡者、爬行者、重影](preview.png)

从左到右是游荡者 walker、爬行者 crawler、重影 brute。三个 GLB 是可导入 Blender 的静态分件模型，没有绑定骨骼。动作由 [生成代码](../tools/creatures.mjs) 的相位参数控制。旧版使用正交相机预渲染的 4×2 透明图集，每帧 384×384，不需要加载 Three.js。

在安装了 Edge 的 Windows 环境下，从项目根目录运行以下 PowerShell 命令可重新生成 GLB 和旧版图集（输出到 models，不覆盖当前游戏）。预览图为单独保存的快照。

~~~powershell
$deps = Join-Path $env:TEMP seventh-model-build
npm install --prefix $deps three@0.187.0 playwright
$env:NODE_PATH = Join-Path $deps node_modules
node tools/render-creatures.cjs
node --test tests/assets.test.cjs
~~~

图集顺序为从左到右、从上到下。调整相机高度或正交范围后，重新接入时需匹配旧版图集布局与脚底锚点。
