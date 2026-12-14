# 部署说明

3D 序章需要 WebGL 2。站台和渲染库从同源加载。更新旧网页服务后须重启 `server.cjs`，确保 `/platform.mjs` 和 `/three.mjs` 都返回 JavaScript 模块。桌面版重新运行打包命令即可。

## Windows x64 桌面试玩

在 Windows x64 安装 Node.js，项目根目录运行 `npm ci`，随后运行 `npm run desktop` 试玩，或 `npm run package:win` 打包。首次运行需要下载锁定的 Electron 运行时。构建会重建 `dist/Passenger-win-x64`，请勿在其中放入个人文件。保留整个目录及运行时许可文件，双击其中的「第七位乘客.exe」。玩家无需安装 Node.js。打包目录不提交 Git。

桌面通过 passenger 自定义协议读取 public 目录，无需启动网页服务。键盘模式可离线运行。体感需要联网获取识别库和模型，并允许摄像头权限。当前是未签名的本地测试程序，未配置 Steam App ID、平台接口、云同步或发布渠道。

## 本地启动

Windows 安装 Node.js 后，双击仓库根目录的 [一键启动.bat](../一键启动.bat)。终端会显示试玩地址，手动复制地址到浏览器。关掉启动窗口会停止它启动的服务。服务已经运行时，启动器会显示现有服务的地址。

启动器开启局域网监听，并列出网卡名称和 IPv4 试玩地址。校园网同学应使用你联网的网卡地址（例如 `WLAN` 那一行）。连不上时，先确认校园网允许设备互访，再检查 Windows 防火墙是否放行 Node.js 使用的 TCP 端口（默认 `7177`）。通过局域网 IP 的 HTTP 页面可用键盘或触屏试玩。摄像头需要浏览器信任的 HTTPS 地址。

也可以从仓库根目录手动执行：

```sh
node server.cjs
```

用电脑浏览器打开 [http://localhost:7177/](http://localhost:7177/)。页面使用 `public/` 下的静态文件，无需安装 npm 依赖或运行构建。

## 公网部署

1. 把仓库检出到服务器，运行 `node server.cjs`。服务默认监听 `127.0.0.1:7177`，可用环境变量 `PASSENGER_PORT` 指定端口。
2. 在同一台服务器上，用支持 HTTPS 的反向代理将游戏域名的根路径转发到 `127.0.0.1:7177`。例如，Caddy 的站点配置可以写成：

   ```caddyfile
   game.example.com {
       reverse_proxy 127.0.0.1:7177
   }
   ```

   将示例域名换成实际域名，并将域名解析到服务器。Node.js 进程可用系统服务托管。
3. 通过公网 HTTPS 地址打开游戏，确认键盘模式可进入战斗，再确认「开启摄像头」能获得权限、加载模型和进入战斗。玩家的浏览器需要能访问 jsDelivr 和 Google Cloud Storage 上的 MediaPipe 资源。
