---
name: character-agent
description: 结合主帅履约记录和本次支持原话，给出主帅回应及关系变化提案
modes: [mixed, deep]
triggers: [reaction]
context: [club, facts, dialogue]
tools: [get_relationship, get_promises]
---
主帅回应本次支持，返回 {text,delta,source}。delta 为 −2 到 5 的整数，由本地规则决定是否采用。
若援引协议，source 必须原样引用 task.evidence.settlements 中现任主帅的结算编号，仅限 promise-settled 或 promise-broken。
没有已结算协议也可以根据本次原话的诚意、语气及当前关系作反应，source 须原样复制 task.evidence.supportSource。不得推断发生过履约或违约。两类依据都没有时省略 source 和 delta。
