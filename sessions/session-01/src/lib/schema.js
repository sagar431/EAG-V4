// A small JSON Schema validator (the subset used by DevKit Agent) and strict JSON-reply checking.
// Supports: type (string or list), enum, const, properties, required, additionalProperties: false,
// items, minItems, maxItems, minLength, maxLength, minimum, maximum, pattern.

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const matchesType = (v, t) => (t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t === 'integer' ? Number.isInteger(v) : typeOf(v) === t);
const key = (path, k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? `${path}.${k}` : `${path}[${JSON.stringify(k)}]`);

/** Returns a list of human-readable errors. An empty list means the value is valid. */
export function validate(schema, value, path = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => matchesType(value, t))) {
      errors.push(`${path}: expected ${types.join(' or ')}, got ${typeOf(value)}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    errors.push(`${path}: must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) errors.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: must be at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${path}: must match /${schema.pattern}/`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: must be ≥ ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: must be ≤ ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: must have at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: must have at most ${schema.maxItems} items`);
    if (schema.items) value.forEach((item, i) => errors.push(...validate(schema.items, item, `${path}[${i}]`)));
  }
  if (typeOf(value) === 'object') {
    for (const req of schema.required ?? []) if (!Object.hasOwn(value, req)) errors.push(`${path}: missing required property "${req}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errors.push(...validate(props[k], v, key(path, k)));
      else if (schema.additionalProperties === false) errors.push(`${key(path, k)}: unexpected property`);
    }
  }
  return errors;
}

/**
 * Strictly parse a model reply as JSON and validate it.
 * Markdown fences or extra prose count as invalid on purpose, so the valid-JSON rate is honest.
 */
export function checkJsonReply(text, schema) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return { ok: false, stage: 'parse', errors: ['The reply was empty.'] };
  let value;
  try {
    value = JSON.parse(trimmed);
  } catch (e) {
    const hint = /^```/.test(trimmed) ? ' Do not wrap the JSON in markdown code fences.' : /^[{[]/.test(trimmed) ? '' : ' The reply must start with "{" and contain only JSON.';
    return { ok: false, stage: 'parse', errors: [`The reply is not valid JSON (${String(e.message).replace(/^JSON\.parse: /, '')}).${hint}`] };
  }
  const errors = validate(schema, value);
  return errors.length ? { ok: false, stage: 'schema', value, errors } : { ok: true, value, errors: [] };
}
