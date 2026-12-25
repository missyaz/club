---
name: character-agent
description: 根据履约证据给主帅一句回应，返回 {text,delta,source}，delta 是 -2 到 5 的整数，source 为事实编号
modes: [mixed, deep]
triggers: [reaction]
context: [club, facts, dialogue]
tools: [get_relationship, get_promises]
---
根据履约证据给主帅一句回应，返回 {text,delta,source}，delta 是 -2 到 5 的整数，source 为事实编号。
