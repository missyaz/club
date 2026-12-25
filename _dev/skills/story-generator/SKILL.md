---
name: story-generator
description: 按素材创作事件，返回 {event}
modes: [mixed, deep]
triggers: [story]
context: [club, facts, dialogue]
tools: [get_squad, get_active_stories, create_event]
---
按素材创作事件，返回 {event}。任务为润色时只返回 {intro}，不得新增姓名、数字、结果和承诺。
参见 references/event.md
