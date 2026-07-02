// Worker-shared module: relative imports only.
// Post-AI automation. Rules run after classification, evaluated top-to-bottom
// TWICE (so a rule that sets a value can trigger a later rule that matches on
// it). Single-value actions (type/vendor/expiry) OVERRIDE the AI, first-match
// wins; multi-value actions (categories/users/tags) accumulate. Conditions
// test the four prototype fields: document type, extracted text, amount, vendor.
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import {
  categories,
  documentCategories,
  documentOwners,
  documentTags,
  documentTypeLinks,
  documentTypes,
  documents,
  owners,
  rules,
} from "../db/schema";
import { getSection } from "../settings";
import { matchOrCreateNamed, matchOrCreateTag } from "../taxonomy";

export type ConditionField = "type" | "text" | "amount" | "vendor";
export type ConditionOp = "is" | "is_not" | "contains" | "between";
export type Condition = { field: ConditionField; op: ConditionOp; value: string; value2?: string };

export type ActionKind = "set_type" | "set_vendor" | "set_expiry" | "add_categories" | "add_users" | "add_tags";
export type ExpiryUnit = "days" | "months" | "years";
export type Action = { kind: ActionKind; value?: string; amount?: number; unit?: ExpiryUnit };

export type MatchLogic = "all" | "any";

const CONDITION_FIELDS: ConditionField[] = ["type", "text", "amount", "vendor"];
const TEXT_OPS: ConditionOp[] = ["is", "is_not", "contains"];
const AMOUNT_OPS: ConditionOp[] = ["is", "is_not", "between"];
const ACTION_KINDS: ActionKind[] = ["set_type", "set_vendor", "set_expiry", "add_categories", "add_users", "add_tags"];
const EXPIRY_UNITS: ExpiryUnit[] = ["days", "months", "years"];

// ---- validation (used by the API before storing) ----------------------------
export function sanitizeConditions(raw: unknown): Condition[] {
  if (!Array.isArray(raw)) return [];
  const out: Condition[] = [];
  for (const c of raw) {
    const field = (c as Condition)?.field;
    const op = (c as Condition)?.op;
    if (!CONDITION_FIELDS.includes(field)) continue;
    const validOps = field === "amount" ? AMOUNT_OPS : TEXT_OPS;
    if (!validOps.includes(op)) continue;
    const value = String((c as Condition)?.value ?? "").trim();
    if (!value) continue;
    const cond: Condition = { field, op, value };
    if (op === "between") {
      const value2 = String((c as Condition)?.value2 ?? "").trim();
      if (!value2) continue;
      cond.value2 = value2;
    }
    out.push(cond);
  }
  return out;
}

export function sanitizeActions(raw: unknown): Action[] {
  if (!Array.isArray(raw)) return [];
  const out: Action[] = [];
  for (const a of raw) {
    const kind = (a as Action)?.kind;
    if (!ACTION_KINDS.includes(kind)) continue;
    if (kind === "set_expiry") {
      const amount = Number((a as Action)?.amount);
      const unit = (a as Action)?.unit;
      if (!Number.isFinite(amount) || amount <= 0 || !EXPIRY_UNITS.includes(unit as ExpiryUnit)) continue;
      out.push({ kind, amount: Math.round(amount), unit: unit as ExpiryUnit });
    } else {
      const value = String((a as Action)?.value ?? "").trim();
      if (!value) continue;
      out.push({ kind, value });
    }
  }
  return out;
}

// ---- evaluation -------------------------------------------------------------
type State = {
  type: string | null;
  vendor: string | null;
  text: string | null;
  amount: string | null;
};

function evalCondition(c: Condition, s: State): boolean {
  if (c.field === "amount") {
    const a = s.amount == null ? NaN : Number(s.amount);
    if (Number.isNaN(a)) return false;
    if (c.op === "between") {
      const lo = Number(c.value);
      const hi = Number(c.value2);
      return Number.isFinite(lo) && Number.isFinite(hi) && a >= lo && a <= hi;
    }
    const v = Number(c.value);
    if (!Number.isFinite(v)) return false;
    return c.op === "is" ? a === v : a !== v;
  }
  const haystack = ((c.field === "type" ? s.type : c.field === "vendor" ? s.vendor : s.text) ?? "").toLowerCase();
  const needle = c.value.toLowerCase();
  if (c.op === "contains") return haystack.includes(needle);
  if (c.op === "is") return haystack === needle;
  return haystack !== needle; // is_not
}

function ruleMatches(rule: typeof rules.$inferSelect, s: State): boolean {
  const conds = rule.conditions as Condition[];
  if (!Array.isArray(conds) || conds.length === 0) return false;
  const results = conds.map((c) => evalCondition(c, s));
  return rule.matchLogic === "any" ? results.some(Boolean) : results.every(Boolean);
}

const splitNames = (v?: string) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

function addToDate(base: string, amount: number, unit: ExpiryUnit): string {
  const d = new Date(`${base}T12:00:00Z`);
  if (unit === "days") d.setUTCDate(d.getUTCDate() + amount);
  else if (unit === "months") d.setUTCMonth(d.getUTCMonth() + amount);
  else d.setUTCFullYear(d.getUTCFullYear() + amount);
  return d.toISOString().slice(0, 10);
}

