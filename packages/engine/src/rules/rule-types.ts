/**
 * Serializable, zero-eval RuleIR AST shared by validation rules,
 * deterministic row transforms, and FilterAst adapters.
 *
 * Every node is pure JSON data — zero functions, zero eval, zero DOM.
 */
export type RuleExpr =
  | { readonly op: 'literal'; readonly value: string | number | boolean | null }
  | { readonly op: 'field'; readonly name: string }
  | { readonly op: 'and'; readonly args: readonly RuleExpr[] }
  | { readonly op: 'or'; readonly args: readonly RuleExpr[] }
  | { readonly op: 'not'; readonly arg: RuleExpr }
  | { readonly op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte'; readonly left: RuleExpr; readonly right: RuleExpr }
  | { readonly op: 'in'; readonly value: RuleExpr; readonly list: readonly (string | number | boolean | null)[] }
  | { readonly op: 'between'; readonly value: RuleExpr; readonly min: RuleExpr; readonly max: RuleExpr }
  | { readonly op: 'contains' | 'startsWith' | 'endsWith'; readonly value: RuleExpr; readonly search: RuleExpr; readonly caseSensitive?: boolean }
  | { readonly op: 'isNull' | 'isNotNull'; readonly arg: RuleExpr }
  | { readonly op: 'regex'; readonly value: RuleExpr; readonly pattern: string; readonly flags?: string }
  | { readonly op: 'add' | 'sub' | 'mul' | 'div'; readonly left: RuleExpr; readonly right: RuleExpr }
  | { readonly op: 'neg' | 'abs'; readonly arg: RuleExpr }
  | { readonly op: 'round'; readonly value: RuleExpr; readonly decimals?: number }
  | { readonly op: 'min' | 'max' | 'coalesce' | 'concat'; readonly args: readonly RuleExpr[] }
  | { readonly op: 'upper' | 'lower' | 'trim'; readonly arg: RuleExpr }
  | { readonly op: 'if'; readonly condition: RuleExpr; readonly then: RuleExpr; readonly else: RuleExpr };

/** FilterAst is a predicate RuleExpr evaluated to boolean. */
export type FilterAst = RuleExpr;

/** Declarative validation rule expressed in pure RuleIR data. */
export interface ValidationRuleIR {
  readonly id: string;
  readonly name: string;
  readonly kind: 'validation';
  readonly field?: string;
  readonly condition: RuleExpr;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}

/** Declarative transform rule expressed in pure RuleIR data. */
export interface TransformRuleIR {
  readonly id: string;
  readonly name: string;
  readonly kind: 'transform';
  readonly targetField: string;
  readonly expr: RuleExpr;
  readonly when?: RuleExpr;
}

/** Union of all serializable rules stored in engine RuleIR. */
export type RuleIR = ValidationRuleIR | TransformRuleIR;

/** Result returned by SQL/GraphQL/REST lowering adapters. */
export interface LoweredSqlResult {
  readonly sql: string;
  readonly params: readonly unknown[];
  readonly limitations: readonly string[];
  /** True when lowering is a broad prefilter and `residual` must be re-evaluated. */
  readonly requiresResidual: boolean;
  /** Full RuleExpr to recheck in engine/worker when `requiresResidual` is true. */
  readonly residual: RuleExpr | null;
}

export interface LoweredGraphQLResult {
  readonly filter: Record<string, unknown>;
  readonly limitations: readonly string[];
  readonly requiresResidual: boolean;
  readonly residual: RuleExpr | null;
}

export interface LoweredRestResult {
  readonly query: Record<string, string>;
  readonly limitations: readonly string[];
  readonly requiresResidual: boolean;
  readonly residual: RuleExpr | null;
}
