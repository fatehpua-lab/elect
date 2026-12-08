export type BlocCode = 'A' | 'B' | 'C';

export interface BlocConfigInput {
  bloc: BlocCode;
  count: number;
  startNumero: number;
}

export interface BlocRange {
  bloc: BlocCode;
  count: number;
  start: number;
  end: number;
}

export const DEFAULT_BLOC_RANGES: BlocRange[] = [
  { bloc: 'A', count: 11, start: 29, end: 39 },
  { bloc: 'B', count: 12, start: 40, end: 51 },
  { bloc: 'C', count: 12, start: 52, end: 63 },
];

/**
 * Calcule les plages actuelles de numérotation par bloc à partir de la liste des appartements.
 */
export function deriveBlocRanges(
  apartments: Array<{ bloc: string; numero: string }>
): BlocRange[] {
  const result: BlocRange[] = [];
  for (const bloc of ['A', 'B', 'C'] as const) {
    const nums = apartments
      .filter((a) => a.bloc === bloc)
      .map((a) => Number(a.numero.trim()))
      .filter((n) => Number.isInteger(n) && n > 0)
      .sort((a, b) => a - b);

    if (nums.length > 0) {
      result.push({
        bloc,
        count: nums.length,
        start: nums[0],
        end: nums[nums.length - 1],
      });
    } else {
      result.push({ bloc, count: 0, start: 0, end: 0 });
    }
  }
  return result;
}

/**
 * Détecte automatiquement le bloc à partir du numéro d'appartement
 * selon les plages configurées (ou les plages par défaut 29-39 A, 40-51 B, 52-64 C).
 */
export function detectBlocFromNumero(
  numeroRaw: string,
  ranges?: BlocRange[]
): BlocCode | null {
  const num = Number(numeroRaw.trim());
  if (!Number.isInteger(num) || num <= 0) return null;

  const activeRanges =
    ranges && ranges.some((r) => r.count > 0) ? ranges : DEFAULT_BLOC_RANGES;

  for (const r of activeRanges) {
    if (r.count > 0 && num >= r.start && num <= r.end) {
      return r.bloc;
    }
  }

  // Tolérance de repli si le numéro dépasse légèrement le dernier lot de C par défaut (ex: 64)
  if (!ranges || !ranges.some((r) => r.count > 0)) {
    if (num >= 52 && num <= 64) return 'C';
  }

  return null;
}

export function suggestFloorFromNumero(
  numeroRaw: string,
  ranges?: BlocRange[]
): string | null {
  const num = Number(numeroRaw.trim());
  if (!Number.isInteger(num) || num <= 0) return null;

  const activeRanges =
    ranges && ranges.some((r) => r.count > 0) ? ranges : DEFAULT_BLOC_RANGES;

  const matched = activeRanges.find(
    (r) => r.count > 0 && num >= r.start && num <= r.end
  );

  if (matched) {
    const posZero = num - matched.start;
    const floor = Math.min(
      6,
      Math.max(1, Math.floor((posZero * 6) / Math.max(matched.count, 6)) + 1)
    );
    return String(floor);
  }

  if (!ranges || !ranges.some((r) => r.count > 0)) {
    if (num >= 29 && num <= 64) {
      const posZero =
        num <= 39 ? num - 29 : num <= 51 ? num - 40 : num - 52;
      const count = num <= 39 ? 11 : num <= 51 ? 12 : 13;
      return String(
        Math.min(6, Math.floor((posZero * 6) / Math.max(count, 6)) + 1)
      );
    }
  }

  return null;
}
