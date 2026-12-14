export interface Card {
  id: number;
  name: string;
  text: string;
  textRaw?: string;
  textAlt?: string[];
  token?: boolean;
  nonBg?: boolean;
  noGold?: boolean;
  size?: 'small' | 'large';
  cost?: number | string | null;
  before?: string;
  oldTier?: number;
  oldAttack?: number | null;
  oldHealth?: number | null;
  changesDetail?: Array<{ field: string; oldValue?: string | number | null; newValue?: string | number | null }>;
  note?: string;
  disabled?: boolean;
  disabledScope?: 'duos' | 'hero-power' | 'double-speed';
  disabledReason?: string;
  armorSolo?: number;
  armorDuos?: number;
  oldArmorSolo?: number;
  oldArmorDuos?: number;
  related?: Array<{ id: number; name: string; cost?: number | null }>;
  flavor?: string;
  tier: number;
  type: string;
  typeId?: number | null;
  attack: number | null;
  health: number;
  keywordIds: number[];
  minionTypeId?: number;
  minionTypeIds: number[];
  hero?: boolean;
  quest?: boolean;
  reward?: boolean;
  duosOnly?: boolean;
  solosOnly?: boolean;
  childIds?: number[];
  image?: string;
  imageGold?: string;
  artOld?: boolean;
  artOldGold?: boolean;
  artist?: string;
  slug?: string;
  removed?: boolean;
  removedSection?: string;
}

export interface Override {
  status?: string;
  isNew?: boolean;
  isReturning?: boolean;
  isChanged?: boolean;
  sections?: string[];
  section?: string;
  heroText?: string;
  source?: string;
}

export interface ChangedEntry {
  id: number;
  name: string;
  section?: string;
  changeType?: string;
  before?: string;
  after?: string;
  beforeHtml?: string;
  afterHtml?: string;
  oldStats?: Array<number | null>;
  newStats?: Array<number | null>;
  fields?: string[];
  changesDetail?: Array<{ field: string; oldValue?: string | number | null; newValue?: string | number | null }>;
  beforeImageId?: string | number;
  afterImageId?: string | number;
  note?: string;
  source?: string;
}

export interface Snapshot {
  dataVersion: number;
  version: number;
  patch: string;
  season: string;
  seasonState: string;
  cardCount: number;
  imageCount: number;
  fetchedAt: string;
  note?: string;
}

export interface MinionType {
  id: number;
  name: string;
  name_en: string;
}

export interface Keyword {
  id: number;
  name: string;
  name_en: string;
}

export interface Dicts {
  minionTypes: MinionType[];
  filter: { keyword_list: Keyword[] };
  cardTypes?: Array<{ id: number; name: string }>;
}

export interface PoolCard {
  pool: 'timewarp' | 'buddy';
  name: string;
  dbfId: number;
  type: string;
  tier: number;
  attack: number | null;
  health: number | null;
  text: string;
  textHtml?: string;
  textAlt?: string[];
  minionTypeId?: number;
  minionTypeIds?: number[];
  section?: string;
  changeType?: string;
  size?: string;
  cost?: number | string | null;
  before?: string;
  oldTier?: number;
  oldAttack?: number | null;
  oldHealth?: number | null;
  changesDetail?: Array<{ field: string; oldValue?: string | number | null; newValue?: string | number | null }>;
  note?: string;
  disabled?: boolean;
  disabledScope?: 'duos' | 'hero-power' | 'double-speed';
  disabledReason?: string;
  hasImage?: boolean;
  owner?: string;
}

export interface RatingSummary {
  cardId: number;
  version: string;
  count: number;
  avg: number;
  distribution: Record<string, number>;
  mine?: { score: number; body?: string; updatedAt: string } | null;
}

export interface RatingItem {
  userId: number;
  username: string;
  role: string;
  score: number;
  body: string;
  updatedAt: string;
  likes: number;
  liked: boolean;
}

export interface Comment {
  id: number;
  cardId: number;
  version: string;
  parentId: number | null;
  content: string;
  status: string;
  createdAt: string;
  likes: number;
  liked: boolean;
  user: { id: number; username: string; role: string };
}

export interface ForumPost {
  id: number;
  category: string;
  title: string;
  content: string;
  views: number;
  likes: number;
  liked: boolean;
  comments: number;
  createdAt: string;
  updatedAt: string;
  user: { id: number; username: string; role: string };
}

export interface ForumComment {
  id: number;
  postId: number;
  parentId: number | null;
  content: string;
  createdAt: string;
  likes: number;
  liked: boolean;
  user: { id: number; username: string; role: string };
}

export interface User {
  id: number;
  email: string;
  username: string;
  role: 'user' | 'admin' | 'super_admin';
  status: string;
  avatar?: string | null;
  bio?: string | null;
  createdAt?: string;
}

export type TabKey =
  | 'minion'
  | 'tavern'
  | 'spell'
  | 'trinket'
  | 'anomaly'
  | 'reward'
  | 'hero'
  | 'timewarp'
  | 'buddy';

export interface PatchCard {
  id: number;
  name: string;
  cardType: string;
  changeType: string;
  section?: string;
  tier: number | null;
  attack: number | null;
  health: number | null;
  minionTypes: string[];
  keywords: string[];
  text: string;
  oldText?: string;
  oldTier?: number | null;
  oldAttack?: number | null;
  oldHealth?: number | null;
  manaCost?: number;
  cost?: number | string | null;
  armorSolo?: number;
  armorDuos?: number;
  oldArmorSolo?: number;
  oldArmorDuos?: number;
  disabled?: boolean;
  disabledReason?: string;
  tip?: string;
}

export interface PatchSection {
  id: string;
  label: string;
  changeType: string;
  cards: number[];
  items?: string[];
  count?: number;
}

export interface PatchHighlight {
  id: string;
  title?: string;
  text?: string;
  items?: Array<{ name: string; text: string; cards?: number[] }>;
  cards?: number[];
}

export interface HsbgPatch {
  patch: string;
  season?: string;
  intro?: string;
  summary: Record<string, number>;
  sections: PatchSection[];
  stayingIds: number[];
  cards: PatchCard[];
  highlights?: PatchHighlight[];
}

export interface PatchMeta {
  patch: string;
  launch?: string;
  status?: string;
  reviewed?: string;
  overview?: Array<{ title: string; text: string }>;
}

export interface ListItem {
  id: number;
  name: string;
  type?: string;
  tier: number;
  attack: number | null;
  health: number | null;
  text?: string;
  before?: { tier: number; attack: number | null; health: number | null; text?: string };
  after?: { tier: number; attack: number | null; health: number | null; text?: string };
}

export interface ListsData {
  version: number;
  baseVersion: number;
  counts: Record<string, number>;
  added: ListItem[];
  adjusted: ListItem[];
  removed: ListItem[];
  returning: ListItem[];
  hasBase: boolean;
  basePoolRestricted: boolean;
}

export interface Mechanic {
  id: string;
  name: string;
  status: string;
  season?: string;
  desc: string;
  count: number;
  newCount: number;
  aliases?: string[];
  cards: Array<{ id: number; name: string; tier: number; type: string }>;
}






