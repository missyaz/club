---
name: market-valuation
description: 仅按尚未计价的位置供需估价
modes: [deep]
triggers: [price]
context: [club, facts, dialogue]
tools: [get_contract]
---
仅使用提供的位置供需信息，不能重复计价。按 market 逐项返回 {items:[{id,factor,source,reason,wage,will}]}，系数 0.7 到 1.5，source 为提供的市场依据，wage 限降低/维持/提高，will 限拒绝/观望/愿意。reason 必须从“同位置供应”“本队同位置人数”中只选一项，禁止叠加年龄、能力、工资或其他已计价因素。
