/**
 * 每日黄历 Widget v2.0
 * 黄色日历图标 · 公历/农历 · 宜忌 · 干支 · 节气/节日
 * 双远程源：zqzess/openApiData + xuqssq/calendar。
 * 双源均失败时使用 Intl 中国农历做本地基础兜底。
 */


const CAL_KEY="DailyHuangli.v2",DAY=86400000;
// Generated from the validated upstream calendar. Exact-date offline fallback.
const BUNDLED_CALENDAR = {"2027-01-01":{"lMonth":"冬","lDate":"廿四","gzYear":"丙午","gzMonth":"庚子","gzDate":"庚辰","animal":"马","suit":"结婚 出行 搬家 求职入学 搬新房 动土 祈福 盖屋 安葬 安门 祭祀 修造 造畜稠 起基 成人礼 安香 成服 出火 除服 雕刻 掘井 开光 破土 求子 上梁 竖柱","avoid":"合婚订婚 开业 订盟 买车 作灶 造船 造庙","festivalList":"元旦","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"庚不经络织机虚张，辰不哭泣必主重丧","fetus":"碓磨栖外正西","star":"房宿（房日兔）","chong":"狗 （甲戌）","sha":"南","twelve":"定执位","season":"冬季","dayWuxing":"白腊金","jieqi":"冬至 第11天 （距下一个节气“小寒”，还有4天）"}},"2027-01-02":{"lMonth":"冬","lDate":"廿五","gzYear":"丙午","gzMonth":"庚子","gzDate":"辛巳","animal":"马","suit":"结婚 搬家 合婚订婚 搬新房 订盟 动土 祈福 盖屋 安门 祭祀 修造 起基 安装器具 安香 出火 合嵴 求子 上梁 斋醮","avoid":"出行 安葬 行丧 掘井 破土","festivalList":"","term":"","jiri":true,"details":{"constellation":"摩羯座","pengzu":"辛不合酱主人不尝，已不远行财物伏藏","fetus":"厨灶床外正西","star":"心宿（心月狐）","chong":"猪 （乙亥）","sha":"东","twelve":"执执位","season":"冬季","dayWuxing":"白腊金","jieqi":"冬至 第12天 （距下一个节气“小寒”，还有3天）"}},"2027-01-03":{"lMonth":"冬","lDate":"廿六","gzYear":"丙午","gzMonth":"庚子","gzDate":"壬午","animal":"马","suit":"沐浴 破屋 祭祀 馀事勿取 坏垣","avoid":"结婚 出行 搬家 搬新房 盖屋 探病","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"壬不汲水更难提防，午不苫盖屋主更张","fetus":"仓库碓外西北","star":"尾宿（尾火虎）","chong":"鼠 （丙子）","sha":"北","twelve":"破执位","season":"冬季","dayWuxing":"杨柳木","jieqi":"冬至 第13天 （距下一个节气“小寒”，还有2天）"}},"2027-01-04":{"lMonth":"冬","lDate":"廿七","gzYear":"丙午","gzMonth":"庚子","gzDate":"癸未","animal":"马","suit":"理发 签订合同 交易 纳财 安床 放水 成人礼 出火 结网 掘井 开池 打猎","avoid":"动土 安葬 安门 行丧 成服 破土","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"癸不词讼理弱敌强，未不服药毒气入肠","fetus":"房床厕外西北","star":"箕宿（箕水豹）","chong":"牛 （丁丑）","sha":"西","twelve":"危执位","season":"冬季","dayWuxing":"杨柳木","jieqi":"冬至 第14天 （距下一个节气“小寒”，还有1天）"}},"2027-01-05":{"lMonth":"冬","lDate":"廿八","gzYear":"丙午","gzMonth":"辛丑","gzDate":"甲申","animal":"马","suit":"结婚 出行 搬家 签订合同 交易 搬新房 开业 动土 安葬 修造 拆卸 移柩 成服 出火 除服 开光 破土 迁坟","avoid":"祈福 安床 纳畜 伐木","festivalList":"","term":"小寒","jiri":true,"details":{"constellation":"摩羯座","pengzu":"甲不开仓财物耗散，申不安床鬼祟入房","fetus":"占门炉外西北","star":"斗宿（斗木獬）","chong":"虎 （戊寅）","sha":"南","twelve":"危执位","season":"冬季","dayWuxing":"泉中水","jieqi":"小寒 第1天 （距下一个节气“大寒”，还有15天）"}},"2027-01-06":{"lMonth":"冬","lDate":"廿九","gzYear":"丙午","gzMonth":"辛丑","gzDate":"乙酉","animal":"马","suit":"安葬 祭祀 入殓 修坟 成服 除服 立碑 破土 迁坟","avoid":"馀事勿取","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"乙不栽植千株不长，酉不宴客醉坐颠狂","fetus":"碓磨门外西北","star":"女宿（女土蝠）","chong":"兔 （己卯）","sha":"东","twelve":"成执位","season":"冬季","dayWuxing":"泉中水","jieqi":"小寒 第2天 （距下一个节气“大寒”，还有14天）"}},"2027-01-07":{"lMonth":"冬","lDate":"三十","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丙戌","animal":"马","suit":"打扫 祭祀 馀事勿取","avoid":"诸事不宜","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"丙不修灶必见灾殃，戌不吃犬作怪上床","fetus":"厨灶栖外西北","star":"虚宿（虚日鼠）","chong":"龙 （庚辰）","sha":"北","twelve":"收执位","season":"冬季","dayWuxing":"屋上土","jieqi":"小寒 第3天 （距下一个节气“大寒”，还有13天）"}},"2027-01-08":{"lMonth":"腊","lDate":"初一","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丁亥","animal":"马","suit":"搬家 签订合同 交易 搬新房 纳财 开业 动土 祈福 安床 纳畜 造畜稠 开光 求子","avoid":"结婚 理发 栽种 安葬 作灶 入殓 行丧 造庙 造桥","festivalList":"周恩来逝世纪念日","term":"","jiri":true,"details":{"constellation":"摩羯座","pengzu":"丁不剃头头必生疮，亥不嫁娶不利新郎","fetus":"仓库床外西北","star":"虚宿（虚日鼠）","chong":"蛇 （辛巳）","sha":"西","twelve":"开执位","season":"冬季","dayWuxing":"屋上土","jieqi":"小寒 第4天 （距下一个节气“大寒”，还有12天）"}},"2027-01-09":{"lMonth":"腊","lDate":"初二","gzYear":"丙午","gzMonth":"辛丑","gzDate":"戊子","animal":"马","suit":"签订合同 交易 买衣服 安床 安葬 入殓 移柩 成服 除服","avoid":"结婚 出行 买房 搬新房 动土 栽种 治病 开光 破土","festivalList":"三九天","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"戊不受田田主不祥，子不问卜自惹祸殃","fetus":"房床碓外正北","star":"危宿（危月燕）","chong":"马 （壬午）","sha":"南","twelve":"闭执位","season":"冬季","dayWuxing":"霹雷火","jieqi":"小寒 第5天 （距下一个节气“大寒”，还有11天）"}},"2027-01-10":{"lMonth":"腊","lDate":"初三","gzYear":"丙午","gzMonth":"辛丑","gzDate":"己丑","animal":"马","suit":"打扫 祭祀 造畜稠 馀事勿取 教牛马 针灸","avoid":"结婚 动土 安葬 开池","festivalList":"中国人民警察节","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"己不破券二比并亡，丑不冠带主不还乡","fetus":"占门厕外正北","star":"室宿（室火猪）","chong":"羊 （癸未）","sha":"东","twelve":"建执位","season":"冬季","dayWuxing":"霹雷火","jieqi":"小寒 第6天 （距下一个节气“大寒”，还有10天）"}},"2027-01-11":{"lMonth":"腊","lDate":"初四","gzYear":"丙午","gzMonth":"辛丑","gzDate":"庚寅","animal":"马","suit":"合婚订婚 签订合同 交易 纳财 开业 订盟 动土 沐浴 安葬 放水 起基 修坟 移柩 开光 立碑 破土 迁坟 塑绘 定磉","avoid":"搬新房 安门 祭祀 谢土","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"庚不经络织机虚张，寅不祭祀神鬼不尝","fetus":"碓磨炉外正北","star":"壁宿（壁水獝）","chong":"猴 （甲申）","sha":"北","twelve":"除执位","season":"冬季","dayWuxing":"松柏木","jieqi":"小寒 第7天 （距下一个节气“大寒”，还有9天）"}},"2027-01-12":{"lMonth":"腊","lDate":"初五","gzYear":"丙午","gzMonth":"辛丑","gzDate":"辛卯","animal":"马","suit":"结婚 出行 理发 签订合同 交易 纳财 开业 安床 安葬 牧养 修坟 开池 迁坟","avoid":"搬新房 动土 祈福 修造 作灶 掘井 上梁 谢土","festivalList":"","term":"","jiri":true,"details":{"constellation":"摩羯座","pengzu":"辛不合酱主人不尝，卯不穿井水泉不香","fetus":"厨灶门外正北","star":"奎宿（奎木狼）","chong":"鸡 （乙酉）","sha":"西","twelve":"满执位","season":"冬季","dayWuxing":"松柏木","jieqi":"小寒 第8天 （距下一个节气“大寒”，还有8天）"}},"2027-01-13":{"lMonth":"腊","lDate":"初六","gzYear":"丙午","gzMonth":"辛丑","gzDate":"壬辰","animal":"马","suit":"打扫 馀事勿取 铺路","avoid":"搬家 搬新房 栽种 治病 掘井 开池 造庙 针灸","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"壬不汲水更难提防，辰不哭泣必主重丧","fetus":"仓库栖外正北","star":"娄宿（娄金狗）","chong":"狗 （丙戌）","sha":"南","twelve":"平执位","season":"冬季","dayWuxing":"常流水","jieqi":"小寒 第9天 （距下一个节气“大寒”，还有7天）"}},"2027-01-14":{"lMonth":"腊","lDate":"初七","gzYear":"丙午","gzMonth":"辛丑","gzDate":"癸巳","animal":"马","suit":"结婚 搬家 搬新房 动土 安床 纳畜 祭祀 修造 拆卸 出火 伐木 开光 上梁","avoid":"出行 买房 开业 出货财 诉讼 栽种 安葬 治病 行丧","festivalList":"","term":"","jiri":true,"details":{"constellation":"摩羯座","pengzu":"癸不词讼理弱敌强，已不远行财物伏藏","fetus":"占房床房内北","star":"胃宿（胃土雉）","chong":"猪 （丁亥）","sha":"东","twelve":"定执位","season":"冬季","dayWuxing":"常流水","jieqi":"小寒 第10天 （距下一个节气“大寒”，还有6天）"}},"2027-01-15":{"lMonth":"腊","lDate":"初八","gzYear":"丙午","gzMonth":"辛丑","gzDate":"甲午","animal":"马","suit":"结婚 出行 打扫 搬家 合婚订婚 搬新房 订盟 动土 祈福 安床 纳畜 安葬 祭祀 拆卸 出火 开光 破土 谢土","avoid":"交易 开业 盖屋 安门 作灶 伐木 上梁","festivalList":"腊八节 · 释迦牟尼佛成道","term":"","jiri":true,"details":{"constellation":"摩羯座","pengzu":"甲不开仓财物耗散，午不苫盖屋主更张","fetus":"占门碓房内北","star":"昴宿（昴日鸡）","chong":"鼠 （戊子）","sha":"北","twelve":"执执位","season":"冬季","dayWuxing":"沙中金","jieqi":"小寒 第11天 （距下一个节气“大寒”，还有5天）"}},"2027-01-16":{"lMonth":"腊","lDate":"初九","gzYear":"丙午","gzMonth":"辛丑","gzDate":"乙未","animal":"马","suit":"打扫 破屋 祭祀 馀事勿取 坏垣","avoid":"开业 动土 破土","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"乙不栽植千株不长，未不服药毒气入肠","fetus":"碓磨厕房内北","star":"毕宿（毕月乌）","chong":"牛 （己丑）","sha":"西","twelve":"破执位","season":"冬季","dayWuxing":"沙中金","jieqi":"小寒 第12天 （距下一个节气“大寒”，还有4天）"}},"2027-01-17":{"lMonth":"腊","lDate":"初十","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丙申","animal":"马","suit":"结婚 搬家 合婚订婚 签订合同 交易 搬新房 纳财 开业 买衣服 订盟 动土 栽种 盖屋 安葬 安门 牧养 修造 起基 入殓 安香 成服 出火 除服 掘井 开池 开光 立碑 破土 打猎","avoid":"祈福 安床 祭祀 谢土 造庙","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"丙不修灶必见灾殃，申不安床鬼祟入房","fetus":"厨灶炉房内北","star":"觜宿（觜火猴）","chong":"虎 （庚寅）","sha":"南","twelve":"危执位","season":"冬季","dayWuxing":"山下火","jieqi":"小寒 第13天 （距下一个节气“大寒”，还有3天）"}},"2027-01-18":{"lMonth":"腊","lDate":"十一","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丁酉","animal":"马","suit":"安葬 祭祀 入殓 修坟 成服 除服 立碑 破土 迁坟 斋醮","avoid":"结婚 合婚订婚 搬新房 订盟 作灶","festivalList":"四九天","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"丁不剃头头必生疮，酉不宴客醉坐颠狂","fetus":"仓库门房内北","star":"参宿（参水猿）","chong":"兔 （辛卯）","sha":"东","twelve":"成执位","season":"冬季","dayWuxing":"山下火","jieqi":"小寒 第14天 （距下一个节气“大寒”，还有2天）"}},"2027-01-19":{"lMonth":"腊","lDate":"十二","gzYear":"丙午","gzMonth":"辛丑","gzDate":"戊戌","animal":"马","suit":"纳财 祭祀 除虫 斋醮 打猎","avoid":"结婚 搬新房 开业 安床 安葬 破土","festivalList":"","term":"","jiri":false,"details":{"constellation":"摩羯座","pengzu":"戊不受田田主不祥，戌不吃犬作怪上床","fetus":"房床栖房内南","star":"井宿（井木犴）","chong":"龙 （壬辰）","sha":"北","twelve":"收执位","season":"冬季","dayWuxing":"平地木","jieqi":"小寒 第15天 （距下一个节气“大寒”，还有1天）"}},"2027-01-20":{"lMonth":"腊","lDate":"十三","gzYear":"丙午","gzMonth":"辛丑","gzDate":"己亥","animal":"马","suit":"会亲友 求职入学 合婚订婚 订盟 祈福 沐浴 纳畜 祭祀 牧养 造畜稠 治病 安装器具 收养子女 掘井 开池 求子 斋醮","avoid":"结婚 搬新房 安葬 行丧 合帐","festivalList":"","term":"大寒","jiri":false,"details":{"constellation":"水瓶座","pengzu":"己不破券二比并亡，亥不嫁娶不利新郎","fetus":"占门床房内南","star":"鬼宿（鬼金羊）","chong":"蛇 （癸巳）","sha":"西","twelve":"开执位","season":"冬季","dayWuxing":"平地木","jieqi":"大寒 第1天 （距下一个节气“立春”，还有15天）"}},"2027-01-21":{"lMonth":"腊","lDate":"十四","gzYear":"丙午","gzMonth":"辛丑","gzDate":"庚子","animal":"马","suit":"交易 纳财 祈福 沐浴 安葬 祭祀 造畜稠 入殓 修坟 移柩 问名 教牛马 立碑 求子 谢土","avoid":"结婚 买房 搬新房 开业 动土 栽种 开光 破土","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"庚不经络织机虚张，子不问卜自惹祸殃","fetus":"占碓磨房内南","star":"柳宿（柳土獐）","chong":"马 （甲午）","sha":"南","twelve":"闭执位","season":"冬季","dayWuxing":"壁上土","jieqi":"大寒 第2天 （距下一个节气“立春”，还有14天）"}},"2027-01-22":{"lMonth":"腊","lDate":"十五","gzYear":"丙午","gzMonth":"辛丑","gzDate":"辛丑","animal":"马","suit":"会亲友 打扫 祭祀 造畜稠 馀事勿取 教牛马","avoid":"结婚 出行 搬新房 动土 安葬 行丧 破土","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"辛不合酱主人不尝，丑不冠带主不还乡","fetus":"厨灶厕房内南","star":"星宿（星日马）","chong":"羊 （乙未）","sha":"东","twelve":"建执位","season":"冬季","dayWuxing":"壁上土","jieqi":"大寒 第3天 （距下一个节气“立春”，还有13天）"}},"2027-01-23":{"lMonth":"腊","lDate":"十六","gzYear":"丙午","gzMonth":"辛丑","gzDate":"壬寅","animal":"马","suit":"结婚 打扫 搬家 搬新房 动土 栽种 安床 修造 拆卸 入殓 修坟 成服 出火 除服 收养子女 开光","avoid":"出行 合婚订婚 开业 订盟 纳畜 安葬 祭祀 作灶 探病 谢土","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"壬不汲水更难提防，寅不祭祀神鬼不尝","fetus":"仓库炉房内南","star":"张宿（张月鹿）","chong":"猴 （丙申）","sha":"北","twelve":"除执位","season":"冬季","dayWuxing":"金箔金","jieqi":"大寒 第4天 （距下一个节气“立春”，还有12天）"}},"2027-01-24":{"lMonth":"腊","lDate":"十七","gzYear":"丙午","gzMonth":"辛丑","gzDate":"癸卯","animal":"马","suit":"结婚 出行 签订合同 交易 纳财 栽种 安床 安葬 起基 入殓 移柩","avoid":"搬新房 动土 诉讼 祈福 安门 挂匾 作灶 掘井 开池 破土 上梁 作梁","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"癸不词讼理弱敌强，卯不穿井水泉不香","fetus":"房床门房内南","star":"翼宿（翼火蛇）","chong":"鸡 （丁酉）","sha":"西","twelve":"满执位","season":"冬季","dayWuxing":"金箔金","jieqi":"大寒 第5天 （距下一个节气“立春”，还有11天）"}},"2027-01-25":{"lMonth":"腊","lDate":"十八","gzYear":"丙午","gzMonth":"辛丑","gzDate":"甲辰","animal":"马","suit":"馀事勿取 铺路","avoid":"结婚 出货财 开仓 安葬 探病 开光 造船","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"甲不开仓财物耗散，辰不哭泣必主重丧","fetus":"门鸡栖房内东","star":"轸宿（轸水蚓）","chong":"狗 （戊戌）","sha":"南","twelve":"平执位","season":"冬季","dayWuxing":"覆灯火","jieqi":"大寒 第6天 （距下一个节气“立春”，还有10天）"}},"2027-01-26":{"lMonth":"腊","lDate":"十九","gzYear":"丙午","gzMonth":"辛丑","gzDate":"乙巳","animal":"马","suit":"结婚 会亲友 搬家 合婚订婚 买房 搬新房 订盟 安床 安机械 盖屋 挂匾 祭祀 拆卸 起基 安香 出火 定磉","avoid":"出行 开业 安葬 行丧","festivalList":"国际海关日","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"乙不栽植千株不长，已不远行财物伏藏","fetus":"碓磨床房内东","star":"角宿（角木蛟）","chong":"猪 （己亥）","sha":"东","twelve":"定执位","season":"冬季","dayWuxing":"覆灯火","jieqi":"大寒 第7天 （距下一个节气“立春”，还有9天）"}},"2027-01-27":{"lMonth":"腊","lDate":"二十","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丙午","animal":"马","suit":"美甲浴足 理发 沐浴 安葬 入殓 修坟 除虫 成服 除服 立碑 破土 迁坟 谢土 打猎","avoid":"结婚 合婚订婚 开业 订盟 盖屋 安门 上梁 斋醮","festivalList":"五九天 · 国际大屠杀纪念日","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"丙不修灶必见灾殃，午不苫盖屋主更张","fetus":"厨灶碓房内东","star":"亢宿（亢金龙）","chong":"鼠 （庚子）","sha":"北","twelve":"执执位","season":"冬季","dayWuxing":"天河水","jieqi":"大寒 第8天 （距下一个节气“立春”，还有8天）"}},"2027-01-28":{"lMonth":"腊","lDate":"廿一","gzYear":"丙午","gzMonth":"辛丑","gzDate":"丁未","animal":"马","suit":"破屋 祭祀 馀事勿取 坏垣","avoid":"结婚 开业 斋醮","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"丁不剃头头必生疮，未不服药毒气入肠","fetus":"仓库厕房内东","star":"氐宿（氐土貉）","chong":"牛 （辛丑）","sha":"西","twelve":"破执位","season":"冬季","dayWuxing":"天河水","jieqi":"大寒 第9天 （距下一个节气“立春”，还有7天）"}},"2027-01-29":{"lMonth":"腊","lDate":"廿二","gzYear":"丙午","gzMonth":"辛丑","gzDate":"戊申","animal":"马","suit":"签订合同 交易 纳财 开业 出货财 栽种 开仓 沐浴 纳畜 安葬 牧养 入殓 破土 打猎","avoid":"结婚 搬新房 祈福 安床 造船","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"戊不受田田主不祥，申不安床鬼祟入房","fetus":"房床炉房内东","star":"房宿（房日兔）","chong":"虎 （壬寅）","sha":"南","twelve":"危执位","season":"冬季","dayWuxing":"大驿土","jieqi":"大寒 第10天 （距下一个节气“立春”，还有6天）"}},"2027-01-30":{"lMonth":"腊","lDate":"廿三","gzYear":"丙午","gzMonth":"辛丑","gzDate":"己酉","animal":"马","suit":"打扫 沐浴 祭祀 馀事勿取 补垣 断蚁 塞穴","avoid":"结婚 搬新房 安葬 修造 行丧 造庙","festivalList":"北小年 · 北方小年 · 祭灶节 · 监斋菩萨圣诞","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"己不破券二比并亡，酉不宴客醉坐颠狂","fetus":"占大门外东北","star":"心宿（心月狐）","chong":"兔 （癸卯）","sha":"东","twelve":"成执位","season":"冬季","dayWuxing":"大驿土","jieqi":"大寒 第11天 （距下一个节气“立春”，还有5天）"}},"2027-01-31":{"lMonth":"腊","lDate":"廿四","gzYear":"丙午","gzMonth":"辛丑","gzDate":"庚戌","animal":"马","suit":"结婚 会亲友 合婚订婚 纳财 买衣服 订盟 祭祀 作灶 成人礼 问名 除虫 收养子女","avoid":"开业 安床 安葬 修坟","festivalList":"南小年 · 南方小年 · 国际麻风节","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"庚不经络织机虚张，戌不吃犬作怪上床","fetus":"碓磨栖外东北","star":"尾宿（尾火虎）","chong":"龙 （甲辰）","sha":"北","twelve":"收执位","season":"冬季","dayWuxing":"钗钏金","jieqi":"大寒 第12天 （距下一个节气“立春”，还有4天）"}},"2027-02-01":{"lMonth":"腊","lDate":"廿五","gzYear":"丙午","gzMonth":"辛丑","gzDate":"辛亥","animal":"马","suit":"会亲友 合婚订婚 签订合同 交易 开业 订盟 安床 沐浴 架马 安门 祭祀 牧养 造畜稠 拆卸 出火 伐木 掘井 开光 开柱眼 上梁 竖柱 塑绘 斋醮 作梁","avoid":"结婚 出行 动土 安葬 行丧 造庙","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"辛不合酱主人不尝，亥不嫁娶不利新郎","fetus":"厨灶床外东北","star":"箕宿（箕水豹）","chong":"蛇 （乙巳）","sha":"西","twelve":"开执位","season":"冬季","dayWuxing":"钗钏金","jieqi":"大寒 第13天 （距下一个节气“立春”，还有3天）"}},"2027-02-02":{"lMonth":"腊","lDate":"廿六","gzYear":"丙午","gzMonth":"辛丑","gzDate":"壬子","animal":"马","suit":"签订合同 交易 纳财 买衣服 安床 安葬 造畜稠 入殓 修坟 移柩 成服 除服 立碑 迁坟 谢土","avoid":"结婚 开业 动土 开光 破土","festivalList":"湿地日 · 世界湿地日","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"壬不汲水更难提防，子不问卜自惹祸殃","fetus":"仓库碓外东北","star":"斗宿（斗木獬）","chong":"马 （丙午）","sha":"南","twelve":"闭执位","season":"冬季","dayWuxing":"桑松木","jieqi":"大寒 第14天 （���下一个节气“立春”，还有2天）"}},"2027-02-03":{"lMonth":"腊","lDate":"廿七","gzYear":"丙午","gzMonth":"辛丑","gzDate":"癸丑","animal":"马","suit":"无","avoid":"大事勿用 结婚 动手术 搬家 开工开业 建房 出行上任 安葬","festivalList":"","term":"","jiri":false,"details":{"constellation":"水瓶座","pengzu":"癸不词讼理弱敌强，丑不冠带主不还乡","fetus":"房床厕外东北","star":"女宿（女土蝠）","chong":"羊 （丁未）","sha":"东","twelve":"建执位","season":"冬季","dayWuxing":"桑松木","jieqi":"大寒 第15天 （距下一个节气“立春”，还有1天）"}},"2027-02-04":{"lMonth":"腊","lDate":"廿八","gzYear":"丙午","gzMonth":"壬寅","gzDate":"甲寅","animal":"马","suit":"签订合同 交易 纳财 买衣服 伐木 作梁","avoid":"诸事不宜","festivalList":"世界抗癌症日 · 世界癌症日","term":"立春","jiri":false,"details":{"constellation":"水瓶座","pengzu":"甲不开仓财物耗散，寅不祭祀神鬼不尝","fetus":"占门炉外东北","star":"虚宿（虚日鼠）","chong":"猴 （戊申）","sha":"北","twelve":"建执位","season":"春季","dayWuxing":"大溪水","jieqi":"立春 第1天 （距下一个节气“雨水”，还有15天）"}},"2027-02-05":{"lMonth":"腊","lDate":"廿九","gzYear":"丙午","gzMonth":"壬寅","gzDate":"乙卯","animal":"马","suit":"结婚 出行 搬家 签订合同 交易 搬新房 开业 动土 祈福 安床 安葬 挂匾 祭祀 拆卸 入殓 成服 出火 除服 收养子女 开光 破土 迁坟 求子 上梁","avoid":"无","festivalList":"除夕 · 六九天 · 华严菩萨圣诞","term":"","jiri":true,"details":{"constellation":"水瓶座","pengzu":"乙不栽植千株不长，卯不穿井水泉不香","fetus":"碓磨门外正东","star":"危宿（危月燕）","chong":"鸡 （己酉）","sha":"西","twelve":"除执位","season":"春季","dayWuxing":"大溪水","jieqi":"立春 第2天 （距下一个节气“雨水”，还有14天）"}}}; // BUNDLED_CALENDAR_END
function fullDay(d){return !!(d&&d.gzDate&&d.suit&&d.avoid)}
function decodeGitHubBase64(s){
  const abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let value=0,bits=0,out="";
  for(const c of s.replace(/\s+/g,"")){if(c==="=")break;const n=abc.indexOf(c);if(n<0)throw Error("invalid base64");value=(value<<6)|n;bits+=6;if(bits>=8){bits-=8;out+="%"+((value>>bits)&255).toString(16).padStart(2,"0")}}
  return decodeURIComponent(out);
}
function unwrapCalendar(body){
  const data=JSON.parse(body);
  if(data&&data.encoding==="base64"&&typeof data.content==="string")return JSON.parse(decodeGitHubBase64(data.content));
  return data;
}
function validDate(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s}
function lunarDayText(s){
  const v=String(s??"").trim(),n=/^\d{1,2}$/.test(v)?+v:null,z="一二三四五六七八九";
  return n===null?v:n===10?"初十":n===20?"二十":n===30?"三十":n>=1&&n<=9?"初"+z[n-1]:n>=11&&n<=19?"十"+z[n-11]:n>=21&&n<=29?"廿"+z[n-21]:"";
}
function lunarMonthText(v){return String(v??"").trim().replace(/月$/,"").replace(/^一$/,"正").replace(/^十一$/,"冬").replace(/^十二$/,"腊")}
function str(v){return typeof v==="string"?v.slice(0,1000):Array.isArray(v)?v.filter(x=>typeof x==="string").slice(0,40).join(" ").slice(0,1000):""}
function validCalendarDay(d){
  if(!d||typeof d!=="object")return null;
  const out={};for(const k of ["lMonth","lDate","gzYear","gzMonth","gzDate","animal","suit","avoid","festivalList","term"])out[k]=str(d[k]);
  out.lMonth=lunarMonthText(out.lMonth);out.lDate=lunarDayText(out.lDate);
  if(!/^(?:闰)?(?:正|[二三四五六七八九十]|冬|腊)$/.test(out.lMonth)||!/^(?:初[一二三四五六七八九十]|十[一二三四五六七八九]|二十|廿[一二三四五六七八九]|三十)$/.test(out.lDate))return null;
  for(const k of ["gzYear","gzMonth","gzDate"])if(!/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(out[k]))out[k]="";
  out.jiri=d.jiri===true;out.details={};
  for(const k of ["constellation","pengzu","fetus","star","chong","sha","twelve","season","dayWuxing","jieqi"])out.details[k]=str(d.details?.[k]);
  return out;
}
function readCache(raw,month,now){
  if(!raw||raw.month!==month)return {month,primary:null,secondary:null};
  const result={month,primary:null,secondary:null};
  for(const k of ["primary","secondary"]){
    const p=raw[k];if(!p||!Number.isFinite(p.checked)||p.checked>now||!p.days||typeof p.days!=="object")continue;
    const days={};for(const d of Object.keys(p.days).slice(0,31))if(validDate(d)&&d.startsWith(month+"-")){const v=validCalendarDay(p.days[d]);if(v)days[d]=v}
    result[k]={days,checked:p.checked,attempt:Number.isFinite(p.attempt)&&p.attempt<=now?p.attempt:p.checked};
  }
  return result;
}
export default async function(ctx,clock=Date.now(),options={}) {
  if(typeof clock!=="number"||!Number.isFinite(clock)||clock<0)clock=Date.now();
  options=options&&typeof options==="object"?options:{};
  const family = String(ctx.widgetFamily || 'systemMedium').toLowerCase();
  const isSmall = family.includes('small');
  const isLarge = family.includes('large');

  const C = {
    bg: [{ light: '#FFFFFF', dark: '#1C1C1E' }, { light: '#F8F7F2', dark: '#111113' }],
    main: { light: '#1C1C1E', dark: '#FFFFFF' },
    sub: { light: '#48484A', dark: '#D1D1D6' },
    muted: { light: '#8E8E93', dark: '#8E8E93' },
    gold: { light: '#D69E00', dark: '#FFD43B' },
    yi: { light: '#15803D', dark: '#4ADE80' },
    ji: { light: '#B91C1C', dark: '#F87171' },
    cyan: { light: '#0F766E', dark: '#5EEAD4' },
    divider: { light: '#E5E5EA', dark: '#38383A' },
    chip: { light: '#F2F2F7', dark: '#2C2C2E' }
  };

  const bg = { type: 'linear', colors: C.bg, startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } };
  const text = (t, size, weight, color, opts = {}) => ({
    type: 'text', text: String(t ?? ''), font: { size, weight }, textColor: color, ...opts
  });
  const row = (children, gap = 5, opts = {}) => ({ type: 'stack', direction: 'row', alignItems: 'center', gap, children, ...opts });
  const col = (children, gap = 5, opts = {}) => ({ type: 'stack', direction: 'column', gap, children, ...opts });
  const icon = (name, color, size = 13) => ({ type: 'image', src: `sf-symbol:${name}`, color, width: size, height: size });
  const spacer = (length) => length == null ? { type: 'spacer' } : { type: 'spacer', length };
  const chip = (label, color) => ({
    type: 'stack', direction: 'row', padding: [3, 7, 3, 7], backgroundColor: C.chip,
    children: [text(label, 9, 'bold', color, { maxLines: 1 })]
  });

  const now=new Date(clock+8*3600000),Y=now.getUTCFullYear(),M=now.getUTCMonth()+1,D=now.getUTCDate();
  const WEEK="日一二三四五六"[now.getUTCDay()],P=n=>String(n).padStart(2,"0"),month=Y+"-"+P(M),dateKey=month+"-"+P(D);
  const midnight=Date.parse(dateKey+"T00:00:00+08:00")+DAY;
  let refreshAfter=new Date(Math.min(clock+3*3600000,midnight)).toISOString();

  const clean = s => str(s).replace(/[.。]+/g, ' ').replace(/\s+/g, ' ').trim();
  const normalizeList = s => clean(s).replace(/\s+/g, ' · ');

  const getJson=async (url,backup=false)=>{
    const r=await ctx.http.get(url,{headers:{"User-Agent":"Egern-DailyHuangli/2.0","Accept":backup?"application/vnd.github.raw+json":"application/json"},timeout:backup?10000:15000,credentials:"omit",insecureTls:false,redirect:"error"});
    if(r.status!==200)throw Error("HTTP "+r.status);
    const body=await r.text();if(typeof body!=="string"||body.length>2000000)throw Error("invalid body");return unwrapCalendar(body);
  };
  const log=(source,kind,e)=>{try{console.warn("[每日黄历] "+dateKey+" "+source+" "+kind+": "+String(e?.message||e).slice(0,180))}catch(_){}};

  const findPrimaryDay = (json,targetDay=D) => {
    let found = null;
    const seen = new Set();
    let visited=0;
    const walk = (obj,depth=0) => {
      if (!obj || typeof obj !== 'object' || found || depth>30 || ++visited>15000) return;
      if (seen.has(obj)) return;
      seen.add(obj);

      const yy = Number(obj.year);
      const mm = Number(obj.month);
      const dd = Number(obj.day);
      const looksLikeDay = Number.isFinite(yy) && Number.isFinite(mm) && Number.isFinite(dd) &&
        (obj.suit != null || obj.avoid != null || obj.gzDate != null || obj.lDate != null);

      if (looksLikeDay && yy === Y && mm === M && dd === targetDay) {
        found = obj;
        return;
      }

      if (!looksLikeDay && typeof obj.oDate==='string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(obj.oDate) && (obj.suit != null || obj.avoid != null)) {
        const d = new Date(obj.oDate);
        if (!Number.isNaN(d.getTime())) {
          const bj = new Date(d.getTime() + 8 * 3600000);
          if (bj.getUTCFullYear() === Y && bj.getUTCMonth() + 1 === M && bj.getUTCDate() === targetDay) {
            found = obj;
            return;
          }
        }
      }

      if (Array.isArray(obj)) {
        for (const v of obj) walk(v,depth+1);
      } else {
        for (const k of Object.keys(obj)) walk(obj[k],depth+1);
      }
    };
    walk(json);
    if (!found) return null;
    return {
      lMonth: clean(found.lMonth),
      lDate: clean(found.lDate),
      gzYear: clean(found.gzYear),
      gzMonth: clean(found.gzMonth),
      gzDate: clean(found.gzDate),
      animal: clean(found.animal),
      suit: clean(found.suit),
      avoid: clean(found.avoid),
      festivalList: clean(found.festivalList || found.value),
      term: clean(found.term),
      jiri: String(found.jiri || '') === '1',
      details: {}
    };
  };

  const splitLunar = value => {
    const v = clean(value);
    const m = v.match(/^(闰?[正一二三四五六七八九十冬腊]+月)(.+)$/);
    return m ? { month: m[1], day: m[2] } : { month: '', day: v };
  };

  const termFromFestival = value => {
    const terms = '立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至 小寒 大寒'.split(' ');
    const v = parseFestivalItems(value);
    return terms.find(x => v.includes(x)) || '';
  };

  // 节气与节日来自不同数据源；先拆分单个节日，再去掉重合节气和跨源重复项。
  const parseFestivalItems = value => String(value ?? '')
    .split(/[，,、;；·|\s]+/)
    .map(v => clean(v).replace(/[（(]\d{1,2}:\d{2}(?::\d{2})?[）)]$/, ''))
    .filter(Boolean);

  const mergeFestivalItems = (solarTerm, ...values) => {
    const seen = new Set();
    const items = [];
    const termKey = clean(solarTerm);
    for (const value of values) {
      for (const item of parseFestivalItems(value)) {
        if (item === termKey || seen.has(item)) continue;
        seen.add(item);
        items.push(item);
      }
    }
    return items.join(' · ');
  };

  const normalizeSecondaryDay = (json,targetDay=D) => {
    const list = Array.isArray(json) ? json : [];
    const target=month+"-"+P(targetDay);
    const item=list.find(x=>{
      if(!x||typeof x!=="object")return false;
      if(validDate(x.day))return x.day===target;
      if(!/^\d{1,2}$/.test(String(x.day))||Number(x.day)!==targetDay)return false;
      const t=String(x.title||"").match(/(20\d{2})年\s*(\d{1,2})月(?:\s*(\d{1,2})日)?/);
      return !!t&&+t[1]===Y&&+t[2]===M&&(!t[3]||+t[3]===targetDay);
    });
    if (!item) return null;

    const lunarParts = splitLunar(item.lunar);
    const gz = clean(item.ganzhi);
    const gm = gz.match(/([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])年[\s\S]*?([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])月\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])日/);
    const d = item.details || {};
    const festival = clean(item.festival);
    return {
      lMonth: lunarParts.month,
      lDate: lunarParts.day,
      gzYear: gm?.[1] || '',
      gzMonth: gm?.[2] || '',
      gzDate: gm?.[3] || '',
      animal: clean(d['生肖'] || d.zodiac),
      suit: Array.isArray(item.yi) ? item.yi.join(' ') : clean(item.yi),
      avoid: Array.isArray(item.ji) ? item.ji.join(' ') : clean(item.ji),
      festivalList: festival,
      term: termFromFestival(festival),
      jiri: false,
      details: {
        constellation: clean(d['星座'] || d.constellation),
        pengzu: clean(d['彭祖百忌']),
        fetus: clean(d['胎神占方']),
        star: clean(d['星宿']),
        chong: clean(d['冲']),
        sha: clean(d['煞']),
        twelve: clean(d['十二神']),
        season: clean(d['季节']),
        dayWuxing: clean(d['日五行']),
        jieqi: clean(d['节气'] || d.solarTerm)
      }
    };
  };

  const localFallback = () => {
    let lMonth = '', lDate = '', gzYear = '', animal = '';
    try {
      const date=new Date(Date.UTC(Y,M-1,D,4,0,0));
      const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
        year: 'numeric', month: 'long', day: 'numeric', timeZone:'Asia/Shanghai'
      }).formatToParts(date);
      const byType = type => parts.find(x => x.type === type)?.value || '';
      lMonth=lunarMonthText(byType('month'));
      lDate=lunarDayText(byType('day'));
      gzYear = byType('yearName');
      const branch = gzYear.slice(-1);
      const zodiac = { 子:'鼠', 丑:'牛', 寅:'虎', 卯:'兔', 辰:'龙', 巳:'蛇', 午:'马', 未:'羊', 申:'猴', 酉:'鸡', 戌:'狗', 亥:'猪' };
      animal = zodiac[branch] || '';
    } catch (_) {}
    return {
      lMonth, lDate, gzYear, gzMonth: '', gzDate: '', animal,
      suit: '', avoid: '', festivalList: '', term: '', jiri: false, details: {}
    };
  };

  const match=(a,b)=>a.lMonth===b.lMonth&&a.lDate===b.lDate&&(!a.gzDate||!b.gzDate||a.gzDate===b.gzDate);
  const mergeDay=(a,b)=>{
    if(!a)return b;if(!b||!match(a,b))return a;
    const out={...a,details:{...b.details}};
    for(const [k,v] of Object.entries(a.details||{}))if(v)out.details[k]=v;
    for(const k of ["gzYear","gzMonth","gzDate","animal"])if(!out[k]&&b[k])out[k]=b[k];
    if(!out.suit&&!out.avoid){out.suit=b.suit;out.avoid=b.avoid}
    out.term=termFromFestival(a.term)||termFromFestival(b.term)||termFromFestival(a.festivalList)||termFromFestival(b.festivalList);
    out.festivalList=mergeFestivalItems(out.term,a.festivalList,b.festivalList,a.term,b.term);
    return out;
  };
  const local=validCalendarDay(localFallback()),matchesLocal=d=>!local||d.lMonth===local.lMonth&&d.lDate===local.lDate;
  const seed=options.bundle===false?null:validCalendarDay(BUNDLED_CALENDAR[dateKey]);
  // Bundled entries were already date-checked and cross-validated during publication.
  // Do not let device-specific Intl formatting reject a trusted exact-date entry.
  const preloaded=fullDay(seed)?seed:null;
  if(preloaded&&!matchesLocal(preloaded))log("bundle","device calendar differs","using verified exact-date entry");
  let today,sourceLabel;
  if(preloaded){
    // A verified calendar entry is date-specific, not a live quote. No device network required.
    today=preloaded;sourceLabel="预载";
  }else{
    let stored=null;try{stored=ctx.storage.getJSON(CAL_KEY)}catch(_){}
    const cache=readCache(stored,month,clock);
    const routes=[
      ["https://raw.githubusercontent.com/zqzess/openApiData/main/calendar_new/"+Y+"/"+Y+P(M)+".json","https://api.github.com/repos/zqzess/openApiData/contents/calendar_new/"+Y+"/"+Y+P(M)+".json?ref=main"],
      ["https://raw.githubusercontent.com/xuqssq/calendar/main/output/"+month+".json","https://api.github.com/repos/xuqssq/calendar/contents/output/"+month+".json?ref=main"]
    ];
    const load=async(key,urls,parse)=>{
      const old=cache[key],saved=old?.days[dateKey],prior=saved&&matchesLocal(saved)?saved:null;
      if(prior&&clock-old.checked<DAY)return {day:prior,cached:false};
      if(old&&clock-old.attempt<30*60000)return {day:prior,cached:!!prior};
      let days={...old?.days};
      for(let i=0;i<(options.fallback===false?1:urls.length);i++){
        try{
          const json=await getJson(urls[i],i===1),parsed={},last=new Date(Date.UTC(Y,M,0)).getUTCDate();
          for(let n=1;n<=last;n++){const d=validCalendarDay(parse(json,n));if(d)parsed[month+"-"+P(n)]=d}
          if(!Object.keys(parsed).length)throw Error("No valid days");
          const current=parsed[dateKey];
          if(current&&!matchesLocal(current))delete parsed[dateKey];
          days={...days,...parsed};
          if(parsed[dateKey]){
            cache[key]={days,checked:clock,attempt:clock};
            return {day:parsed[dateKey],cached:false};
          }
          throw Error("No valid date-matched day");
        }catch(e){log(key,i===0?"raw":"api",e)}
      }
      cache[key]={days,checked:old?.checked||0,attempt:clock};
      return {day:prior,cached:!!prior};
    };
    const [a,b]=await Promise.all([load("primary",routes[0],findPrimaryDay),load("secondary",routes[1],normalizeSecondaryDay)]);
    try{ctx.storage.setJSON(CAL_KEY,cache)}catch(_){}
    const p=a.day&&matchesLocal(a.day)?a.day:null,q=b.day&&matchesLocal(b.day)?b.day:null;
    today=mergeDay(p,q)||local||localFallback();
    const conflict=p&&q&&!match(p,q);
    sourceLabel=conflict?"主源（有差异）":p&&q?(a.cached||b.cached?"双源缓存":"双源"):p?(a.cached?"主源缓存":"主源"):q?(b.cached?"备用缓存":"备用源"):"本地";
    if(!p||!q)refreshAfter=new Date(Math.min(clock+30*60000,midnight)).toISOString();
    if(sourceLabel==="本地")log("both","fallback","no verified remote day");
  }
  if(typeof options.capture==="function")options.capture({date:dateKey,day:sourceLabel==="本地"?null:today,source:sourceLabel});
  const error=sourceLabel==="本地"?"远程黄历数据暂不可用":"";

  const lunarMonth = clean(today?.lMonth);
  const lunarDay = clean(today?.lDate);
  const lunar = lunarMonth && lunarDay ? `农历${lunarMonth}${lunarMonth.includes('月') ? '' : '月'}${lunarDay}` : '农历数据暂缺';
  const ganzhi = [today?.gzYear ? `${today.gzYear}年` : '', today?.gzMonth ? `${today.gzMonth}月` : '', today?.gzDate ? `${today.gzDate}日` : '']
    .filter(Boolean).join(' ');
  const animal = clean(today?.animal);
  const yi = normalizeList(today?.suit) || '暂无数据';
  const ji = normalizeList(today?.avoid) || '暂无数据';
  const term=termFromFestival(today?.term)||termFromFestival(today?.festivalList);
  const festival=mergeFestivalItems(term,today?.festivalList||today?.value,today?.term);
  const extra = [term, festival].filter(Boolean).join(' · ');
  const jiri = today?.jiri === true || String(today?.jiri || '') === '1';
  const details = today?.details || {};
  const chong = clean(details.chong);
  const sha = clean(details.sha);
  const clash = [chong ? `冲${chong}` : '', sha ? `煞${sha}` : ''].filter(Boolean).join(' · ');
  const star = clean(details.star);
  const fetus = clean(details.fetus);
  const pengzu = clean(details.pengzu);
  const twelve = clean(details.twelve);

  const header = (size = 15) => row([
    icon('calendar', C.gold, size + 1),
    text('每日黄历', size, 'heavy', C.main),
    spacer(),
    ...(sourceLabel === '本地' || sourceLabel.includes('缓存') ? [chip(sourceLabel === '本地' ? '本地' : '缓存', C.muted)] : jiri ? [chip('吉日', C.gold)] : [])
  ], 6);

  const infoRow = (label, value, color = C.sub, ico = null) => row([
    ...(ico ? [icon(ico, color, 12)] : []),
    text(label, 11, 'bold', C.muted, { width: 42, maxLines: 1 }),
    text(value, 12, 'medium', color, { flex: 1, maxLines: 1, minScale: 0.65 })
  ], 6);

  const yiJiBlock = (label, value, color, ico, maxLines) => ({
    type: 'stack', direction: 'row', alignItems: 'start', gap: 7,
    children: [
      { type: 'stack', direction: 'row', alignItems: 'center', gap: 3, width: 44, children: [
        icon(ico, color, 13), text(label, 13, 'heavy', color)
      ]},
      text(value, isLarge ? 13 : 12, 'medium', C.sub, { flex: 1, maxLines, minScale: 0.72 })
    ]
  });

  if (isSmall) {
    return {
      type: 'widget', refreshAfter, padding: 12, backgroundGradient: bg, url: 'calshow://',
      children: [
        header(13),
        spacer(9),
        row([
          text(D, 34, 'heavy', C.main),
          col([
            text(`${Y}年${M}月`, 11, 'bold', C.muted),
            text(`星期${WEEK}`, 11, 'bold', C.muted)
          ], 2),
          spacer()
        ], 7),
        spacer(5),
        text(`${lunar}${animal ? ` · ${animal}年` : ''}`, 11, 'bold', C.gold, { maxLines: 1, minScale: 0.72 }),
        spacer(9),
        row([icon('checkmark.circle.fill', C.yi, 11), text(`宜  ${yi}`, 10, 'medium', C.sub, { flex: 1, maxLines: 1, minScale: 0.65 })], 6),
        spacer(7),
        row([icon('xmark.circle.fill', C.ji, 11), text(`忌  ${ji}`, 10, 'medium', C.sub, { flex: 1, maxLines: 1, minScale: 0.65 })], 6),
        spacer(),
        text(extra || (error ? '黄历数据暂不可用' : ganzhi), 9, 'bold', extra ? C.cyan : C.muted, { maxLines: 1, minScale: 0.7 })
      ]
    };
  }

  if (isLarge) {
    return {
      type: 'widget', refreshAfter, padding: 16, backgroundGradient: bg, url: 'calshow://',
      children: [
        header(17),
        spacer(10),
        row([
          text(`${M}月${D}日`, 28, 'heavy', C.main),
          col([
            text(`星期${WEEK}`, 12, 'bold', C.muted),
            text(lunar, 13, 'heavy', C.gold)
          ], 3),
          spacer(),
          ...(extra ? [chip(extra, C.cyan)] : [])
        ], 8),
        spacer(9),
        infoRow('干支', ganzhi || '暂无数据', C.sub, 'circle.grid.cross.fill'),
        spacer(6),
        infoRow('生肖', animal ? `${animal}年` : '暂无数据', C.sub, 'hare.fill'),
        spacer(6),
        infoRow('冲煞', clash || '暂无数据', C.sub, 'arrow.left.arrow.right.circle.fill'),
        spacer(6),
        infoRow('星宿', star || '暂无数据', C.sub, 'sparkles'),
        spacer(10),
        { type: 'stack', height: 0.5, backgroundColor: C.divider, children: [] },
        spacer(10),
        yiJiBlock('宜', yi, C.yi, 'checkmark.circle.fill', 4),
        spacer(12),
        yiJiBlock('忌', ji, C.ji, 'xmark.circle.fill', 4),
        spacer(),
        ...((fetus || twelve || pengzu) ? [
          text([fetus ? `胎神 ${fetus}` : '', twelve, pengzu].filter(Boolean).join(' · '), 9, 'medium', C.muted, { maxLines: 1, minScale: 0.68 }),
          spacer(5)
        ] : []),
        text(sourceLabel === '本地' ? '本地历法兜底 · 宜忌等待远程恢复' : `数据来源 · ${sourceLabel === '预载' ? '已校验' : sourceLabel}`, 9, 'medium', C.muted, { maxLines: 1 })
      ]
    };
  }

  return {
    type: 'widget', refreshAfter, padding: 13, backgroundGradient: bg, url: 'calshow://',
    children: [
      header(15),
      spacer(9),
      row([
        text(`${Y}年${M}月${D}日 星期${WEEK}`, 15, 'heavy', C.main),
        spacer(),
        text(lunar, 11, 'bold', C.gold, { maxLines: 1, minScale: 0.72 })
      ]),
      spacer(7),
      ...(ganzhi ? [text(`${ganzhi}${animal ? ` · ${animal}年` : ''}`, 11, 'medium', C.muted, { maxLines: 1, minScale: 0.72 })] : []),
      spacer(9),
      yiJiBlock('宜', yi, C.yi, 'checkmark.circle.fill', 2),
      spacer(9),
      yiJiBlock('忌', ji, C.ji, 'xmark.circle.fill', 2),
      spacer(),
      row([
        text(extra || clash || (sourceLabel === '本地' ? '本地历法兜底' : '今日黄历'), 9, 'bold', (extra || clash) ? C.cyan : C.muted, { maxLines: 1, minScale: 0.72 }),
        spacer(),
        text(`${P(now.getUTCHours())}:${P(now.getUTCMinutes())}`, 9, 'bold', C.muted)
      ])
    ]
  };
}
