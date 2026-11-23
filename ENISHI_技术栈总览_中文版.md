# ENISHI 手机 App 与网页调试端技术栈方案

ENISHI 让经常在同一地点停留的人发现彼此，双方同意后可以开始聊天。比赛版以手机 App 为主要交付物，同时提供一个在电脑浏览器中运行的网页端，方便队友用两个账号测试签到、匹配和聊天。

建议手机端和网页端共用一个 **React Native + Expo** 项目，前后端都用 **TypeScript**。两个客户端连接同一套 **Node.js + Express** 后端，数据保存在 **Supabase 托管的 PostgreSQL** 中。这样，擦肩次数和匹配状态都由后端统一判断。

## 每项技术负责什么

| 技术 | 它是什么 | 在 ENISHI 里做什么 |
|---|---|---|
| **TypeScript** | 在 JavaScript 基础上增加类型检查的编程语言。 | 前后端可以共用签到请求和结果的类型定义。例如，经纬度应该是数字，误传成文字时，开发工具就能提醒。 |
| **React Native** | 用 React 的方式编写手机界面的框架。 | 制作地点选择、签到按钮、候选人资料和聊天页面。配合 Expo 的 Web 支持，手机和浏览器可以复用大部分界面代码。 |
| **Expo** | 配合 React Native 使用的开发工具，支持真机调试、调用手机功能和打包 App。 | 用户点签到时，通过 Expo 的定位功能申请权限、读取当前位置。开发时也能启动网页端，在电脑上操作相同的页面。[Expo 网页端指南](https://docs.expo.dev/workflow/web/) · [Expo 定位文档](https://docs.expo.dev/versions/latest/sdk/location/) |
| **Node.js** | 在服务器上运行 JavaScript 的环境。 | 运行用 TypeScript 编写的后端程序，让手机和网页都能向它提交签到、签退和匹配请求。 |
| **Express** | 在 Node.js 上编写 API 的框架。API 是客户端向后端发起操作的入口。 | 例如，签到接口接收地点和坐标，执行团队写的距离校验，再返回“签到成功”或“距离太远”。[Express 入门示例](https://expressjs.com/en/starter/hello-world/) |
| **Supabase** | 托管数据库并提供登录、实时更新等功能的后端平台。 | 为团队运行 PostgreSQL，并提供下面的 Auth 和 Realtime 服务。你们可以把时间花在 ENISHI 自己的擦肩和匹配规则上。 |
| **PostgreSQL** | 关系型数据库，用表保存数据，用 SQL 查询和统计。 | 保存用户资料、地点、停留时段、擦肩记录、同意状态和聊天消息。后端可以查询同一地点的停留记录，算出两人重叠了多少分钟。[数据库说明](https://supabase.com/docs/guides/database/overview) |
| **Supabase Auth** | 管理登录身份的服务。 | MVP 提供一种登录方式。用户换设备或隔天登录，仍对应同一账号，之前的擦肩记录可以继续累计。[Auth 文档](https://supabase.com/docs/guides/auth) |
| **Supabase Realtime** | 把数据库里的变化实时传给正在使用 App 的人。 | 聊天消息存入 PostgreSQL 后，对方打开的聊天页会自动更新。数据库的行级权限限制每段私聊只有匹配双方能读写。[实时更新](https://supabase.com/docs/guides/realtime/postgres-changes) · [行级权限](https://supabase.com/docs/guides/database/postgres/row-level-security) |

## 一次签到如何变成一次匹配

1. **选点签到。** 用户从团队预设的 2～3 个地点中选择图书馆，点击签到。App 经用户授权后读取位置，后端核对与图书馆的距离，通过后记录开始时间。用户签退时，后端记录结束时间。
2. **计算擦肩。** 假设小林在图书馆停留了 12:00～12:20，小田停留了 12:15～12:30。两段时间刚好重叠 5 分钟，符合一次擦肩的条件。同一对人在同一地点同一天最多记一次，下午再遇到也不会重复累计。
3. **显示候选。** 同一对人在各地点的有效擦肩次数合并累计。满 3 次后，彼此可以看到对方的昵称和简短自我介绍。
4. **双向同意后聊天。** 一方点击“结缘”后先记录意愿，双方都同意时才开放一对一文字聊天。重新打开会话时，从数据库读取历史消息；停留在聊天页时，通过 Realtime 接收新消息。

## 用电脑调试双人流程

启用 Expo 的 Web 支持后，在前端项目目录运行 `npx expo start --web`。用浏览器普通窗口登录账号 A，用无痕窗口登录账号 B。两个窗口使用独立的登录状态，连接同一个测试后端，适合验证“A 单方同意时仍在等待，B 同意后双方能聊天”。

测试签到时，可以在 Chrome 开发者工具的 **Sensors** 面板分别设置两个窗口的位置，验证地点范围内和范围外的结果。定位权限弹窗和校园现场的定位精度，再用实际手机确认。[Chrome 位置模拟说明](https://developer.chrome.com/docs/devtools/sensors/)
