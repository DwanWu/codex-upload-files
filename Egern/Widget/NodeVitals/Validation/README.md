# 节点体检独立验证版（2026-12-01）
正式组件未替换。检测域名已在 main 的 Egern/Rules/other.yaml 精确固定，并加入 scripts/egern-policy.json 自动同步和必需域名校验。
模块不读取任何旧策略组设置，不传 policy / policyDescriptor，不自动选择节点。请在 Egern 中将 Other 规则集合映射到自己手动选择的策略组，并确认该规则位于可能命中检测域名的直连和兜底规则之前。
JavaScript 回归 25 项通过（模拟网络，含真实 IPQuery 公开样本回放）；非手机真机测试。
验证美国→日本→美国节点，刷新面板、检查 Egern 连接记录中的规则和实际代理节点，以及日志 [NodeVitals validation] 的数据源返回情况。真实评分不可用时保持 --，不伪造。
官方依据：https://egernapp.com/zh-CN/docs/configuration/rules/ 、https://egernapp.com/zh-CN/docs/javascript-api/
运行 node Egern/Widget/NodeVitals/Validation/test.mjs。
