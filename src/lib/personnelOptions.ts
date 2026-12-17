import type { User } from '../types';

const collator = new Intl.Collator('th', { numeric: true });

function uniqueOptions(values: (string | undefined)[]): string[] {
  return [...new Set(values.map(value => value?.trim() ?? '').filter(Boolean))]
    .sort(collator.compare);
}

export function getPersonnelOptions(users: User[]) {
  return {
    personnelPositions: uniqueOptions(users.map(user => user.position)),
    personnelDepartments: uniqueOptions(users.map(user => user.department)),
    personnelWorkGroups: uniqueOptions(users.flatMap(user => (user.assignments ?? []).map(assignment => assignment.group))),
  };
}

export function keepCurrentOption(options: string[], current?: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}
