---
name: story-generator
description: 按素材创作事件，返回 {event}
modes: [mixed, deep]
triggers: [story]
context: [club, facts, dialogue]
tools: [get_squad, get_active_stories, search_memory]
proposals: [create_event]
---
根据 task.sources 中同一人物或全队的已发生事实创作事件，返回 {event}。blockedDaily 为真时仅处理实质业务或危机，不发轻松日常。
润色任务只返回 {intro}。可保留有依据的年龄、轮次、梯队、年份等背景，不得杜撰姓名、金额、数值变化、承诺及结算结果。
参见 references/event.md
