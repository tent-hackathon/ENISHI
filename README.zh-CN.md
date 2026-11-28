# ENISHI（缘）

**总在图书馆碰见的那个人，第一句话可以聊什么？** ENISHI 是一款校园社交应用。两个学生在现实中多次相遇，双方都愿意认识对方，就能开启私聊。他们在相遇当天各自留过的字条，会成为一个现成的话题。

**58 Tent（テント）** ｜ 58ハッカソン2026 feat.関西学生エンジニア in 京都工芸繊維大学

[大赛作品页（Topa’z）](https://topaz.dev/projects/76a8a5wh11s6ihc9) · [比赛网页版（至 11 月 29 日）](https://desktop-63kmdde.tailfe88c7.ts.net/) · [看产品实图](#从三次擦肩到第一句话) · [团队入口](#团队入口) · [日本語](./README.md)

![校园概念插画，两名学生先后在图书馆、食堂和林荫路上相遇](./docs/images/judges/campus.jpg)

比赛主题是「ito」。团队选了它在日语里的一个意思「糸」，也就是线。同样的上下课路线、午饭时间和自习习惯，可能早已把两个人联系起来。我们想让他们发现这条线，再各自决定要不要认识对方。

## 从三次擦肩到第一句话

周五早上，あおい和はる都去了附属图书馆。中午，两人又在大学会馆食堂用餐。第二天早上，他们再次出现在图书馆。每次两人在同一地点都重叠停留了 **至少 5 分钟**。第三次双方签退后，あおい第一次在「すれ違い」里看到了はる的昵称和自我介绍。

<p>
  <a href="./docs/images/judges/check-in.png"><img src="./docs/images/judges/check-in.png" alt="地图显示あおい已在附属图书馆签到" width="255" align="top"></a>
  <a href="./docs/images/judges/candidate.png"><img src="./docs/images/judges/candidate.png" alt="はる的候选资料，标有三次擦肩和结缘按钮" width="255" align="top"></a>
  <a href="./docs/images/judges/chat.png"><img src="./docs/images/judges/chat.png" alt="两人聊起图书馆窗外的银杏，右上角可以打开足迹" width="255" align="top"></a>
</p>

签到范围是所选地点中心 **50 米以内**。同一对人、同一地点、同一日本日期最多计一次。あおい先点「縁を結ぶ」（结缘），界面会显示等待对方回应。等はる也点了，两人才可以互发消息，之后重开对话还能看到聊天记录。[擦肩判定示例与验收条件](./docs/MVP.md)

### “原来那天你也看见了那棵银杏”

はる还书时看到窗外的银杏正好看，あおい也写下“今天的叶子格外黄”。结缘后，他们在聊天页打开「足跡」，点进周五早上的图书馆卡片，就能把这两句话放在一起读。

<p>
  <a href="./docs/images/judges/letters.png"><img src="./docs/images/judges/letters.png" alt="两位学生分别留在图书馆的银杏字条" width="300" align="top"></a>
  <a href="./docs/images/judges/footprints.png"><img src="./docs/images/judges/footprints.png" alt="图书馆两次、食堂一次的相遇记录，以及展开的两封原文" width="300" align="top"></a>
</p>

**留给这个地点的「置き手紙」**　签到的人可以发一封最多 200 字的地点留言，阅读或回复这里的公开留言。每封留言公开 7 天。

**结缘后一起回看的「足跡」**　足迹按日期和地点归成卡片，两人可以重读那次相遇期间写的留言。启用 AI 后，两人的公开原文有具体共同点时，卡片会附上一句话。

作者删掉留言，或 7 天公开期结束，足迹就会移除这封原文，以及根据它生成的 AI 文字。相遇的日期和地点仍然保留。设备坐标用于距离判定等操作，停留记录保存地点和签入、签出时间。[留言与足迹的规则](./docs/LETTERS.md) · [存储的数据](./L1.md)

*以上是比赛版 Web 客户端在隔离环境中的截图，可点开看大图。人物、停留、留言、对话和 AI 共同点均使用演示数据。*

## 评委怎么体验

**在会场**，手机或电脑可直接打开 Web，安卓也可以安装 APK。两者共用比赛服，开放至 **2026 年 11 月 30 日 00:00（日本时间）**。[打开 Web](https://desktop-63kmdde.tailfe88c7.ts.net/) · [下载 Android APK](https://desktop-63kmdde.tailfe88c7.ts.net/downloads/ENISHI.apk)

1. 用邮箱和密码注册，保存昵称和简短介绍。在松ヶ崎校区选一个身边的地点，允许定位并签到。
2. 一个人可以当场打开「置き手紙」，读一读其他人留下的话，或为下一个来这里的人留一句。
3. 两人使用不同账号，按上面的方式累计三次相遇。短时展示可预先给一对演示账号准备前两次记录。第三次在同一地点各写一张字条，重叠停留至少五分钟后依次签退。随后分别点「縁を結ぶ」，就能看到单方等待和双方结缘，再从足迹打开字条、发出第一条消息。[双设备演示步骤](./docs/MVP.md#当日のデモ)

**在会场外或比赛结束后**，有仓库副本即可在一台电脑上复现。使用 Node.js 22.13 或更高版本，在仓库根目录运行 `npm ci`，在 `.env.local` 中设置 `EXPO_PUBLIC_API_URL=http://127.0.0.1:4000`。两个终端分别运行 `npm run api` 和 `npm run web`。用普通窗口和无痕窗口注册两个账号，在 Chrome 的 Sensors 中设置校区测试坐标即可。本地模式自带认证和 PGlite 数据库。[打开本地 Web](http://localhost:8081) · [坐标、半径与详细步骤](./README.md#pc-で動かす)

## 58 Tent 做了什么

| 团队完成的工作 | 对应实现或记录 |
| --- | --- |
| **让同一地点出现在不同人的地图上。** 完成 Web 和手机地图、用户添加地点及周边设施搜索。用户可以在签到页开启自动签到签退，该页打开时生效。两位用户选到同一家设施时，服务端把它识别为同一地点。 | [签到界面](./client/Places.tsx) · [设施搜索与登记](./server/facilities.ts) |
| **把停留变成有边界的一对一聊天。** 服务端计算两段停留的交集，按日期和地点去重，分别记录两个人的同意。只有对话参与者能读写消息。 | [停留计算](./server/visits.ts) · [同意与聊天](./server/connections.ts) · [权限测试](./server/enishi.test.ts) |
| **为结缘后的第一句话提供素材。** 团队先做地点留言和回复，再把相遇当时的留言接入结缘动画和足迹。关闭 AI 时，两人仍可阅读原文。 | [地点留言合并记录 #5](https://github.com/tent-hackathon/ENISHI/pull/5) · [足迹合并记录 #11](https://github.com/tent-hackathon/ENISHI/pull/11) |
| **根据会场反馈修复。** 针对室内定位失败，增加 Web 定位重试和错误提示，把定位读数的误差与签到距离分别判定。还修复了 Android 大会版启动即退出的问题。 | [定位重试 #16](https://github.com/tent-hackathon/ENISHI/pull/16) · [距离判定 #17](https://github.com/tent-hackathon/ENISHI/pull/17) · [Android 启动 #18](https://github.com/tent-hackathon/ENISHI/pull/18) |

比赛版采用 **React Native / Expo 客户端 → Express API → PGlite**。Web 和 Android 共用认证、地点和对话数据。Geoapify 提供周边设施搜索，DeepSeek 可按需从公开留言中提取共同点。项目也支持切换到 Supabase Auth、PostgreSQL 和 Realtime。[技术栈与选型](./docs/TECH_STACK.md) · [比赛服配置](./docs/HANDOFF.md)

在比赛版代码 `3eec8e2` 上，本地自动化测试 **45 项通过**，覆盖精度与时间边界、重复签到、双方同意、第三方访问权限，以及留言过期后隐藏原文和 AI 文字。仓库也保留了早期 Android 模拟器的双向收发截图，以及仍要在校园和 iPhone 真机上确认的项目。[测试与验证记录](./README.md#動作確認) · [Android 聊天验收截图](./artifacts/Android-聊天验收.png) · [待验项目](./docs/HANDOFF.md#次に確認すること)

## 团队入口

接手工作时，先读 **HANDOFF.md** 找到下一项验证，再按 **AGENTS.md** 约定好分工，然后从 **GEB** 找到对应的代码和测试。

| 入口 | 团队怎样使用 |
| --- | --- |
| [开发交接 · HANDOFF.md](./docs/HANDOFF.md) | 记录比赛版接入方式、已完成与已验证的工作，以及下一位成员需要在什么环境复测什么。 |
| [协作约定 · AGENTS.md](./AGENTS.md) | 在 Issue 或 PR 里先约定负责人、修改范围和验收条件。使用 AI 的改动也由成员阅读差异并验证实际行为。 |
| [GEB 项目地图 · L1.md](./L1.md) · [GEB 维护指南](./docs/ENISHI-GEB.md) | L1 是全局入口，L2 说明各模块职责，L3 在源文件开头标出输入、输出和副作用。例如要核对“五分钟”，可以一路找到[共享常量](./shared/contracts.ts)和[判定测试](./server/enishi.test.ts)。运行 `npm run geb:check` 可检查文档和代码之间的引用。 |

[MVP 规格与演示](./docs/MVP.md) · [API 清单](./docs/MODULES.md) · [Android 安装](./README.md#android-テスト版を使う) · [Expo 真机联调](./README.md#expo-で端末を接続する場合) · [Supabase 配置](./README.md#チームの-supabase-に接続する) · [团队 GitHub Release](https://github.com/tent-hackathon/ENISHI/releases/tag/v1.0.1-hackathon)
