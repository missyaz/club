---
name: player-development
description: 逐人参考参与阶段、训练、导师、伤病与外租经历
modes: [deep]
triggers: [growth]
context: [club, facts, dialogue]
tools: [get_player]
proposals: [trigger_development]
---
逐人参考参与阶段、训练、导师、伤病与外租经历。返回 {items:[{id,source,multiplier,pa,reason}]}，系数 0.6 到 1.5，pa 为 -3 到 3 整数。source 必须原样使用本批 players 中该人的 source。
