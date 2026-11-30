# dsh-aichat

> 给 DeepSeek Harness（DSH）Web GUI 加一个**可拖动、可缩放、多标签**的 AI 对话悬浮窗：
> **DeepSeek ｜ 智谱 GLM ｜ 千问 ｜ Kimi** 一站切换。
> 对于禁止被 iframe 嵌入的站点，插件会在本机起一个**只监听回环地址**的反向代理来承载它。

---

## 功能

- **四个标签页**，各自独立保活（切回来不会重新加载、对话不丢）
- **可拖动**：按住标题栏任意位置（含标签条）拖动整窗；位移小于 4px 视为点击，可正常切换标签
- **可缩放**：四边 + 四角共 8 个方向；最小尺寸 **380 × 320**；右下角显示实时尺寸
- **最大化 / 还原**：一键铺满整个界面，再点回到原来的位置和大小
- **几何记忆**：位置、尺寸、最大化状态、当前标签页、入口胶囊位置全部持久化，重启后原样还原
- **入口胶囊**：默认在左上角，半透明（40%），悬停恢复不透明；可拖到任意位置，点击打开窗口
- **标签右键菜单**：在任意标签上右键 → 「转至浏览器」，用浏览器打开该站的官方页面（如 GLM 标签 → `https://chatglm.cn/`）
- **文件拖放**：把文件从资源管理器拖到页面内容区即可上传。站点自己的拖放处理器管用就直接交给它；不管用（或它接受了却什么都不做）时，代理注入的**拖→粘桥接**会在 1.2s 内观察到没有上传请求后，把这次拖放翻译成一次 `paste` 事件，复用网站已经跑通的粘贴上传管线。误拖到标题栏等插件界面上会被拦截并提示（不会让浏览器导航到 `file://` 而把界面顶掉）
- **零运行时依赖**：只用 Node 内置模块，装到任何 DSH profile 都能跑

## 安装

插件是一个普通的 npm 包。DSH 目前**没有中心化的插件市场**，`dsh plugin` 只是把参数转发给 profile 目录里的 pnpm，所以分发就是 npm / git / 本地包三种。

```bash
# 1) 装包（任选一种）
dsh plugin --profile web add dsh-aichat
# dsh plugin --profile web add github:wabil-wsp/dsh-aichat
# dsh plugin --profile web add ./dsh-aichat-1.0.0.tgz
```

```yaml
# 2) 在 <DSH_HOME>/profiles/web/cordis.patch.yml 里加一行
- insert:
    - id: dsh-aichat
      name: dsh-aichat
```

```bash
# 3) 重启 DSH 桌面端
```

> **本包声明了 `dsh.bundle`**，所以 `dsh plugin add` 会自动把它加进 profile 的 bundle 层栈（`dsh.profile.bundles`），上面的手写 patch 行就不需要了 —— 只有手工复制目录安装时，才需要让 `dsh-aichat` 出现在 `dsh.profile.bundles` 里，或者写那一行 patch。原先的说明：把 `dsh-aichat` 加进
> `profiles/web/package.json` 的 `dsh.profile.bundles` 后，就不必再手写上面那行 patch。

## 使用

| 操作 | 效果 |
| --- | --- |
| 点击入口胶囊 | 打开对话窗口 |
| 按住标题栏/标签条拖动 | 移动窗口（轻点则切换标签） |
| 拖四周边缘 / 四角 | 缩放窗口（最小 380×320） |
| `⛶` / `⤡` | 最大化 / 还原 |
| `⟳` | 刷新当前标签页 |
| `–` | 收起为胶囊 |
| 把文件拖进页面内容区 | 交给网站自己上传（站点不处理时自动桥接为粘贴上传） |
| 把文件拖到标题栏 | 被拦截并提示正确位置 |
| 在标签上右键 | 弹出菜单 → 「转至浏览器」，用浏览器打开该站官方页面 |

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `AICHAT_BASE_PORT` | `41873` | 代理端口起点；代理目标依次占 `base`、`base+1`、`base+2`。同机多实例时改它即可避开冲突 |
| `AICHAT_VERBOSE` | 未设置 | `1` = 记录每一个经过代理的请求（排查用，日志会滚动丢弃） |

状态文件：`<DSH_HOME>/storages/dsh-aichat.json`（DSH_HOME 缺省时用 `~/.dsh`）。

```json
{
  "version": 3,
  "pill": { "x": 12, "y": 34 },
  "panel": { "x": 210, "y": 96, "w": 640, "h": 520 },
  "tab": "deepseek",
  "open": true,
  "maximized": false
}
```

## 工作原理

每个站点的情况不同，插件按需选择两种承载方式：

