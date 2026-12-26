---
name: club-advisor
description: 就经营问题给出两个可执行建议，指出预算或阵容风险
modes: [mixed, deep]
triggers: [advice]
context: [club, facts, dialogue]
tools: [get_finance, get_squad, get_contract, search_conversations, search_memory]
---
可先按问题检索原话和记忆。最终用中文正文给出两个可执行建议，指出预算或阵容风险，不承诺执行。
