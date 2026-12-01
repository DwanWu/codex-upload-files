# 节点体检独立验证版（2026-12-01）
仅用于隔离验证，未通过真实 iPhone/Egern 环境验收之前不合并 main。
官方依据：https://egernapp.com/zh-CN/docs/javascript-api/ 、https://doc.egernapp.com/zh-CN/docs/configuration/modules/
JavaScript 模拟 25 项通过，含 2026-12-01 IPQuery 公开样本回放；非真机测试。
本地容器无法解析外部检测域名。IPPure 公开接口只返回调用者出口；IPure.dev 仅匿名读取已收录报告，未收录/刷新需要密钥。
安装此验证模块，在模块设置填写实际代理策略组全名。验证时可设预期国家 US 或 JP；切换国家时修改或留空。正常面板不显示备用/参考文字。脚本日志记录探测结果、错误和分数来源，不额外上传日志。
验收：同一手动选择组切换 US→JP→US，刷新后出口IPv4及国家应对应实际所选节点，纯度来自真实评分源，失败不显示假值。测试完成后才考虑主分支替换。
运行 node Egern/Widget/NodeVitals/Validation/test.mjs。