| 站点 | 直嵌 | 处理方式 |
| --- | --- | --- |
| `chat.deepseek.com` | ❌ `frame-ancestors 'none'` + SRI/CORS 脚本 | 反代到 `127.0.0.1:41873` |
| `chatglm.cn` | 技术可行 | 走反代 `41874`：直嵌只渲染残缺页面，且第三方 cookie 会让登录态存不住 |
| `www.qianwen.com` | ❌ `frame-ancestors` 白名单 + `X-Frame-Options` | 反代 `41875`，**并且**做多域名代打（见下） |
| `www.kimi.com` | ✅ 无任何禁止嵌入响应头 | 直接 iframe 真实域名（登录是真·第一方 cookie） |

反代做四件事：剥离 `frame-ancestors` / `X-Frame-Options`、去掉会触发 CORS 的 `crossorigin` / `integrity`、把 cookie 归置到回环域（去掉 `Domain` / `Secure`）、把 `https://<site>` 的跳转改写成本地路径。非 HTML 响应原样流式转发，所以 SSE 流式回答正常。

**千问的多域名问题**：它的页面在 `www.qianwen.com`，接口却在 `chat2-api` / `chat-side` / `qwen-agent-api` / `sec` 等兄弟域名上，而且那些域名对 `Origin: http://127.0.0.1` 直接回 **403**（服务端校验）。插件因此：

1. 提供 `/__up/<host>/...` 同源通道，代为转发并声称 `Origin: https://www.qianwen.com`；
2. 往页面注入 shim，把 `fetch` / `XHR` / `sendBeacon` / `EventSource` / `iframe.src` 的绝对域名改写到该通道；
3. 登录框（阿里 SSO `passport.qianwen.com`）同样代打，并给它加 `sandbox`（不含 `allow-top-navigation`），防止登录后被它跳转顶掉整个 DSH 界面。

**文件拖放桥接**：三个走代理的站点都会注入一段桥接脚本。它先挂上 `fetch` / `XHR` 的观察钩子，然后在 `drop` 之后等 1.2 秒：如果这段时间里出现了上传类请求（匹配 `upload|material|restore|binary|attach|/file/`），说明站点自己处理好了，什么都不做；否则就把拖进来的 `File` 塞进一个新的 `DataTransfer`，向焦点元素（或输入框）派发一次 `ClipboardEvent('paste')` —— 也就是走"粘贴上传"这条已验证可用的路。这样既不依赖站点拖放处理器的实现，也不会造成重复上传。

## 安全与合规

- 代理**只绑定 `127.0.0.1`**，不监听外网、不接受局域网访问，也不转发他人的流量。
- 插件**不收集、不上传任何数据**；所有账号登录都在你自己的浏览器里、对真实站点完成。
- 反过来，剥离第三方站点的 `frame-ancestors` / CSP 属于**个人本机自用**的边界操作。请自行遵守各站点的服务条款，不要用它做公开代理、批量抓取或绕过付费限制。
- 代理进程通过 stdin 与宿主进程绑定：DSH 退出时 stdin 关闭，代理自动结束，不会留下孤儿进程占用端口。

## 已知限制

- **千问**：登录需要走阿里 SSO，登录成功后若画面没变，点一次 `⟳` 即可（登录 cookie 已落在本地代理上）。另外访客态下千问会自行关闭文件/图片上传，需要登录后才能拖图。
- 站点改版（改响应头、改接口域名、改脚本）都可能让对应标签页失效；插件会在标签上标红并给出"重试"。
- 端口被占用时，代理会先重试约 5 秒，确认是既有实例在跑就复用它。

## 卸载

```bash
# 1) 删掉 cordis.patch.yml 里那行 insert（或给它加 disabled: true）
# 2) 卸载包
dsh plugin --profile web remove dsh-aichat
# 3) 重启 DSH；状态文件（可选删除）
rm <DSH_HOME>/storages/dsh-aichat.json
```

## 开发

```
dsh-aichat/
├── package.json        # dsh.client.platform = web，exports["./client"] 指向浏览器半
├── proxy.cjs           # 反代进程（CommonJS，因为包是 ESM）
├── cordis.patch.yml    # 作为 bundle 安装时的注册行
└── lib/
    ├── index.js        # 宿主半：拉起代理、提供 /dsh-aichat 路由、持久化几何
    └── client.js       # 浏览器半：胶囊 + 悬浮窗 + 标签页 + 缩放
```

热更新技巧：

- 改 `lib/client.js` → **刷新页面（F5）** 即可，bundle 路由每次从磁盘读文件；
- 改 `proxy.cjs` → `POST http://127.0.0.1:<GUI 端口>/dsh-aichat/restart` 热重启代理；
- 改 `lib/index.js` → 必须**重启 DSH**（宿主插件只在进程启动时加载）。

排查：

```bash
# 代理状态、目标健康度、滚动日志（含上传请求）
curl http://127.0.0.1:<GUI 端口>/dsh-aichat/api
```

## License

MIT © wabil-wsp
