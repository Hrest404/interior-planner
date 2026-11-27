import type { Apartment } from '../domain/types';
import { checkIntegrity, type Issue } from '../domain/integrity';

/**
 * Команда редактора. `apply` получает глубокую копию действующей квартиры, может её
 * изменять и возвращает кандидат. Действующее состояние никогда не меняется на месте.
 */
export interface Command {
  label: string;
  apply(draft: Apartment): Apartment;
}

export type Validator = (a: Apartment) => Issue[];

export type Proposal = { ok: true; candidate: Apartment } | { ok: false; issues: Issue[] };

/** Валидатор по умолчанию; этап 5 дополняет его геометрическими проверками. */
export const defaultValidator: Validator = checkIntegrity;

/** Построить и проверить кандидат, не трогая действующее состояние (предпросмотр). */
export function proposeChange(current: Apartment, command: Command, validate: Validator = defaultValidator): Proposal {
  let candidate: Apartment;
  try {
    candidate = command.apply(structuredClone(current));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, issues: [{ code: 'invalid-number', message, ids: [] }] };
  }
  const issues = validate(candidate);
  return issues.length > 0 ? { ok: false, issues } : { ok: true, candidate };
}

export const HISTORY_LIMIT = 200;

export interface History {
  present: Apartment;
  past: Apartment[];
  future: Apartment[];
}

export function createHistory(present: Apartment): History {
  return { present, past: [], future: [] };
}

export type ExecuteResult = { ok: true; history: History } | { ok: false; history: History; issues: Issue[] };

/** Применить команду атомарно: один допустимый кандидат = один шаг истории. */
export function execute(h: History, command: Command, validate: Validator = defaultValidator): ExecuteResult {
  const proposal = proposeChange(h.present, command, validate);
  if (!proposal.ok) return { ok: false, history: h, issues: proposal.issues };
  const past = [...h.past, h.present];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { ok: true, history: { present: proposal.candidate, past, future: [] } };
}

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  if (!prev) return h;
  return { present: prev, past: h.past.slice(0, -1), future: [h.present, ...h.future] };
}

export function redo(h: History): History {
  const next = h.future[0];
  if (!next) return h;
  return { present: next, past: [...h.past, h.present], future: h.future.slice(1) };
}
