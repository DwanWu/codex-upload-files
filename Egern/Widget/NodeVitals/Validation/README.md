# 节点体检：美国线路故障排查（待真机验收）

## 当前结论

**未通过用户美国节点验收，不作为可用成品交付。** 候选修复只保存在独立排查分支，不更新 main 或原有验证分支。原正式订阅和原验证订阅均未改动。

用户反馈：日本节点正常；美国节点显示“接口不可用 / 出口 IP 获取失败”。这些文字对应 main 的正式脚本，其 blob 为 `5df95dd123acfa93facf310074f7a6897b790016`。之前的25项测试加载的是独立验证脚本，不能据此认定截图中的正式脚本已修复。

## 已证实的问题及候选修改

- 正式脚本在首次 IPPure 之后才启动 IPv4 备用，又等待一次 IPPure 重试；慢路径各批请求预算合计40秒。候选同时启动 IPPure、ipify、icanhazip，不重复等待同一个主接口。
- IPPure 可以 HTTP 200 返回 IPv6，并且没有评分字段。候选忽略此记录对 IPv4 的评分用途，保留由独立来源确认的 IPv4。
- 两个有效响应不足时，候选有限次调用既有 `v4.api.ipinfo.io/ip`。已有出口冲突不按多数票覆盖。
- 每个来源即时记录 build、HTTP状态、耗时、IP版本与失败原因。开始日志附 Egern 版本与脚本名称；最终日志记录真实评分来源。
- 不读取任何历史策略环境变量，不传 `policy` / `policyDescriptor`，不选择节点。保持原三卡片布局、尺寸和样式，不显示 IPv6，不伪造100分。
- 新请求调度预算24秒；通常最多三批请求预算8+6+8秒。脚本上限30秒。官方没有明确 HTTP timeout 是否涵盖正文读取的所有挂起情况，因此不声称独立24秒硬截止。

## 已完成验证

| 检查 | 结果 | 范围 |
| --- | --- | --- |
| 原有回归测试 | 25/25通过 | 模拟网络 |
| 新增故障、诊断与调度测试 | 16/16通过 | 模拟网络，包括未完成主请求时探针已启动 |
| 候选真实 HTTP 集成检查 | 6项行为断言通过；6次真实GET；10.972秒 | 执行环境网络，不是用户代理节点 |
| 用户美国、日本线路切换 | 未执行 | 需要用户设备的实际运行记录 |
| 完整功能验收 | **未通过** | 本次真实请求没有可用纯度分，且未验证用户美国节点 |

真实检查时间：北京时间2026年12月1日15:56:29起。

候选 `NodeVitals.js` SHA256：`9afbdef25d54608c0bc7524f58ad3c979ad9d9ba55f492a522c04391ff2d58b6`。

| 来源 | HTTP | 实际返回 |
| --- | --- | --- |
| IPPure | 200 | IPv6，缺少 fraudScore |
| ipify | 200 | IPv4 |
| icanhazip | 200 | 与 ipify 相同的 IPv4 |
| IPQuery | 200 | 查询的同一个 IPv4；risk_score 为0 |
| ipapi.is | 200 | 查询的同一个 IPv4 |
| IPure.dev | 401 | invalid_api_key，未收录 IP 需要认证 |

最终面板保留 IPv4，纯度为 `--`、属性为“机房”、风险为“中”。没有将 IPQuery 的0风险值当成纯度100。完整报告见 [live-check-20261201.json](./live-check-20261201.json)。报告明确 `acceptancePassed:false`、`userProxyValidated:false`。

本环境成功取得IPv4，不能证明用户美国节点对相同域名的连接成功；本环境返回IPv6，也不能证明用户美国节点一定返回IPv6。

## 继续定位所需证据

需要用户保持故障的美国节点，刷新一次原“节点体检”，提供这次运行的 `[NodeVitals]` 日志，重点是 IPPure、ipify-v4、IPinfo-v4、IPQuery 的错误行。现有截图不含 HTTP状态或异常原因，无法区分403/429、超时、IPv6以及实际分流差异。

若使用本候选做后续真机诊断，日志 build 必须为 `20261201-v4-diagnostics-1`；Egern连接记录须证实命中 Other 和用户手动选择的节点。美国→日本→美国应分别记录相同IPv4的数据来源及实际纯度值；任一关键条件未满足都不标为通过。

## 复验命令

```sh
node Egern/Widget/NodeVitals/Validation/test.mjs
node Egern/Widget/NodeVitals/Validation/regression.mjs
node Egern/Widget/NodeVitals/Validation/live-check.mjs
```

最后一项会发起真实只读HTTP请求，但依然不会使用用户的Egern会话，也不模拟iOS运行时。

## 官方依据

- [Egern JavaScript API](https://egernapp.com/zh-CN/docs/javascript-api/)：`ctx.http.get`、`Response.text()`、HTTP timeout单位为毫秒；未公开每次请求的强制IPv4参数。
- [Egern脚本配置](https://egernapp.com/zh-CN/docs/configuration/scriptings/)：generic timeout单位为秒。
- [Egern规则](https://egernapp.com/zh-CN/docs/configuration/rules/)：自上而下首次命中。
- [IPPure MyIP API](https://ippure.com/en/MyIP-Info-API)：查询调用者IP，未文档化任意目标IP参数或IPv4专用域名。
- [IPPure FAQ](https://ippure.com/en/faq)：IPv6不计算风险评分。
- [IPure.dev API](https://ipure.dev/en/docs/api)：已有报告可匿名读取，首次检测或刷新需要API key。
