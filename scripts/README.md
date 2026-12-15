# Egern 规则维护

## 订阅与顺序

当前正式规则集共七份。按现有配置建议从上到下使用 ChatGPT、Claude、Google、Apple、china、Other、apple.cn。Claude 要排在 Google 前，确保 Google Cloud 上的 Claude 网关 `claude.googleapis.com` 先命中 Claude。专属规则排在 Other 前，让共享的 Stripe、Cloudflare CDN 和 LiveKit 子域名优先采用专属策略。Apple 的策略由客户端选择。仓库不含个人配置。

### 国内直连精简版

[china.yaml](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/china.yaml) 是单独维护的域名清单，用于替换大规模国内域名表。流量规则用 `rule_set` 指向此地址，策略选 `DIRECT`。DNS 的 `proxy_rule_set` 使用同一地址并选择国内加密 DNS 组。两处均应放在 ChatGPT、Claude、Google、Apple 专属规则之后、Other 之前。保留 GeoIP CN 判断，以便处理未收录的国内地址。此表含 `.cn` 后缀，专属服务中涉及的 `.cn` 域名由前置规则决定。

该清单以人工筛选为主，定时同步其他服务时不覆盖。仅收录明确的域名后缀，公共云服务只列所需主机。客户端按照各自的更新间隔获取当前版本。

### Apple 国内直连

[apple.cn.yaml](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/apple.cn.yaml) 为 QuixoticHeart/rule-set 的 Apple 国内规则镜像，原有规则条目保持不变。流量使用 DIRECT，DNS 使用国内加密 DNS 组，保持原 Apple 国内规则的优先级。独立任务每天北京时间12:51检查上游，仅在校验通过后更新该文件；失败保留上一版本。`apple.yaml` 为独立的 Apple 智能服务规则，不受影响。上游采用 GPL-3.0，许可证见 `licenses/QuixoticHeart-GPL-3.0.txt`。

## 生成与验证

四个 AI / Other 定时任务计划于北京时间每天 09:11、10:41、11:11 和 12:41 运行；Apple 国内镜像独立在 12:51 同步。ChatGPT 同步任务文件为 `.github/workflows/sync-chatgpt-rules.yml`，不再使用旧语音任务名称。实际时间由 GitHub 调度。单项同步同时重建 Other，最后一次同步统一检查四类输出。各任务共享并发组，推送使用普通快进并在冲突后重试。输入不完整、关键域名丢失、规则数量异常下降时，任务在发布前停止。

在 `scripts/egern-policy.json` 中维护固定域名和 `requiredHosts` 分组测试。生成器按 DNS 标签边界匹配，保留固定规则的覆盖范围。同组父后缀已覆盖的精确域名和子后缀可以省略。地址合并前后必须覆盖相同的 IP。Apple 规则由独立文件维护。Google 的历史迁移例外只对指定旧文件的 Git 哈希生效。

- ChatGPT 参考 [OpenAI 网络建议](https://help.openai.com/en/articles/9247338)，保留精确域名、域名后缀和限定范围的正则表达式。同步时不下载语音 IP 清单，发布前会拒绝含 IP 网段的 ChatGPT 规则。`openaimerge.com` 仅匹配 `cdn.openaimerge.com`。
- Claude 参考 [Claude Code](https://code.claude.com/docs/en/network-config)、[Desktop](https://code.claude.com/docs/en/desktop) 和 [IP 文档](https://platform.claude.com/docs/en/api/ip-addresses)。按章节名读取入站与出站地址，排除退役区段和示例。为兼容原订阅保留两者并集。出站地址供 Anthropic 连接外部服务，不能视为客户端入口。共享依赖如 hCaptcha、GitHub、npm、Plotly 放在 Other，Google Storage 和字体走 Google。
- Google 使用 [Google 公布的地址](https://www.gstatic.com/ipranges/goog.json) 扣除 [Cloud 地址](https://www.gstatic.com/ipranges/cloud.json)。测试覆盖 [Antigravity](https://antigravity.google/docs/enterprise/)、[安装更新](https://antigravity.google/releases/)、[Gemini CLI](https://geminicli.com/docs/get-started/installation/)、[Code Assist](https://docs.cloud.google.com/gemini/docs/codeassist/set-up-gemini) 和 NotebookLM。安装源只添加所需的三个 pkg.dev 主机。
- Other 选用本地清单、经过分类和排除的 AI 域名以及 [Telegram 公布的网段](https://core.telegram.org/resources/cidr.txt)。Telegram 地址由本地策略维护。通用代理大表不再导入。禁止无点后缀、非指定网段和外部模式匹配规则。上限为 500 条，超过时停止发布并保留旧版，不按字母顺序截断。未涵盖的网站按客户端后续规则分流，默认直连的配置可能需要另行添加常用网站。

上游 AI、Google、FCM 及 Apple 排除数据来自 [QuixoticHeart/rule-set](https://github.com/QuixoticHeart/rule-set)（GPL-3.0）。仅解析上游数据，不执行其内容。

## 正式订阅清单

- [ChatGPT](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/chatgpt.yaml)
- [Claude](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/claude.yaml)
- [Google](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/google.yaml)
- [Apple 智能服务](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/apple.yaml)
- [china 国内直连](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/china.yaml)
- [Other](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/other.yaml)
- [apple.cn 国内直连](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Rules/apple.cn.yaml)

旧国内域名订阅已迁移；当前只保留以上七份规则文件。StarDesk 与 Tailscale 已确认的连接服务走 china；Tailscale 官网和登录保留 Other。跨组重叠由首条匹配顺序处理，不应按表面重复删除父后缀。

## 离线检查

使用 Python 3.12 与 PyYAML。在仓库根目录运行以下命令。

```sh
python -B scripts/sync_egern.py test
python -B scripts/test_gemini_routing.py
python -B scripts/test_routing_hardening.py
```

将首条命令末尾的 `test` 改为 `all`、`chatgpt`、`claude`、`google` 或 `other` 会联网刷新本地规则。发布前再次核对文件差异和测试结果。现有统一回归工作流同时检查七份规则集、四个小组件和油价脚本；自动同步依旧执行各自的验证。离线测试不能验证客户端实际出口、账号权限或限流情况。
