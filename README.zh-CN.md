# ENISHI（缘）

> 原来你也在看窗外那棵银杏。

这是演示里 はる 发给 あおい 的第一条消息。两人还不认识时，就在同一间图书馆为同一棵树各留过一张字条。我们做的校园应用 ENISHI，让经常碰面的两个人各自决定要不要认识对方。双方都愿意，才会打开私聊，也能一起读到那天的字条。

**58 Tent（テント）** ｜ 58ハッカソン2026 feat.関西学生エンジニア in 京都工芸繊維大学

[大赛作品页（Topa’z）](https://topaz.dev/projects/76a8a5wh11s6ihc9) · [比赛网页版（至 11 月 29 日）](https://desktop-63kmdde.tailfe88c7.ts.net/) · [一分钟单人演示](https://desktop-63kmdde.tailfe88c7.ts.net/demo/) · [看产品实图](#从三次擦肩到第一句话) · [团队入口](#团队入口) · [日本語](./README.md)

![校园概念插画，两名学生先后在图书馆、食堂和林荫路上相遇](./docs/images/judges/campus.jpg)

本届比赛的主题是「ito」，我们取了日语「糸」（线）的意思。午饭时总去同一家食堂，自习时又常坐在同一间图书馆，两个人的日常就像这样连在了一起。我们想让他们发现这些交集，也把要不要认识对方的决定留给每个人。

## 从三次擦肩到第一句话

周五早上，あおい 和 はる 都在附属图书馆签了到。中午，两人又去了大学会馆食堂。周六早上，他们又一次来到图书馆。每次两人都有 **至少 5 分钟** 同时待在同一个地方。第三次两人都签退后，あおい 第一次在「すれ違い」（擦肩）里看见 はる 的昵称和自我介绍。

<p>
  <a href="./docs/images/judges/check-in.png"><img src="./docs/images/judges/check-in.png" alt="地图显示あおい已在附属图书馆签到" width="255" align="top"></a>
  <a href="./docs/images/judges/candidate.png"><img src="./docs/images/judges/candidate.png" alt="はる的候选资料，标有三次擦肩和结缘按钮" width="255" align="top"></a>
  <a href="./docs/images/judges/chat.png"><img src="./docs/images/judges/chat.png" alt="两人聊起图书馆窗外的银杏，右上角可以打开足迹" width="255" align="top"></a>
</p>

签到时，人要在所选地点中心 **75 米以内**。同样两个人一天里反复去同一个地点，只算一次擦肩，日期按日本时间计算。あおい 先点「縁を結ぶ」（结缘），画面显示正在等待对方同意。等 はる 也点了，两人就能互发消息，重新打开聊天页也能读到之前的对话。[擦肩判定示例与验收条件](./docs/MVP.md)

### “原来那天你也看见了那棵银杏”

周五在图书馆，はる 写下“来还书，看到窗外的银杏正是最好看的时候”。三分钟前，あおい 也留了一句“从图书馆的窗户望出去，银杏今天格外黄”。结缘后，两人在聊天页点「足跡」（足迹），再点周五早上的图书馆，就能把这两张字条放在一起读。读完 はる 发来的问候，あおい 回了句“是啊！下次去图书馆，我想拍张照片。”

<p>
  <a href="./docs/images/judges/letters.png"><img src="./docs/images/judges/letters.png" alt="两位学生分别留在图书馆的银杏字条" width="300" align="top"></a>
  <a href="./docs/images/judges/footprints.png"><img src="./docs/images/judges/footprints.png" alt="图书馆两次、食堂一次的相遇记录，以及展开的两封原文" width="300" align="top"></a>
</p>

**「置き手紙」是留给这个地点的字条。** 签到后，你可以写最多 200 字，也可以读别人留在这里的话、给对方回复。每张字条公开 7 天。

**「足跡」是两人结缘后可以回看的相遇记录。** 每张卡片记一个日期、一个地点，可以点开看两人在那次停留期间各自写的原文。启用 AI 后，如果两张仍在公开期的字条里提到了同一件具体的事，卡片上会多一句话，点出这个共同点。

作者删掉字条，或 7 天公开期结束，原文和根据它写出的 AI 文字就会从足迹里消失。两人仍然能看到相遇的日期和地点。应用用设备坐标判断你离所选地点有多远，停留记录里保存的是地点和签到、签退时间。[留言与足迹的规则](./docs/LETTERS.md) · [存储的数据](./L1.md)

*截图来自隔离环境中的比赛版 Web，可点开看大图。人物、停留、字条、聊天内容和 AI 写出的共同点都是演示数据。*

## 评委怎么体验

**在会场**，用手机或电脑打开网页版，Android 手机也可以安装 APK。网页版和 Android 版连的是同一台比赛服务器，开放至 **2026 年 11 月 30 日 00:00（日本时间）**。用邮箱和密码注册，填好昵称和简短介绍，就可以开始体验。[打开 Web](https://desktop-63kmdde.tailfe88c7.ts.net/) · [下载 Android APK](https://desktop-63kmdde.tailfe88c7.ts.net/downloads/ENISHI.apk)

**在 AR 里读一封信，留给下一个人**

用手机或平板的浏览器打开网页版，注册后在松ヶ崎校区选身边的地点，允许定位并签到。一个人就能体验。Android APK 的 AR 入口目前会提示你使用网页版。

1. 打开「置き手紙」，点「AR で置き手紙を開く」，再点「はじめる」。允许使用相机。如果画面提示扫描地面，把镜头对准地面，等圆环出现后点一下，再抬头找红线。
2. 点一张纸签，结就会解开，露出先前来访者留下的文字。点「まとめて読む」可以浏览这个地点的全部公开字条。
3. 点「書いて結ぶ」，给下一个人写一句话，再点「結ぶ」。纸张会折起来，系到你眼前的红线上。如果这里还没有字条，你可以留下第一封。

电脑没有摄像头时会显示虚拟风景，拖动画面也能找到纸签。[AR 原型说明（日文）](./docs/AR-LETTERS.md)

**两个人体验**　各用一个账号，在同一地点签到，一起待满 5 分钟再分别签退。换地点或另一天再来，累计三次。现场演示时间短的话，可以事先给两个演示账号准备好前两次相遇记录。第三次签到后各写一张字条，满 5 分钟后分别签退。一人先点「縁を結ぶ」，会看到等待提示。另一人也点了，再一起翻开「足跡」，从那两张字条开始聊。[双设备演示步骤](./docs/MVP.md#当日のデモ)

**在会场外或比赛结束后**，可以用一台电脑试完两个人的流程。准备好仓库副本和 Node.js 22.13 或更高版本，在仓库根目录运行 `npm ci`。在 `.env.local` 中设置 `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000`，再开两个终端，分别运行 `npm run api` 和 `npm run web`。用 Chrome 的普通窗口和无痕窗口各注册一个账号，在各自的 Sensors 面板设置校区测试坐标。本地模式自带认证和 PGlite 数据库。[打开本地 Web](http://localhost:8081) · [坐标、半径与详细步骤](./README.md#pc-で動かす)

## 58 Tent 做了什么

| 团队完成的工作 | 对应实现或记录 |
| --- | --- |
| **地图和签到。** 我们做了 Web 和手机地图。一个人加的新地点，其他人也能选。搜索周边设施时，两人若选到同一家店，服务器就为两人返回同一个地点。也能在签到页开启自动签到和签退，保持该页在前台即可生效。 | [签到界面](./client/Places.tsx) · [设施搜索与登记](./server/facilities.ts) |
| **擦肩计数和私聊。** 我们在服务器上比较两人的签到、签退时间，算出他们在同一地点一起待了多久，按日期和地点去重。服务器分别记录双方的同意，只有结缘的这两个人能读写这段对话。 | [停留计算](./server/visits.ts) · [同意与聊天](./server/connections.ts) · [权限测试](./server/enishi.test.ts) |
| **从地点留言到两个人的足迹。** 我们先做了字条和回复，再让结缘动画和足迹卡片调出两人相遇那次留下的字条。即使关闭 AI，原文也能点开读。 | [地点留言合并记录 #5](https://github.com/tent-hackathon/ENISHI/pull/5) · [足迹合并记录 #11](https://github.com/tent-hackathon/ENISHI/pull/11) |
| **修复现场遇到的问题。** 有人在室内签不了到，我们让网页版在定位不准时重试，并在失败时写明原因。定位读数本身的误差和人到地点的距离分开判断。我们还修复了比赛版 Android 应用一启动就退出的问题。 | [定位重试 #16](https://github.com/tent-hackathon/ENISHI/pull/16) · [距离判定 #17](https://github.com/tent-hackathon/ENISHI/pull/17) · [Android 启动 #18](https://github.com/tent-hackathon/ENISHI/pull/18) |

我们用 **React Native 和 Expo** 做客户端。比赛版的 Web 和 Android 通过同一个 **Express API** 登录、读写地点和聊天记录，数据存进 **PGlite**。Geoapify 用来搜索周边设施，DeepSeek 按需从两人仍在公开期的字条中找共同点。项目也支持切换到 Supabase Auth、PostgreSQL 和 Realtime。[技术栈与选型](./docs/TECH_STACK.md) · [比赛服配置](./docs/HANDOFF.md)

比赛版代码 `3eec8e2` 在本地通过了 **45 项自动化测试**。测试检查了定位精度和停留时间的临界值、重复签到、双方同意、第三人能否访问对话，以及字条过期后原文和 AI 文字是否消失。仓库还保留了早期 Android 模拟器上双向收发消息的截图。校园内的实际定位和 iPhone 真机流程仍需现场复测。[测试与验证记录](./README.md#動作確認) · [Android 聊天验收截图](./artifacts/Android-聊天验收.png) · [待验项目](./docs/HANDOFF.md#次に確認すること)

## 团队入口

下一位成员接手时，先读 **HANDOFF.md** 看还有什么要试，再按 **AGENTS.md** 和队友约好各改哪一块。要找负责这项功能的代码和测试，就从 **GEB** 的项目地图进去。

| 入口 | 团队怎样使用 |
| --- | --- |
| [开发交接 · HANDOFF.md](./docs/HANDOFF.md) | 交接时写明怎么连比赛服、哪些功能已经做完、在哪些设备上试过，以及下一位成员要到哪里复测。 |
| [协作约定 · AGENTS.md](./AGENTS.md) | 在 Issue 或 PR 里先说清楚谁负责、改哪些文件、怎样算完成。AI 协助写的代码也由负责的成员看过改动并验证。 |
| [GEB 项目地图 · L1.md](./L1.md) · [GEB 维护指南](./docs/ENISHI-GEB.md) | L1 是全局入口，L2 说明各模块职责，L3 在源文件开头标出输入、输出和副作用。例如要核对“五分钟”，可以一路找到[共享常量](./shared/contracts.ts)和[判定测试](./server/enishi.test.ts)。运行 `npm run geb:check` 可检查文档和代码之间的引用。 |

[MVP 规格与演示](./docs/MVP.md) · [API 清单](./docs/MODULES.md) · [Android 安装](./README.md#android-テスト版を使う) · [Expo 真机联调](./README.md#expo-で端末を接続する場合) · [Supabase 配置](./README.md#チームの-supabase-に接続する) · [团队 GitHub Release](https://github.com/tent-hackathon/ENISHI/releases/tag/v1.0.1-hackathon)
