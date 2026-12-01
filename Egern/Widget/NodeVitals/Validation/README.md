# 节点体检：美国国家识别修复（隔离候选）

## 当前状态

国家字段问题已复现并修复，74个回归场景和2个真实响应回放对比通过。修复仅保存在 `nodevitals-us-ipv4-investigation-20261201`，未更新正式 `main` 或原 `nodevitals-validation-20261201` 分支，未完成用户设备验收。

本分支包含两份候选：上级目录的 `NodeVitals.js` 保留正式版请求和评分流程，仅修复国家读取及去除旧策略覆盖；本目录的 `NodeVitals.js` 另有原先的并行 IPv4 核验和诊断改进。正式订阅仍引用 main，不会因为这个分支的改动自动获得补丁。

## 本次证据和原因

用户更换节点后的截图已经显示出口 IPv4 `71.172.120.219`、纯度100、住宅、低风险，只有国家为“未知”。此前另一个节点的多个接口报 `HTTP error! status: 400, body: Error`，且 Safari 无法与 api.ipify.org 建立安全连接；那次连接故障不能直接用来解释新截图的国家缺失。

北京时间2026年12月1日约16:56，在执行环境中向四家服务查询这个指定 IPv4，均返回 HTTP 200：

| 来源 | 实际国家字段 | 返回值 |
| --- | --- | --- |
| IPQuery | location.country_code / location.country | US / United States |
| ipapi.is 匿名接口 | 顶层 country | United States |
| IPinfo | country | US |
| IPure.dev 已收录报告 | data.geo.country / countryName | US / United States |

IPQuery、ipapi.is 和 IPinfo 同时返回 Verizon Business / AS701。完整保存的响应、URL、查询范围及回放结果见 [country-verification-20261201.json](./country-verification-20261201.json)。这是服务器查询指定 IP 的结果，没有经过用户的 Egern 节点。

确认的代码遗漏：

1. 正式逻辑只有评分或住宅属性缺失才请求 ipapi.is；国家单独缺失不会触发补查。
2. 旧代码读取 `network.location.country_code`，漏掉 ipapi.is 当前匿名响应的顶层 `country`。
3. 已接受的 IPure.dev 报告带有 `geo.country` 和 `geo.countryName`，旧代码未读取。
4. 多个字段先用 `||` 选值再校验，`unknown`、空白等真值可能遮蔽后面的有效国家。

这四条是可复现缺陷；没有本次手机的逐源日志，不能断言手机具体走中了哪一条。

## 修复行为

- 每个国家字段先校验、归一化，再按来源优先级采用；兼容两字母代码、完整英文名称、已有中文名称和常见别名。
- 支持 ipapi.is 新的顶层 country 和旧嵌套字段；支持已接受报告的 geo.country / geo.countryName。
- 主逻辑将“缺国家”作为独立补查条件。已有评分和属性时只补查地理，不额外请求 IPure.dev，也不让这次地理请求改变另外三张卡片的既有判断范围。
- 跳过 unknown、N/A、N.A. 等无效占位值；保留正规 NA（Namibia）国家代码。
- 国家来源独立记入日志。并行候选 build 为 `20261201-v4-country-2`，结果日志同时包含 countrySource 和 scoreSource。
- 所有远程地理和评分数据仍须匹配本轮同一公网 IPv4；两版均不读取历史 env，不传 policy / policyDescriptor，继续由 Other 规则及手动选择决定路由。
- 保留原三卡片布局和纯度计算。主逻辑原有报告接受条件未变；并行 Validation 仍拒绝超过24小时、stale、不适用或其他 IP 的报告。

## 本次验证

| 检查 | 结果 | 范围 |
| --- | --- | --- |
| 既有回归 | 25/25通过 | 并行候选，模拟响应 |
| 故障、调度及布局回归 | 16/16通过 | 并行候选，模拟响应 |
| 国家专项回归 | 33/33通过 | 两份候选；包含真实 ipapi 响应回放 |
| 补国家路径前后对比 | 通过 | 真实 ipapi 响应；主评分和出口探针为明确标注的模拟输入 |
| 报告国家路径前后对比 | 通过 | 真实 IPure.dev 报告；其他来源为模拟输入 |
| Egern/iOS 用户节点验收 | 未执行 | 不将服务器查询或本地测试等同于真机验收 |

两个对比均从修复前“未知”变为“美国”，纯度、属性、风险、IPv4 均保持原结果。国家专项另检查日本→美国→日本、国家缺失、错误 IP、旧报告拒绝、NA/N.A. 边界、无策略覆盖，以及 country-only 补查不改变分类。

实际测试输出：

```text
Passed 25 scenarios
Targeted regressions: 16/16 passed (mock responses; no device acceptance claimed)
Country regressions: 33/33 passed (fixtures and server-side response replay; not device acceptance)
```

本次源码 SHA256：

- 正式逻辑候选：`566fb5942ee23bf89d701f10171ed8e892bb48a1d6d9c1108a141bccc0a82416`
- 并行验证候选：`81f43fd47e187c6569b37067115415c38ef823bf3eac466149284d1408c6ae7c`

## 关于截图中的100分

保存的 IPure.dev 报告确实包含 `risk.purity:100`、`usageType:residential` 和美国国家信息。该报告 checked_at 为北京时间2026年11月30日11:51:50，是已有报告，不能冒充本次手机的即时评分响应。

截图本身不能确定手机采用 IPPure 的 fraudScore=0，还是 IPure.dev 的 purity=100。回归中用于复现 country-only 的 fraudScore=0 已明确标注为模拟输入。没有把 IPQuery 的 risk_score=0 换算成纯度100，也没有为缺失评分填默认值。

并行 Validation 的24小时门槛仍会拒绝这份约29小时前的报告；本次没有为使100分显示而放宽门槛。

## 历史网络检查（仅适用旧源码）

[live-check-20261201.json](./live-check-20261201.json) 是北京时间2026年12月1日15:56起对旧 build `20261201-v4-diagnostics-1` 的检查，其源码 SHA256 为 `9afbdef25d54608c0bc7524f58ad3c979ad9d9ba55f492a522c04391ff2d58b6`。它不是本次新源码的真实网络验收记录。

当时6次真实 GET 用时10.972秒，6项行为断言通过，但 IPPure 返回 IPv6且无评分，IPure.dev 返回401，最终无纯度分。报告正确保留 `acceptancePassed:false`、`userProxyValidated:false`。本环境网络结果不能证明用户节点的可达性。

## 复验命令

```sh
node Egern/Widget/NodeVitals/Validation/test.mjs
node Egern/Widget/NodeVitals/Validation/regression.mjs
node Egern/Widget/NodeVitals/Validation/country-regression.mjs
```

以上均为离线模拟或已保存响应回放。以后若另行执行 `live-check.mjs`，应将报告写入新文件，保留源码哈希；它仍使用执行环境网络，不会模拟用户 Egern/iOS 会话。

## 官方依据

- [ipapi.is Anonymous API](https://ipapi.is/free-tier.html)：2026年9月起匿名精简响应使用顶层完整国家名称 country。
- [ipapi.is Changelog](https://ipapi.is/changelog.html)：匿名响应字段调整说明。
- [IPQuery 字段](https://ipquery.io/developers/fields)：location.country_code / country，字段可能为空。
- [IPure.dev OpenAPI](https://ipure.dev/openapi.json)：报告地理字段 geo.country / geo.countryName。
- [Egern JavaScript API](https://egernapp.com/zh-CN/docs/javascript-api/)：ctx.http.get、Response.text()、lookupIP 及超时选项。
