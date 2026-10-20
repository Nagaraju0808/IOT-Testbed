/**
 * Automatic capture naming (Module M).
 *
 * Patterns are configurable (app_settings naming.*). Supported tokens:
 *   {date}      YYYY-MM-DD of the capture start, in the team timezone
 *   {phase}     research phase filename token (e.g. PA / PB)
 *   {category}  protocol / experiment category (e.g. SYN, UDP, MQTT)
 *   {intensity} intensity tier token (e.g. low / med / high / pulse)
 *   {run}       run number, zero-padded to two digits
 *
 * Example: "{date}_ATK_{category}_{intensity}_run{run}" + ".pcapng"
 *          -> 2026-10-20_ATK_SYN_med_run03.pcapng
 */

export type Intensity = 'low' | 'medium' | 'high' | 'pulsing';

export interface NamingConfig {
  attackPattern: string;
  benignPattern: string;
  extension: string;
  intensityTokens: Record<Intensity, string>;
}

export const DEFAULT_NAMING: NamingConfig = {
  attackPattern: '{date}_ATK_{category}_{intensity}_run{run}',
  benignPattern: '{date}_BEN_{phase}_run{run}',
  extension: '.pcapng',
  intensityTokens: { low: 'low', medium: 'med', high: 'high', pulsing: 'pulse' },
};

export interface FilenameInput {
  date: string; // YYYY-MM-DD
  trafficClass: 'benign' | 'attack';
  phaseToken: string;
  category?: string | null;
  intensity?: Intensity | null;
  run?: number | null;
}

export const TOKENS = ['date', 'phase', 'category', 'intensity', 'run'] as const;

/** Keep only filename-safe characters. */
export function sanitizeToken(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9-]/g, '')
    .slice(0, 24);
}

export function patternFor(cfg: NamingConfig, trafficClass: 'benign' | 'attack'): string {
  return trafficClass === 'attack' ? cfg.attackPattern : cfg.benignPattern;
}

/** Tokens a pattern needs that the input does not provide. */
export function missingTokens(input: FilenameInput, cfg: NamingConfig = DEFAULT_NAMING): string[] {
  const pattern = patternFor(cfg, input.trafficClass);
  const missing: string[] = [];
  if (pattern.includes('{date}') && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) missing.push('date');
  if (pattern.includes('{phase}') && !sanitizeToken(input.phaseToken)) missing.push('phase');
  if (pattern.includes('{category}') && !sanitizeToken(input.category)) missing.push('category');
  if (pattern.includes('{intensity}') && !input.intensity) missing.push('intensity');
  if (pattern.includes('{run}') && !(input.run && input.run > 0)) missing.push('run');
  return missing;
}

export function generateFilename(input: FilenameInput, cfg: NamingConfig = DEFAULT_NAMING): string {
  const pattern = patternFor(cfg, input.trafficClass);
  const values: Record<string, string> = {
    date: input.date,
    phase: sanitizeToken(input.phaseToken),
    category: sanitizeToken(input.category).toUpperCase(),
    intensity: input.intensity ? cfg.intensityTokens[input.intensity] ?? input.intensity : '',
    run: input.run && input.run > 0 ? String(input.run).padStart(2, '0') : '',
  };
  const stem = pattern.replace(/\{(\w+)\}/g, (_, t: string) => values[t] ?? '');
  return stem + normaliseExtension(cfg.extension);
}

function normaliseExtension(ext: string): string {
  const e = ext.trim().toLowerCase();
  return e.startsWith('.') ? e : `.${e}`;
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Build a RegExp that matches filenames produced by the pattern. */
export function patternRegex(pattern: string, cfg: NamingConfig = DEFAULT_NAMING): RegExp {
  const intensityAlt = Object.values(cfg.intensityTokens).map(escapeRegex).join('|');
  const parts = pattern.split(/(\{\w+\})/).map((chunk) => {
    switch (chunk) {
      case '{date}':
        return '\\d{4}-\\d{2}-\\d{2}';
      case '{phase}':
        return '[A-Za-z0-9-]+';
      case '{category}':
        return '[A-Za-z0-9-]+';
      case '{intensity}':
        return `(?:${intensityAlt})`;
      case '{run}':
        return '\\d{2,}';
      default:
        return escapeRegex(chunk);
    }
  });
  return new RegExp(`^${parts.join('')}\\.(?:pcapng|pcap)$`);
}

export interface FilenameCheck {
  valid: boolean;
  matches: 'attack' | 'benign' | null;
  message: string;
}

export function validateFilename(
  name: string,
  trafficClass: 'benign' | 'attack' | null,
  cfg: NamingConfig = DEFAULT_NAMING,
): FilenameCheck {
  if (!/^[A-Za-z0-9._-]{5,200}$/.test(name)) {
    return { valid: false, matches: null, message: 'Use only letters, digits, dot, dash and underscore (5–200 characters).' };
  }
  const atk = patternRegex(cfg.attackPattern, cfg).test(name);
  const ben = patternRegex(cfg.benignPattern, cfg).test(name);
  const matches = atk ? 'attack' : ben ? 'benign' : null;
  if (!matches) return { valid: false, matches, message: 'Does not follow the configured naming convention.' };
  if (trafficClass && matches !== trafficClass) {
    return { valid: false, matches, message: `Name follows the ${matches} convention but the capture is ${trafficClass}.` };
  }
  return { valid: true, matches, message: 'Follows the naming convention.' };
}

/**
 * Make a generated name unique against existing names (case-insensitive).
 * Bumps the run number when the pattern contains {run}; otherwise adds a
 * "-2", "-3" suffix. Returns the original when it is already unique.
 */
export function ensureUnique(
  input: FilenameInput,
  existing: Iterable<string>,
  cfg: NamingConfig = DEFAULT_NAMING,
): { filename: string; run: number | null | undefined; adjusted: boolean } {
  const taken = new Set([...existing].map((n) => n.toLowerCase()));
  const first = generateFilename(input, cfg);
  if (!taken.has(first.toLowerCase())) return { filename: first, run: input.run, adjusted: false };

  const pattern = patternFor(cfg, input.trafficClass);
  if (pattern.includes('{run}')) {
    let run = input.run && input.run > 0 ? input.run : 1;
    for (let i = 0; i < 999; i++) {
      run += 1;
      const candidate = generateFilename({ ...input, run }, cfg);
      if (!taken.has(candidate.toLowerCase())) return { filename: candidate, run, adjusted: true };
    }
  }
  const ext = normaliseExtension(cfg.extension);
  const stem = first.slice(0, -ext.length);
  for (let i = 2; i < 999; i++) {
    const candidate = `${stem}-${i}${ext}`;
    if (!taken.has(candidate.toLowerCase())) return { filename: candidate, run: input.run, adjusted: true };
  }
  throw new Error('Could not find a unique filename');
}
