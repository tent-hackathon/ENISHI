# ENISHI

ENISHI 是一款日语手机 App。用户在松ヶ崎校区签到、签退，同一对人在同一地点的两次停留重叠达到 5 分钟时产生一次有效擦肩。每对用户在同一地点同一天最多累计一次，不同地点的有效擦肩累计满 3 次时可查看彼此的资料。双方同意后，可以在一对一会话中收发消息并读取历史。Expo 网页端与手机共用界面和 TypeScript 代码。

## 本地启动

需要 Node.js 22.13 或更高版本。以下命令均在包含此 README 的目录运行。

```powershell
npm ci
```

打开两个终端，分别启动 API 和 Expo 网页端。

```powershell
npm run api
```

```powershell
npm run web
```

从 [http://localhost:8081](http://localhost:8081) 打开网页，API 默认监听 `127.0.0.1:4000`。零配置联调会使用同一份业务 SQL、持久化 PGlite PostgreSQL 和项目内的本地邮箱密码登录。首次打开需自行注册，数据库保存在 `.data/postgres`。本地聊天会自动刷新，供双账号切换测试。

在浏览器普通窗口和无痕窗口分别注册 A、B。浏览器应允许位置访问。用 Chrome DevTools 的 **Sensors** 为每个窗口设置测试坐标，或在手机上使用校园现场位置。两个账号均需实际操作签到，保持至少 5 分钟的重叠，再分别签退。三个点位可以在同一天各测试一次。第三次前请先确认候选页为空。匹配成功后，退出并重新打开聊天可查看历史。可用第三个账号验证它的候选和会话列表为空。 [Chrome 位置模拟说明](https://developer.chrome.com/docs/devtools/sensors/)

| 松ヶ崎校区签到点 | 联调纬度 | 联调经度 | 暂定半径 |
| --- | ---: | ---: | ---: |
| 附属図書館 | 35.050063 | 135.783589 | 100 m |
| 大学会館 食堂 | 35.050210 | 135.780590 | 100 m |
| 西門 | 35.049670 | 135.779930 | 80 m |

点位和半径需在试用前现场校准。使用迁移中的点位作为初始值，校准时更新数据库中的 `enishi_places` 对应行并保留 ID。 [校方地图](https://www.kit.ac.jp/uni_index/campus-map/)

## 手机联调

### Android

已经打包的 [ENISHI 安卓测试 APK](https://github.com/tent-hackathon/ENISHI/releases/tag/v0.1.0-mvp) 下载后放在项目的 `artifacts/` 文件夹。安装包内含应用界面，支持 arm64-v8a 和 x86_64。它通过手机的 `127.0.0.1:4000` 连接测试 API。用 USB 连接这台电脑，打开手机的 USB 调试并在手机上允许连接。先在项目目录启动 `npm run api`，然后在另一个能使用 Android Platform Tools 的终端连接设备并安装。

```powershell
adb devices
adb reverse tcp:4000 tcp:4000
adb install -r ".\artifacts\ENISHI-android-test.apk"
```

从手机桌面打开 **ENISHI** 并注册测试账号。测试期间保持 USB 连接。这个测试包使用测试签名和本地后端，切换到团队部署的 HTTPS API 时需要用新的 API 地址重新构建。

- Expo Go 使用与本项目匹配的 SDK 58 安装包。手机和电脑连同一网络，令 API 以 `HOST=0.0.0.0` 启动，将客户端的 `EXPO_PUBLIC_API_URL` 设为电脑的局域网地址（例如 `http://192.168.1.20:4000`），再运行 `npm start -- --go --lan`。 [Expo Go SDK 兼容说明](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)
- 重新生成 USB 调试包时，设置 `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000`，并在生成原生项目时设置 `ENISHI_ALLOW_LOCAL_HTTP=1`。正式环境使用 HTTPS。

### iOS

SDK 58 的 iOS 真机可使用与项目匹配的 TestFlight Expo Go 或有签名的开发构建。要进行局域网联调，API 地址同样需指向设备能访问的主机，并按系统提示允许本地网络和位置权限。 [Expo iOS 真机安装说明](https://docs.expo.dev/get-started/set-up-your-environment/?platform=ios&device=physical&mode=expo-go)

## Supabase 联调

1. 在你有权限的 Supabase 项目中执行 [数据库迁移](./supabase/migrations/20261122000000_enishi_mvp.sql)，并启用邮箱密码注册或准备两个测试账号。启用邮箱确认时，先打开邮件内的确认链接再登录。
2. 将 [.env.example](./.env.example) 复制为 `.env.local`，令 `ENISHI_MODE` 和 `EXPO_PUBLIC_ENISHI_MODE` 都为 `supabase`。填写 `EXPO_PUBLIC_SUPABASE_URL`、`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 和服务器的 `DATABASE_URL`。服务器可以通过 Supabase 的 Session pooler 连接 PostgreSQL，需使用能访问迁移表的数据库角色。数据库密码只放在服务端环境变量中。
3. 设置 `EXPO_PUBLIC_API_URL` 指向 Express 的可访问地址。非默认网页地址需要把网页 origin 加入服务端的 `WEB_ORIGINS`，多个 origin 用逗号分隔。重新启动 API 和 Expo，切换后的网页登录会使用 Supabase Auth，聊天页会监听 Supabase Realtime。

## 验证命令

| 命令 | 覆盖范围 |
| --- | --- |
| `npm run typecheck` | React Native、网页、Express 和共享契约 |
| `npm test` | API 流程、签到地理围栏、时间和去重边界、并发、同意状态、RLS、历史分页及本地重启持久性 |
| `npm run build:web` | 构建静态网页产物 `dist/` |
| `npm run build:native` | 导出 Android/iOS JavaScript 与资源至 `dist-native/` |

如需用真实 PostgreSQL 重跑 API 测试，将 `ENISHI_TEST_DATABASE_URL` 指向可写且独占的临时数据库。测试会创建本地认证用角色、函数和业务表并写入测试数据。

### 本次验收结果

| 环境 | 已验证的操作 |
|---|---|
| Android 9 虚拟设备 | 安装 APK，冷启动后注册并保存资料。首次授权、等待系统返回模拟坐标后成功签到。另行验证范围外拒绝、移到图书馆范围内签到成功、签退返回地点列表。用测试账号的擦肩记录进入候选页，单方同意时等待，双方同意后成功收发私聊，结束进程再打开仍能读到两条消息。[安卓聊天验收截图](./artifacts/Android-聊天验收.png) |
| Chromium 双账号 | 手机宽度和桌面宽度各登录一个账号。模拟位置从范围外移回范围内后可以签到。通过界面完成三次跨点、跨日的签到和签退，再完成结缘、双向聊天和刷新后读取历史。测试时钟只在隔离的测试服务中推进。 |
| PGlite 与 PostgreSQL 16 | 自动用例覆盖 4 分 59 秒和 5 分钟的边界、跨午夜、重复与并发签退、跨地点累计和聊天权限。在独立 PostgreSQL 中另行验证了数据库迁移、消息复制发布，以及第三人无法读取私聊的行级权限。 |
| 构建产物 | TypeScript 检查、网页构建、Android 和 iOS 的代码与资源导出成功。Android 测试包通过 APK 签名、ZIP 完整性和 16 KB 原生库对齐检查。 |

原生端签到接受最近 3 秒内、精度半径不超过 25 米的测量，最多等待 20 秒。地点允许签到的范围由地点自身的半径决定。校园现场的定位精度、iPhone 真机体验，以及通过团队真实 Supabase 项目完成登录和接收 Realtime 消息，仍待现场或接入团队环境后验证。

## 代码地图

| 功能 | 界面入口 | 服务端入口 |
| --- | --- | --- |
| 登录和个人资料 | [Account.tsx](./client/Account.tsx)、[auth.ts](./client/auth.ts) | [auth.ts](./server/auth.ts)、[app.ts](./server/app.ts) |
| 地点、签到签退和擦肩 | [Places.tsx](./client/Places.tsx) | [visits.ts](./server/visits.ts) |
| 候选、同意和会话列表 | [Connections.tsx](./client/Connections.tsx) | [connections.ts](./server/connections.ts) |
| 聊天和历史 | [Chat.tsx](./client/Chat.tsx) | [connections.ts](./server/connections.ts) |
| API 契约与自动验证 | [客户端调用](./client/api.ts)、[共享契约](./shared/contracts.ts) | [HTTP 测试](./server/enishi.test.ts)、[迁移](./supabase/migrations/20261122000000_enishi_mvp.sql) |

模块职责、状态与权限可查阅 [L2 模块说明](./docs/MODULES.md)，协作规则在 [AGENTS.md](./AGENTS.md)。
