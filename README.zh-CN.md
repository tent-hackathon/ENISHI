# ENISHI 中文快速开始

ENISHI 是 58 Tent 的参赛 App。用户在松ヶ崎校区指定地点签到和签退，多次擦肩后可看到对方的资料，双方同意后即可开始一对一聊天。[完整日文手册](./README.md)

## 11 月 28、29 日在会场使用

用手机或电脑[打开网页版](https://desktop-63kmdde.tailfe88c7.ts.net/)，或[下载安卓 APK](https://desktop-63kmdde.tailfe88c7.ts.net/downloads/ENISHI.apk)，安装后点 **ENISHI**。两者使用同一个比赛服，各人登录自己的账号即可看到共享地点。服务时间到日本时间 11 月 30 日 00:00。[GitHub Release](https://github.com/tent-hackathon/ENISHI/releases/tag/v1.0.1-hackathon)

从源码调试界面时，装好依赖后运行 `npm run web`；调试原生界面时，用兼容的 Expo Go 打开 `npm start -- --go` 生成的二维码。比赛期间，未设置 `EXPO_PUBLIC_API_URL` 会自动使用比赛服。旧的 `.env.local` 或终端环境变量如已指定其他地址，会优先使用该地址。

## 本地启动

安装 Node.js 后，在仓库根目录执行 `npm ci`。要单独运行自己的 API，在 `.env.local` 里写入 `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000`。打开两个终端，分别运行 `npm run api` 和 `npm run web`，然后访问 [http://localhost:8081](http://localhost:8081)。本地模式可以直接注册测试账号。[Node.js 版本、双账号联调和模拟定位坐标](./README.md#pc-で動かす)

所有登录用户都可以在签到页点「スポットを追加」，给地点起名、选位置、确认 50 米签到半径后保存。网页版接受误差不超过 100 米的定位读数，仍按读数到所选地点中心的距离判断能否签到。其他设备连到同一服务端，刷新地点列表即可看到新地点并签到。

## 接下来去哪看

| 要做的事 | 查阅文档 |
| --- | --- |
| 安装安卓测试包，或在手机上用 Expo 联调 | [Android 安装](./README.md#android-テスト版を使う) · [Expo 真机联调](./README.md#expo-で端末を接続する場合) |
| 接入团队 Supabase | [环境配置和数据库迁移](./README.md#チームの-supabase-に接続する) |
| 查开发进度和下一步验收 | [开发交接](./docs/HANDOFF.md) |
| 跑测试、构建，查看已有的验证记录 | [验证命令与记录](./README.md#動作確認) |
| 查擦肩、匹配和聊天规则，准备现场演示 | [MVP 规格与验收](./docs/MVP.md) |
| 确认分工、找代码或交接给队友 | [团队开发约定](./AGENTS.md) · [L1 代码地图](./L1.md) |
| 了解目前采用的技术 | [技术栈说明](./docs/TECH_STACK.md) |
