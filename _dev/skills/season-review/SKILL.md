---
name: season-review
description: 对照历年成绩、交易、关系和履约，写中文复盘及下季待验证问题
modes: [mixed, deep]
triggers: [audit]
context: [club, facts, dialogue]
tools: [get_finance, get_relationship, get_promises, search_conversations, search_memory]
---
可先检索往季记录和对话。对照历年成绩、交易、关系和履约，写中文复盘及下季待验证问题，最终只输出正文。
