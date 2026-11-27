import type { Validator } from '../commands/history';
import { checkIntegrity, type Issue } from '../domain/integrity';
import type { Apartment } from '../domain/types';
import { checkApartmentGeometry } from './apartmentChecks';
import { checkOpenings } from './openings';
import { candidateFromInstance, validatePlacement, type CatalogLookup } from './placement';

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Мебель во всех комнатах, включая скрытые (AC-09). Сообщение называет комнату и предмет:
 * «В комнате «Коридор Б» комод пересекает стену».
 */
export function checkAllFurniture(a: Apartment, lookup: CatalogLookup): Issue[] {
  const issues: Issue[] = [];
  const seenPairs = new Set<string>();
  for (const f of Object.values(a.furniture)) {
    const res = validatePlacement(a, lookup, candidateFromInstance(f));
    if (res.valid) continue;
    if (res.code === 'intersection') {
      const key = [f.id, ...res.conflictIds].toSorted().join('|');
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
    }
    const room = a.rooms[f.roomId];
    const name = lowerFirst(lookup(f.catalogItemId)?.name ?? 'предмет');
    const predicate = res.code === 'outside-room' && res.predicate === 'выходит за стену' ? 'пересекает стену' : res.predicate;
    issues.push({
      code: 'furniture-conflict',
      message: room ? `В комнате «${room.name}» ${name} ${predicate}` : `${name} ${predicate}`,
      ids: [f.id, f.roomId, ...res.conflictIds],
    });
  }
  return issues;
}

/**
 * Полный валидатор квартиры: целостность данных, затем геометрия (5.1–5.2), проёмы и
 * проходы (5.3) и вся мебель (5.4–5.5). Используется для каждого кандидата изменения.
 */
export function createApartmentValidator(lookup: CatalogLookup): Validator {
  return (a) => {
    const integrity = checkIntegrity(a);
    if (integrity.length > 0) return integrity;
    const geometry = checkApartmentGeometry(a);
    if (geometry.length > 0) return geometry;
    return [...checkOpenings(a), ...checkAllFurniture(a, lookup)];
  };
}
