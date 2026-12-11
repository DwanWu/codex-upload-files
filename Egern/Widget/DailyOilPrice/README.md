# 广东油价组件 v2.1

[原订阅地址](https://raw.githubusercontent.com/DwanWu/codex-upload-files/main/Egern/Widget/DailyOilPrice/DailyOilPrice.yaml)继续有效。脚本名保留 daily-oil-price-v2，沿用 DailyOilPrice.v3 缓存，不需要清空数据。组件按北京时间计算调价日期，实际刷新时间由 iOS 调度。

## 价格和日期

- 92 号和 95 号优先采用广东省最高零售限价。只有两份独立来源明确标注同一执行日并且报价一致时，才允许显示带有“参考”标记的临时报价。
- 国家发展改革委明确宣布本轮不作调整时，脚本结合前一轮公告或公告正文核对上轮执行日，在 calendarNotice 保存 result 和 previousEffective。只有上轮执行日与已核验记录一致时，次日零点后的首次刷新才可离线沿用 92 号和 95 号价格。旧版只有日期和网址的公告需要补查。暂缓、明确调价、缺少上轮价格或上轮只有参考价时，均不自动沿用。
- 98 号为第三方参考价。必须核对执行期以及同一来源的 92 号、95 号报价。缺失时标记旧报价日期，禁止按固定差价推算。
- [2026 年 12 月 10 日国家发展改革委公告](https://www.ndrc.gov.cn/xwdt/xwfb/202612/t20261210_1410525.html)确认本轮不作调整。12 月 11 日内置快照采用[广东省价格表](https://drc.gd.gov.cn/ywgg/content/post_4985529.html)和[搜油价广东参考价](https://www.soyoujia.cn/guangdong)。加油站实际售价可能不同。
- 2026 年使用内置调价窗口。2027 年依据[国务院办公厅公布的节假日安排](https://www.gov.cn/zhengce/content/202611/content_7085101.htm)按 10 个工作日滚动预计。正式公告优先，暂停或延期时停止倒计时。2028 年起尝试从国务院政策文件库获取节假日安排，核验后保存。无法计算或交叉验证时显示待公布。

## 更新和故障处理

- 优先读取 prices.json，合并手机缓存与内置快照。公告未确认、数据过期或缺少参考价时按间隔直接补查。前一天的补查时间不会阻止跨日后的首次查询。
- GitHub Actions 计划每两小时检查，并在北京时间 15:43、18:37、23:43、00:37、01:43 补查。定时任务可能延迟或跳过。一次同步最多尝试三轮，单次请求最多 9 秒，网络总预算 68 秒。生效当天的 98 号报价另有一次限时补查。
- 无法确认新价格时保留最后一次已核验的价格，允许发布最新的调价、暂停公告和节假日数据。查看 [同步日志](https://github.com/DwanWu/codex-upload-files/actions/workflows/sync-oil-price-gd.yml) 中的 latest、stale、calendarOnly 和各数据源日期。可在该页面手动运行同步。
- Node.js 24 无第三方依赖。运行 `node scripts/test_oil_price.mjs` 执行离线回归，运行 `node scripts/sync_oil_price.mjs` 联网核验并更新本地数据。组件不需要 API 密钥或 Cloudflare。
