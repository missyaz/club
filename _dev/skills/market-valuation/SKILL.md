---
name: market-valuation
description: 仅使用新增供需、紧迫或旧怨信息，不能重复计价
modes: [deep]
triggers: [price]
context: [club, facts, dialogue]
tools: [get_contract]
---
仅使用新增供需、紧迫或旧怨信息，不能重复计价。按 market 逐项返回 {items:[{id,factor,source,reason,wage,will}]}，系数 0.7 到 1.5，source 为提供的市场依据，wage 限降低/维持/提高，will 限拒绝/观望/愿意。
