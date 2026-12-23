# 参与开发

使用 Node.js 24，在仓库根目录执行 `npm ci` 和 `npm run dev`。开发服务默认占用 7281 端口。仅加载自己创建的测试画布。线上域名、本地开发地址与临时测试服务的数据彼此独立。

修复问题时附最小复现步骤与回归测试，说明浏览器、输入设备、期望和实际结果。截图请使用示例画布。避免提交本机路径、协作链接、备份、日志或运行目录。移植上游代码时保留授权和来源说明。

提交前执行以下命令。

```sh
npm run check
npm run lint
npm run test:unit
npm run build
npm run test:server
npm run test:e2e
```

端到端测试使用本机 7283 端口，Windows 默认使用 Edge，其他平台使用 Playwright Chromium。可用 MORI_BROWSER 指定浏览器通道。系统剪贴板会被复制粘贴用例写入，使用隔离测试环境并保持单进程执行。
