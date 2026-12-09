# 部署说明

## 本地启动

Windows 安装 Node.js 后，双击仓库根目录的 [一键启动.bat](../一键启动.bat)。启动器会打开默认浏览器，关掉启动窗口会停止它启动的服务。服务已经运行时，启动器直接打开试玩页面。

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
