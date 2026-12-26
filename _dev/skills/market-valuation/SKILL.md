---
name: market-valuation
description: 仅按尚未计价的位置供需估价
modes: [deep]
triggers: [price]
context: [club, facts, dialogue]
tools: [get_contract]
---
逐项阅读 task.market。buy 为引援，sell 为出售。reference_m 是本地参考价（百万欧元），wage_k 为期望或现有周薪（千欧元），contract_years 是剩余年限，null 表示未知。能力区间和意愿仅供理解交易背景，未表态不能推断为已经接受或拒绝。get_contract 可核对本批人物的周薪和合同年限。

按原顺序返回 {items:[{id,factor,source,reason,wage,will}]}。每项 id 和 source 原样照抄。factor 为 0.7 到 1.5，wage 限降低、维持、提高，will 限拒绝、观望、愿意。只有同位置供需能调整参考价，其他个人条件、已有折扣及外部传言不得重复计价。

reason 用不超过 120 字的中文短句说明 source 中的供需如何影响谈判。例如“同位置替代人选较少，买方议价空间有限”。不能编造出价、伤病或其他未提供的事实。
