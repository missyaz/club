---
name: negotiation
description: 完整解析所有附加条件，返回 {terms,unsupported,amount,youth,topFour,coachSelect}，terms 数组只允许夺冠降价、出场、放行
modes: [mixed, deep]
triggers: [terms]
context: [club, facts, dialogue]
tools: [get_contract, get_promises]
---
完整解析所有附加条件，返回 {terms,unsupported,amount,youth,topFour,coachSelect}，terms 数组只允许夺冠降价、出场、放行。进前四后下季拨款单位百万欧元，培养人数为整数。不支持部分原样写入 unsupported，完整时填空串。
