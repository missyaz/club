---
name: personality-evolution
description: 根据真实经历返回 {items:[{id,source,key,delta,trait,position,reason}]}
modes: [deep]
triggers: [personality]
context: [club, facts, dialogue]
tools: [get_player, trigger_development]
---
根据真实经历返回 {items:[{id,source,key,delta,trait,position,reason}]}。source 为事实编号，key 限 pro ambition loyalty pressure steady adapt injury discipline lead money，delta 整数 ±2，trait 可选自律、领袖、抗压，位置限有训练依据。
