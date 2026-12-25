// 浏览器脚本共享同一作用域；这里只声明类型，不向单文件产物注入代码。
interface PlayerIdentity {
  player_id: string;
  source_uid: string | number;
  source_club_name: string;
  name: string;
  position: string;
  age: number;
  ability: number;
  potential: number;
  market_value_m: number;
  wage_k: number;
  contract_years: number;
  role_promise: string;
  tactic_tags: string[];
  traits: string[];
  sourceId: string;
  hiddenInjury: boolean;
  injuryRevealed: boolean;
  injuredRounds: number;
  origin?: string;
  signedSeason?: number;
  isProspect?: boolean;
  sellOnPercent?: number;
  releaseClause?: boolean;
  bonusClause?: boolean;
  bonusAmount?: number;
}
interface RealPlayer extends PlayerIdentity {}
interface GeneratedPlayer extends PlayerIdentity {
  potential_range: { lo: number; hi: number };
  hidden_injury_risk: boolean;
  is_newgen: true;
}
// 事件选项允许固定文案或按存档生成文案，can 仅在存在条件时提供。
interface EventDefinition {
  id: string;
  no: number;
  category: string;
  tag: string;
  title: string;
  rounds: number[];
  cooldown: number;
  priority?: number;
  weight: number | ((state: any) => number);
  when(state: any): boolean;
  build(state: any, payload?: any): { text: string; args?: any };
  options: {
    label: string | ((state: any, args: any) => string);
    hint: string | ((state: any, args: any) => string);
    can?: (state: any, args?: any) => boolean;
    resolve(state: any, args?: any): { text: string; tone: string };
  }[];
}
interface SaleOffer {
  id: string;
  kind: "cash" | "structured" | "sellon";
  buyer: string;
  total: number;
  immediate: number;
  chance: number;
  label: string;
  futureSellOn?: number;
  desc?: string;
}
interface ChatRequest {
  model: string;
  messages: { role: string; content: string }[];
  temperature: number;
  max_tokens: number;
  response_format?: { type: "json_object" };
}
declare var FD_ENGINE: typeof Engine;
declare var FD_AI: typeof FD_AI_API;

// 数据库记录只包含基础属性，签约时才补齐赛季和合同运行状态。
type PlayerSource = Pick<
  PlayerIdentity,
  | "source_uid"
  | "name"
  | "position"
  | "age"
  | "ability"
  | "potential"
  | "market_value_m"
  | "wage_k"
  | "tactic_tags"
  | "traits"
> &
  Partial<
    Pick<PlayerIdentity, "source_club_name" | "contract_years" | "role_promise">
  >;
interface PlayerOptions {
  player_id?: string;
  extraTraits?: string[];
  wage_k?: number;
  contract_years?: number;
  role_promise?: string;
  origin?: string;
  isProspect?: boolean;
}

// 运行时数据库结构来自实际 JSON；转会池中的两个风险标记均为可选字段。
type GameDatabaseFile = typeof import("../../../clubs_database.json");
type GameMarketTarget = Omit<
  GameDatabaseFile["transfer_market_pool"][number],
  "is_kickback_trap" | "hidden_injury_risk"
> & {
  is_kickback_trap?: boolean;
  hidden_injury_risk?: boolean;
};
type GameDatabase = Omit<GameDatabaseFile, "transfer_market_pool"> & {
  transfer_market_pool: GameMarketTarget[];
};

type CoachCandidate = Omit<
  GameDatabaseFile["free_agent_coaches"][number],
  "source_uid"
> & {
  source_uid: string | number;
  is_newgen?: boolean;
};
