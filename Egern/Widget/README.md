# Egern 小组件维护说明

当前仅保留四个正式组件：智能热搜 v2.0、每日黄历 v2.0、广东油价 v2.1、节点体检 v2.0。脚本版本参数和修订号以各自 YAML 为准。各组件现有功能和维护状态如下。

- 智能热搜 v2.0：仅使用 AIHOT 官方 `title` 字段（不读取摘要或事件综述），保留热榜顺序、去重及24小时精选/最新动态补足。小号/中号目标5条、大号8条；原始标题单行左对齐，无行间分隔线，按估算宽度自适应字号，无法完整容纳且字号会低于可读下限、或原文含省略号的标题跳过，由后续真实资讯补足，不截断、不改写。保留ETag、429/503退避、6小时缓存及原订阅。旧缓存只保留标题列表。正常热榜足够时仅需1次网络请求，无事件详情请求。官方文档：https://aihot.news/agent?tab=api
- 每日黄历：脚本内预载经真实双源解析及本地农历核验的当月和下月逐日黄历，覆盖日期内无需联网即可显示宜忌。每天北京时间06:17由 GitHub Actions 校验并更新内嵌数据（调度可能延迟）；当月不完整保留已发布脚本；下月尚未发布完整时不阻塞当月，继续定时补齐。超出预载范围时，双源 GitHub Raw 并发请求（15秒）及各自 Contents API 备用入口（10秒），保留日期核验、月度缓存、30分钟退避及本地农历兜底；失败日志记录来源和错误。组件名称及订阅地址已改为每日黄历，原有布局保留。宜忌仅为传统历法参考。
- 广东油价：组件位于 `Egern/Widget/DailyOilPrice/`，独立脚本标识 `daily-oil-price-v2` 和缓存键；广东92/95最高零售价及98参考价、调价倒计时（不带「后」字）、原布局、油价快照和每两小时及额外补查的自动同步机制保持不变。
- 节点体检：只显示公网 IPv4，评分和国家信息均匹配本轮同一出口。纯度来自 IPPure fraudScore 换算或已接受的 IPure.dev 报告，不将 IPQuery 风险值换算为纯度、不填默认100。2026年12月1日修复国家字段：兼容 ipapi.is 顶层 country、报告 geo.country / countryName、国家代码和名称；缺国家独立补查，地理专用补查不改变另外三张卡片的原有判断范围。保留原布局及评分报告接受条件，按 Other 规则及用户手动选择分流，不读取旧策略环境变量。
- 四个组件沿用当前正式订阅 URL。回归命令：`node scripts/test_egern_widgets.mjs`、`node scripts/test_nodevitals_country.mjs`、`node scripts/test_nodevitals_timeout.mjs`、`node scripts/test_oil_price.mjs`。使用模拟网络及已保存的国家查询响应；覆盖组件尺寸、出口备用、国家识别、慢响应超时及无策略覆盖，不等同于用户设备线路验收。

## 节点体检当前订阅

[节点体检 v2.0 模块](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/NodeVitals/NodeVitals.yaml)地址保持不变。2026年12月1日当前修订号为 `20261201-slow-line-1`，模块脚本 URL 的 rev 参数已更新；启动日志同样记录该修订号，便于确认是否加载新脚本。

本次在国家修复基础上，将各接口的单次等待统一为40秒，通用脚本整体上限改为180秒，以兼容约30秒才返回的线路。原流程最多四批请求，按请求选项估算约160秒，保留整体余量；接口提前返回就继续，不会固定等待40秒。官方没有明确 HTTP 超时是否覆盖所有正文读取挂起情况，180秒由 Egern 整体执行超时兜底。

每个请求日志记录 source、status、stage、elapsedMs、timeoutMs 和 outcome，失败时附原始 error。可用来分辨接近40秒的超时与立即返回的HTTP错误；宿主抛错而没有Response时保留 status:null，不把异常文本伪装为真实Response状态。此前的HTTP400不能仅凭这次调整就认定为慢响应。

请求顺序、同IPv4匹配、评分来源/报告接受条件、三卡片布局和Other分流沿用正式逻辑。所有修复统一发布到上述正式模块，不另设体验或验证模块。四个正式模块的 description 均保持空字符串。


## 正式订阅

- [智能热搜](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/AIHotNews/AIHotNews.yaml)
- [每日黄历](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/DailyHuangli/DailyHuangli.yaml)
- [广东油价](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/DailyOilPrice/DailyOilPrice.yaml)（[维护说明](DailyOilPrice/README.md)）
- [节点体检](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/NodeVitals/NodeVitals.yaml)
