// ============================================================================
// MarkingCore.js — общие утилиты для автомаркировки (провода + аппараты)
//  • форматирование шаблонов с токенами
//  • поддержка нулевого заполнения {number:03}
//  • проверка шаблонов на неизвестные токены
//  • выбор профиля по приоритету и условиям совпадения
// ============================================================================

export const KNOWN_TOKENS = new Set([
  'number', 'prefix', 'suffix', 'layer', 'section', 'net', 'device',
  'pin', 'phase', 'potential', 'index', 'count', 'custom',
]);

const TOKEN_RE = /\{([^{}]+)\}/g;

// ---------------------------------------------------------------------------
// Форматирование числа с нулевым заполнением
// ---------------------------------------------------------------------------

export function formatNumberValue(value, fmt) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  if (!fmt) return String(safe);
  // Поддержка {number:03} и {number:3}
  const m = /^0*(\d+)$/.exec(fmt);
  if (m) {
    const width = Math.max(0, parseInt(m[1], 10) || 0);
    const sign = safe < 0 ? '-' : '';
    return sign + String(Math.abs(safe)).padStart(width, '0');
  }
  return String(safe);
}

// ---------------------------------------------------------------------------
// Проверка шаблона
// ---------------------------------------------------------------------------

export function validateTemplate(template) {
  const unknown = [];
  if (!template) return { ok: true, unknown };
  const s = String(template).replace(/\{\{/g, '\u0001').replace(/\}\}/g, '\u0002');
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(s))) {
    const raw = m[1].trim();
    const idx = raw.indexOf(':');
    const name = idx === -1 ? raw : raw.slice(0, idx);
    if (!KNOWN_TOKENS.has(name)) unknown.push(raw);
  }
  return { ok: unknown.length === 0, unknown };
}

// ---------------------------------------------------------------------------
// Подстановка токенов в шаблон
// ---------------------------------------------------------------------------

/**
 * Подстановка токенов шаблона.
 * Поддерживаются: {number}, {number:03}, {prefix}, {suffix}, {layer}, {section},
 * {net}, {device}, {pin}, {phase}, {potential}, {index}, {count}, {custom:tag}.
 */
export function formatTemplate(template, context = {}) {
  if (template === undefined || template === null || template === '') return '';
  const ctx = context || {};
  const OPEN = '\u0001';
  const CLOSE = '\u0002';
  const source = String(template).replace(/\{\{/g, OPEN).replace(/\}\}/g, CLOSE);
  const result = source.replace(TOKEN_RE, (match, raw) => {
    const trimmed = String(raw).trim();
    const idx = trimmed.indexOf(':');
    const name = idx === -1 ? trimmed : trimmed.slice(0, idx);
    const fmt = idx === -1 ? '' : trimmed.slice(idx + 1);
    let value;
    if (name === 'custom') {
      const tags = ctx.custom || {};
      value = tags[fmt];
    } else if (name === 'number') {
      value = formatNumberValue(ctx.number, fmt);
    } else {
      value = ctx[name];
    }
    return value === undefined || value === null ? '' : String(value);
  });
  return result.split(OPEN).join('{').split(CLOSE).join('}');
}

// ---------------------------------------------------------------------------
// Эффективный шаблон: авто-инжекция префикса/суффикса
// ---------------------------------------------------------------------------

export function effectiveTemplate(template, prefix, suffix) {
  let tpl = template || '{number}';
  if (prefix && !tpl.includes('{prefix')) tpl = `{prefix}${tpl}`;
  if (suffix && !tpl.includes('{suffix')) tpl = `${tpl}{suffix}`;
  return tpl;
}

// ---------------------------------------------------------------------------
// Профили и правила совпадения
// ---------------------------------------------------------------------------

export function profileMatches(profile, context = {}) {
  if (!profile || profile.enabled === false) return false;
  const m = profile.matcher || {};
  const ctx = context || {};
  if (Array.isArray(m.layerIds) && m.layerIds.length) {
    if (!ctx.layerId || !m.layerIds.includes(String(ctx.layerId))) return false;
  }
  if (Array.isArray(m.componentPrefixes) && m.componentPrefixes.length) {
    const prefixes = (ctx.componentPrefixes || []).map(String);
    if (!prefixes.some((p) => m.componentPrefixes.includes(p))) return false;
  }
  if (Array.isArray(m.colors) && m.colors.length) {
    const colors = (ctx.colors || []).map((c) => String(c).toLowerCase());
    const wanted = m.colors.map((c) => String(c).toLowerCase());
    if (!wanted.some((c) => colors.includes(c))) return false;
  }
  const sw = Number(ctx.strokeWidth);
  if (m.minStrokeWidth !== null && m.minStrokeWidth !== undefined && Number.isFinite(sw)) {
    if (sw < Number(m.minStrokeWidth)) return false;
  }
  if (m.maxStrokeWidth !== null && m.maxStrokeWidth !== undefined && Number(m.maxStrokeWidth) > 0) {
    if (Number.isFinite(sw) && sw > Number(m.maxStrokeWidth)) return false;
  }
  if (Array.isArray(m.customTags) && m.customTags.length) {
    const tags = (ctx.customTags || []).map(String);
    if (!m.customTags.some((t) => tags.includes(String(t)))) return false;
  }
  return true;
}

/**
 * Выбор профиля по приоритету: первое совпадение выигрывает.
 */
export function selectProfile(profiles, context = {}, fallbackId = null) {
  const list = (Array.isArray(profiles) ? profiles : []).filter((p) => p && p.enabled !== false);
  const sorted = [...list].sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0));
  for (const profile of sorted) {
    if (profileMatches(profile, context)) return profile;
  }
  if (fallbackId) {
    const found = list.find((p) => p.id === fallbackId);
    if (found) return found;
  }
  return list[0] || null;
}

// ---------------------------------------------------------------------------
// Утилиты
// ---------------------------------------------------------------------------

export function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
