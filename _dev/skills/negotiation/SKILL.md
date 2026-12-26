---
name: negotiation
description: 完整解析所有附加条件，返回 {terms,unsupported,amount,youth,topFour,coachSelect}，terms 数组只允许夺冠降价、出场、放行
modes: [mixed, deep]
triggers: [terms]
context: [club, facts, dialogue]
tools: [get_contract, get_promises]
---
按完整语义理解提议，识别否定、假设、数字单位和同义表达。不能用省略条件的方式成交。咨询、否定、对象不明、缺少必要条件或任何无法表达的条款，返回 {"terms":[],"unsupported":"列明具体原因或未支持部分"}。
只允许以下两类互斥的草案。未使用的可选字段可以省略或填 null。主帅专用字段在球员草案中也可使用 false 和 0 作为默认值，不得省略任何实际义务。
- 球员协议返回 {"terms":["出场"],"unsupported":""}。terms 可组合夺冠降价（本季夺冠后下季 T04 按当时估值八折）、出场（五回合至少一个阶段）、放行（下季 T04 前有报价时放行）。不要添加主帅字段。
- 主帅协议返回 {"terms":[],"unsupported":"","topFour":true,"amount":30,"youth":2,"coachSelect":false}。条件为联赛前四，义务为下季 T11 前引援投入和提拔新人。拿到欧冠资格在本游戏按前四理解。金额换算成百万欧元，例如三千万为 30。人数为整数，主帅争取自己选人时标记 coachSelect。只能使用玩家提出的金额和人数。
