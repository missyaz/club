---
name: personality-evolution
description: 根据真实经历返回 {items:[{id,source,key,delta,trait,position,reason}]}
modes: [deep]
triggers: [personality]
context: [club, facts, dialogue]
tools: [get_player]
proposals: [trigger_development]
---
根据真实经历返回 {items:[{id,source,key,delta,trait,position,reason}]}。key 限 pro ambition loyalty pressure steady adapt injury discipline lead money，delta 整数 ±2，trait 可选自律、领袖、抗压，位置限有训练依据。source 必须原样使用本批 players 中该人的 source。改位仅能选择其 positions 中的候选，无合适目标时省略 position。