// Built-in defaults, seeded on first run so a fresh instance is useful
// immediately. Editable/deletable like any rule.
export const DEFAULT_RULES: { name: string; matchLogic: MatchLogic; conditions: Condition[]; actions: Action[] }[] = [
  {
    name: "Passports → Identity",
    matchLogic: "all",
    conditions: [{ field: "text", op: "contains", value: "PASSPORT" }],
    actions: [
      { kind: "set_type", value: "Identity" },
      { kind: "add_categories", value: "Passport" },
      { kind: "add_tags", value: "identity" },
    ],
  },
  {
    name: "Warranty receipts → 1-year warranty",
    matchLogic: "all",
    conditions: [
      { field: "type", op: "is", value: "Receipt" },
      { field: "text", op: "contains", value: "warranty" },
    ],
    actions: [
      { kind: "set_expiry", amount: 1, unit: "years" },
      { kind: "add_tags", value: "warranty" },
    ],
  },
];

export async function seedDefaultRules(): Promise<void> {
  const existing = await db.select({ name: rules.name }).from(rules);
  const have = new Set(existing.map((r) => r.name.toLowerCase()));
  let order = existing.length;
  for (const r of DEFAULT_RULES) {
    if (have.has(r.name.toLowerCase())) continue;
    await db.insert(rules).values({
      name: r.name, matchLogic: r.matchLogic, conditions: r.conditions, actions: r.actions, sortOrder: order++,
    });
  }
}

export type RulesOutcome = { appliedNames: string[] };

export async function applyRules(documentId: number): Promise<RulesOutcome> {
  const enabled = await db
    .select()
    .from(rules)
    .where(eq(rules.enabled, true))
    .orderBy(asc(rules.sortOrder), asc(rules.id));
  if (enabled.length === 0) return { appliedNames: [] };

  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId)).limit(1);
  if (!doc) return { appliedNames: [] };

  const [typeRow] = await db
    .select({ name: documentTypes.name })
    .from(documentTypeLinks)
    .innerJoin(documentTypes, eq(documentTypeLinks.typeId, documentTypes.id))
    .where(eq(documentTypeLinks.documentId, documentId))
    .limit(1);

  const general = await getSection<{ timezone?: string }>("general");
  const tz = general.timezone ?? "UTC";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

  // effective state (AI values as the base; mutated across passes for chaining)
  const state: State = { type: typeRow?.name ?? null, vendor: doc.vendor, text: doc.extractedText, amount: doc.amount };

  // pending changes to persist
  let typeOverride: string | null = null;
  let vendorOverride: string | null = null;
  let expiryOverride: string | null = null;
  const addCategories = new Set<string>();
  const addUsers = new Set<string>();
  const addTags = new Set<string>();
  const appliedIds = new Set<number>();

  function apply(a: Action) {
    switch (a.kind) {
      case "set_type":
        if (typeOverride === null && a.value) { typeOverride = a.value; state.type = a.value; }
        break;
      case "set_vendor":
        if (vendorOverride === null && a.value) { vendorOverride = a.value; state.vendor = a.value; }
        break;
      case "set_expiry":
        if (expiryOverride === null && a.amount) {
          expiryOverride = addToDate(doc.documentDate ?? today, a.amount, a.unit ?? "years");
        }
        break;
      case "add_categories":
        for (const n of splitNames(a.value)) addCategories.add(n);
        break;
      case "add_users":
        for (const n of splitNames(a.value)) addUsers.add(n);
        break;
      case "add_tags":
        for (const n of splitNames(a.value)) addTags.add(n.toLowerCase());
        break;
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const rule of enabled) {
      if (ruleMatches(rule, state)) {
        appliedIds.add(rule.id);
        for (const a of rule.actions as Action[]) apply(a);
      }
    }
  }

  if (appliedIds.size === 0) return { appliedNames: [] };

  const docSet: Partial<typeof documents.$inferInsert> = { updatedAt: new Date() };
  if (vendorOverride !== null) docSet.vendor = vendorOverride;
  if (expiryOverride !== null) docSet.expiryDate = expiryOverride;

  if (typeOverride !== null) {
    const typeId = await matchOrCreateNamed(documentTypes, typeOverride);
    await db.delete(documentTypeLinks).where(eq(documentTypeLinks.documentId, documentId));
    await db.insert(documentTypeLinks).values({ documentId, typeId }).onConflictDoNothing();
  }
  for (const name of addCategories) {
    const id = await matchOrCreateNamed(categories, name);
    await db.insert(documentCategories).values({ documentId, categoryId: id }).onConflictDoNothing();
  }
  for (const name of addUsers) {
    const id = await matchOrCreateNamed(owners, name);
    await db.insert(documentOwners).values({ documentId, ownerId: id }).onConflictDoNothing();
  }
  for (const name of addTags) {
    const id = await matchOrCreateTag(name);
    await db.insert(documentTags).values({ documentId, tagId: id }).onConflictDoNothing();
  }

  const appliedNames = enabled.filter((r) => appliedIds.has(r.id)).map((r) => r.name);
  docSet.rulesAppliedAt = new Date();
  docSet.appliedRules = appliedNames;
  await db.update(documents).set(docSet).where(eq(documents.id, documentId));

  await db.update(rules).set({ hitCount: sql`${rules.hitCount} + 1` }).where(inArray(rules.id, [...appliedIds]));

  return { appliedNames };
}
