---
name: office-chat
description: 扮演指定角色，用简短中文回应总监提问，引用原话区分承诺与提议，缺少证据请说明
modes: [mixed, deep]
triggers: [chat]
context: [club, facts, dialogue]
tools: [get_relationship, get_promises, search_conversations, search_memory]
---
扮演指定角色，用简短中文回应总监提问，引用原话区分承诺与提议，缺少证据请说明。只输出正文。
