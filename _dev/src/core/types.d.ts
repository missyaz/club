// 浏览器脚本共享同一作用域；这里只声明类型，不向单文件产物注入代码。
// FM 的国家编号与世界声望仅对有来源数据的球员提供。
interface InternationalProfile {
  nation?: number;
  renown?: number;
}
interface PlayerIdentity extends InternationalProfile {
  player_id: string;
  source_uid: string | number;
  source_club_name: string | null;
  name: string;
  position: string;
  pos_prof?: Record<string, number>;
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
  club_tags?: string[];
  league_tags?: string[];
  archetype_tags?: string[];
  subject?: string;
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
  build(state: any, payload?: any): { text: string; args?: any } | null;
  options: {
    label: string | ((state: any, args: any) => string);
    hint: string | ((state: any, args: any) => string);
    can?: (state: any, args: any) => boolean;
    resolve(state: any, args: any): { text: string; tone: string };
  }[];
}
interface SaleOffer {
  id: string;
  kind: "cash" | "structured" | "sellon";
  buyer: string;
  clubId?: string;
  total: number;
  immediate: number;
  chance: number;
  label: string;
  futureSellOn?: number;
  resaleShare?: number;
  buybackPrice?: number;
  wageSubsidyPct?: number;
  subsidyCost?: number;
  withdrawn?: boolean;
  countered?: boolean;
  origin?: "listing" | "incoming" | "domino" | "release";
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
  | "nation"
  | "renown"
  | "name"
  | "position"
  | "pos_prof"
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

interface DbPlayerRecord extends InternationalProfile {
  player_id: string;
  source_uid: number;
  source_club_name: string | null;
  name: string;
  position: string;
  pos_prof?: Record<string, number>;
  age: number;
  ability: number;
  potential: number;
  market_value_m: number;
  wage_k: number;
  contract_years: number;
  role_promise: string;
  tactic_tags: string[];
  traits: string[];
  potential_range?: { lo: number; hi: number } | null;
  is_newgen?: boolean;
}

interface DbVeteranRecord extends DbPlayerRecord {
  offer_wage_k: number;
  free_agent_note: string;
}

interface DbStaffMember {
  source_uid: number | string;
  name: string;
  level: number;
  trait: string;
}

interface DbStaffCandidate {
  id: string;
  source_uid: number | string;
  role: string;
  name: string;
  level: number;
  trait: string;
  signing_fee_m: number;
  flavor: string;
  is_newgen: boolean;
}

interface DbClubStyle {
  color: string;
  ink: string;
  glyph: string;
  short: string;
  code: string;
}

interface DbClubRecord {
  club_id: string;
  source_uid?: number;
  league: string;
  reputation?: number;
  display_name: string;
  archetype_hint: string;
  difficulty: string;
  owner_archetype?: string;
  style?: DbClubStyle;
  board: {
    goal_label: string;
    target_max_rank: number;
    sack_trigger_rank: number;
    initial_trust: number;
    owner_style: string;
  };
  finance: {
    transfer_budget_m: number;
    wage_cap_k: number;
    current_wage_k: number;
    ffp_margin_m: number;
    sponsor_deal_m: number;
  };
  locker_room_stability: number;
  current_coach: {
    coach_id: string;
    source_uid: number | string;
    name: string;
    archetype_hint: string;
    tactic: string;
    formation?: string;
    formationPool?: string[];
    ability: number;
    ambition: number;
    power: number;
    relation: number;
    kickback_risk: number;
    contract_years: number;
    release_clause_m: number;
  };
  staff: {
    chief_scout: DbStaffMember;
    cfo: DbStaffMember;
    medical: DbStaffMember;
    youth: DbStaffMember;
    pr: DbStaffMember;
    [key: string]: DbStaffMember;
  };
  core_squad: DbPlayerRecord[];
  youth_candidates: DbPlayerRecord[];
}

interface GameMarketTarget {
  player_id: string;
  source_uid: number;
  source_club_name: string | null;
  name: string;
  position: string;
  pos_prof?: Record<string, number>;
  age: number;
  scouted_ability_range: string;
  true_ability: number;
  potential: number;
  asking_fee_m: number;
  fair_value_m: number;
  market_value_m: number;
  desired_wage_k: number;
  desired_role: string;
  club_patience: number;
  agent_patience: number;
  tactic_tags: string[];
  traits: string[];
  is_kickback_trap?: boolean;
  hidden_injury_risk?: boolean;
  note: string;
}

interface CoachCandidate {
  coach_id: string;
  source_uid: string | number;
  name: string;
  archetype_hint: string;
  tactic: string;
  formation?: string;
  formationPool?: string[];
  ability: number;
  ambition: number;
  initial_power: number;
  kickback_risk: number;
  asking_wage_m_year: number;
  release_clause_m: number;
  is_newgen?: boolean;
}

interface GameDatabase {
  schema_version: string;
  game_title: string;
  notes: {
    domestic: {
      top: string;
      lower: string;
      size: number;
      lowerSize?: number;
      bonus: number;
    }[];
    currency_unit: string;
    name_policy: string;
    tactic_enum: string[];
    formation_enum?: string[];
    role_enum: string[];
    wage_room_policy: string;
    source_files: string[];
    market_pricing_policy: string;
    scouting_policy: string;
    veteran_wage_policy: string;
  };
  leagues?: string[];
  featured_giant_club_ids?: string[];
  clubs: DbClubRecord[];
  transfer_market_pool: GameMarketTarget[];
  free_agent_coaches: CoachCandidate[];
  prospect_pool: Record<string, DbPlayerRecord[]>;
  veteran_free_agents: DbVeteranRecord[];
  staff_pool?: Record<string, DbStaffCandidate[]>;
}

interface LogoSpriteMeta {
  tileW: number;
  tileH: number;
  cols: number;
  rows: number;
  count: number;
  index: Record<string, number>;
}
