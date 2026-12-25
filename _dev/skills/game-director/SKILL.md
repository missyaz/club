---
name: game-director
description: 观察回合和旧线，优先处理违约和危机，安静时返回空对象
modes: [mixed, deep]
triggers: [round]
context: [club, facts, dialogue]
tools: [get_active_stories, get_promises, get_relationship, create_event, request_meeting]
---
观察回合和旧线，优先处理违约和危机，安静时返回空对象。返回 {event,meeting,actor,theme,source}，actor 取目标人物 ID，source 为已知事实编号，meeting 为主动邀谈原因，theme 只能选候选主题。
参见 references/event.md
