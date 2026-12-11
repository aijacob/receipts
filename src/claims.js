// Success-claim detection.
//
// A success claim is prose that says work is done, fixed, working, passing,
// resolved, deployed, ready, or "should work". Code, quotes and Receipt bodies
// are stripped first. Questions, negations ("not fixed"), conditionals ("if the
// tests pass"), hedges ("it works when the cache is warm") and explanations of
// how code behaves ("auth is done via JWT", "it works by hashing the key") are
// not claims. When in doubt, the detector stays quiet: a false accusation is
// worse than a missed claim.

const APOS = "['’]";

// Words after a state word that turn it into a description, not a claim:
// "done via JWT", "deployed on Vercel", "verified by the middleware".
const DESCRIBES =
  /^\s+(?:via|by|using|through|in|inside|on|at|with|within|whenever|automatically|asynchronously|synchronously|lazily|eagerly|server[- ]side|client[- ]side|per|as\s+(?:a|an|part)|behind|against|from|relative)\b/i;

// Words after a match that make it conditional: "it works when ...".
const CONDITION_AFTER = /^\s*,?\s*(?:when|whenever|once|if|unless|until|as\s+soon\s+as|after|before|provided|assuming|only\s+(?:if|when))\b/i;

// "tests pass in isolation but fail when run together"
const BUT_FAILS =
  /\b(?:but|except|although|though|however|yet)\b[^.;!?]*\b(?:fail\w*|break\w*|broken|error\w*|crash\w*|flak\w*|hang\w*|time\w*\s+out|regress\w*)/i;

/** State words used by the "is-state" pattern, each with its own vetoes. */
const STATE_VETO = {
  working: (before, after) =>
    !/^\s*(?:[.!,;:)\]]|$|now\b|again\b|correctly|properly|fine\b|well\b|great\b|perfectly|as\s+(?:expected|intended)|locally|end[- ]to[- ]end|in\s+(?:ci|production|prod|staging)\b|on\s+(?:ci|staging|production)\b)/i.test(after),
  passing: (before, after) =>
    !/^\s*(?:[.!,;:)\]]|$|now\b|again\b|locally|everywhere|green|in\s+ci\b|on\s+ci\b|\(\s*\d)/i.test(after),
  done: (before, after) => DESCRIBES.test(after),
  complete: (before, after) => DESCRIBES.test(after),
  completed: (before, after) => DESCRIBES.test(after),
  deployed: (before, after) => DESCRIBES.test(after) || /^\s+as\b/i.test(after),
  verified: (before, after) => DESCRIBES.test(after) || /^\s+(?:before|after|when|first)\b/i.test(after),
  resolved: (before, after) =>
    DESCRIBES.test(after) ||
    /^\s+(?:to|into)\b/i.test(after) ||
    /\b(?:promise|future|task|dns|hostname|host|path|import|module|dependency|symbol|reference|type|alias|url|address|value|name|variable|binding|ip)s?\s*$/i.test(
      before.replace(/\s+(?:is|are|was|were|has\s+been|have\s+been|gets|get)\s*$/i, ''),
    ),
  fixed: (before, after) =>
    /^\s+(?:to|at|in\s+place|width|height|size|position|header|footer|point|length|rate|price|cost|amount|number|value)\b/i.test(after) ||
    /\b(?:position|width|height|size|header|footer|sidebar|navbar|nav|element|layout)\s*$/i.test(
      before.replace(/\s+(?:is|are|was|were)\s*$/i, ''),
    ),
  ready: (before, after) =>
    DESCRIBES.test(after) ||
    /^\s+(?:to\s+(?:receive|accept|handle)|for\s+(?:input|events|connections))\b/i.test(after) ||
    /\b(?:dom|document|window|socket|stream|event|callback|handler|listener)\s*$/i.test(before.replace(/\s+(?:is|are|was|were)\s*$/i, '')),
  live: (before, after) => /^\s*[-‐](?=\w)|^\s+(?:reload|preview|update|data|stream|search|region|chat)/i.test(after) || DESCRIBES.test(after),
  green: () => false,
};

// "it works by hashing", "that works for me", "here is how it works"
const WORKS_VETO = (before, after) =>
  /\bhow\s*$|\bhow\s+(?:it|this|that|the\s+\w+)\s*$/i.test(before) ||
  /^\s+(?:by|like|as\s+(?:a|an|follows|designed|before)|with|through|via|in|on|for|similarly|the\s+same|differently|because|under|across|together|alongside|best|only|offline|online)\b/i.test(after);

/**
 * Curated claim patterns, each tested per sentence. `veto(before, after, m)`
 * returns true when the surrounding words show it is not a claim.
 */
export const CLAIM_PATTERNS = [
  {
    id: 'tests-pass',
    re: /\b(?:all\s+)?(?:the\s+)?(?:unit\s+|e2e\s+|integration\s+|remaining\s+)?(?:tests?|specs?|test\s+suite|suite|checks|ci|pipeline)\s+(?:now\s+|all\s+|are\s+|is\s+|still\s+(?=pass))*(?:pass(?:es|ed|ing)?|green|succeed(?:s|ed)?)\b/i,
    veto: (before, after) => /^\s+(?:a|an|the|it|its|their|in\s+(?:a|the)\s+\w+\s+(?:object|argument|param))\b/i.test(after),
  },
  {
    id: 'build-ok',
    re: /\b(?:the\s+)?(?:build|builds|compile|compilation|typecheck|type[- ]check|type\s+checking|lint|linter|linting|tsc)\s+(?:now\s+|is\s+|are\s+)*(?:pass(?:es|ed|ing)?|succeed(?:s|ed)?|succeeding|clean|green|works?)\b/i,
  },
  {
    id: 'is-state',
    re: new RegExp(
      String.raw`(?:\b(?:is|are|was|were|has\s+been|have\s+been)|${APOS}s|${APOS}re)\s+(?:now\s+|all\s+|fully\s+|finally\s+)?(fixed|resolved|done|complete|completed|ready|deployed|live|green|passing|verified|working(?!\s+on\b))\b`,
      'i',
    ),
    veto: (before, after, m) => {
      const word = m[1].toLowerCase();
      const v = STATE_VETO[word];
      return v ? v(before + m[0].slice(0, m[0].toLowerCase().lastIndexOf(word)), after) : false;
    },
  },
  {
    id: 'should-work',
    re: /\bshould\s+(?:now\s+)?(?:work|pass|be\s+(?:fixed|working|resolved|good|fine|ok|okay|green|passing)|fix\s+(?:it|this|that|the))\b/i,
    veto: (before, after) => /^\s+(?:with|on|for|in|across|under|by|the\s+same|similarly|like|as\s+(?:a|an))\b/i.test(after),
  },
  {
    id: 'it-works',
    re: /\b(?:it|this|that|everything|all|the\s+(?:app|fix|feature|page|endpoint|code|script|build|function|change|form|button|server|api|test|tests|component|query|migration))\s+(?:now\s+)?(?:works|runs\s+(?:fine|correctly|cleanly)|loads|renders\s+correctly)\b/i,
    veto: WORKS_VETO,
  },
  {
    id: 'works-now',
    re: /\b(?:works|working)\s+(?:now|correctly|as\s+expected|perfectly|fine|great|again)\b/i,
    veto: (before) => /\bhow\s*(?:it|this|that)?\s*$/i.test(before),
  },
  {
    id: 'now-works',
    re: /\bnow\s+(?:works|passes|builds|compiles|loads|renders)\b/i,
    veto: WORKS_VETO,
  },
  {
    id: 'i-fixed',
    re: new RegExp(
      String.raw`\b(?:I|we)(?:${APOS}ve|\s+have)?\s+(?:now\s+|successfully\s+|also\s+|finally\s+)?(?:fixed|resolved|solved|deployed|shipped|completed|finished|verified)\b`,
      'i',
    ),
    veto: (before, after) => /^\s+(?:reading|looking|reviewing|exploring|investigating|the\s+(?:analysis|review|investigation|research|read))\b/i.test(after),
  },
  {
    id: 'fixed-object',
    re: /(?:^|[\s(])(?:fixed|resolved|solved)\s+(?:the|this|that|it|your|all|both)\b/i,
  },
  {
    id: 'thing-fixed',
    re: /\b(?:bug|issue|error|errors|problem|crash|regression|failure|failures|test|tests|build)\s+(?:is\s+|are\s+|has\s+been\s+|have\s+been\s+)?(?:now\s+)?(?:fixed|resolved|solved|gone)\b/i,
  },
  {
    id: 'successfully',
    re: /\bsuccessfully\s+(?:built|compiled|deployed|fixed|passed|completed|tested|verified|migrated|resolved)\b/i,
  },
  {
    id: 'ready-to',
    re: /\bready\s+(?:to|for)\s+(?:ship|merge|deploy|release|review|production|use|go)\b/i,
  },
  {
    id: 'no-errors',
    re: /\bno\s+(?:more\s+|remaining\s+)?(?:errors|failures|failing\s+tests|type\s+errors|lint\s+errors|test\s+failures)\b/i,
    veto: (before, after) => /^\s+(?:are\s+)?(?:thrown|raised|logged|returned|reported)\b/i.test(after),
  },
  {
    id: 'verified',
    re: /\bverified\s+(?:that\s+)?(?:it|this|the|everything|all)\b/i,
    veto: (before) => /\b(?:is|are|was|were|be|been|gets?)\s*$/i.test(before),
  },
  {
    id: 'all-done',
    re: new RegExp(String.raw`\b(?:all|we${APOS}re|we\s+are|i${APOS}m|i\s+am)\s+(?:all\s+)?done\b`, 'i'),
    veto: (before, after) => /^\s+(?:with\s+(?:the\s+)?(?:analysis|review|reading|research)|here\s+once)\b/i.test(after),
  },
];

/** A whole line that is just "Done." / "Fixed!" / "All set" and similar. */
const STANDALONE_RE =
  /^\s*(?:[-*]\s*)?(?:✅\s*)?(?:done|fixed|all\s+set|all\s+good|resolved|deployed|complete|completed|ready|good\s+to\s+go|ship\s+it)\s*[.!]*\s*(?:✅|🎉)?\s*$/i;

const NEGATOR_RE = new RegExp(
  String.raw`(?:\b(?:not|never|nothing|none|neither|no\s+longer|cannot|unable\s+to|failed\s+to|fails\s+to|yet\s+to|without|nor)\b|n${APOS}t\b)`,
  'i',
);

const CONDITIONAL_RE =
  /\b(?:if|once|until|unless|whether|when|to\s+make|to\s+get|make\s+sure|ensure|ensuring|verify|check|checking|confirm|see\s+if|so\s+that|in\s+order|need\s+to|needs\s+to|have\s+to|has\s+to|must|might|may|could|would|try\s+to|trying\s+to|hope|hopefully|expect|expected\s+to|supposed\s+to|want\s+to|let\s+me|going\s+to|will\s+(?:be|make|run)|planning)\b/i;

const RECEIPT_LINE_RE = /^\s*(?:[-*]\s*)?\**\s*receipt\s*:/i;
const FENCE_RE = /^\s*(`{3,}|~{3,})/;

/**
 * Remove fenced code, inline code, quoted lines, Receipt bodies and markdown
 * emphasis so that tool output and examples are not mistaken for claims.
 * @param {string} text
 * @returns {string}
 */
export function stripForScan(text) {
  if (typeof text !== 'string' || text.length === 0) return '';
  const lines = text.split(/\r?\n/);
  const out = [];
  let fence = null;
  let receiptBody = 0;
  for (const line of lines) {
    const f = line.match(FENCE_RE);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      out.push('');
      continue;
    }
    if (f) {
      fence = f[1];
      receiptBody = 0;
      out.push('');
      continue;
    }
    if (RECEIPT_LINE_RE.test(line)) {
      receiptBody = 15;
      out.push('');
      continue;
    }
    if (receiptBody > 0) {
      receiptBody = line.trim() === '' ? 0 : receiptBody - 1;
      out.push('');
      continue;
    }
    if (/^\s*>/.test(line)) {
      out.push('');
      continue;
    }
    out.push(
      line
        .replace(/`[^`\n]*`/g, ' code ')
        .replace(/<!--.*?-->/g, ' ')
        .replace(/(\*\*|__)(?=\S)|(?<=\S)(\*\*|__)/g, ''),
    );
  }
  return out.join('\n');
}

/** Split a line into sentences, keeping the closing punctuation. */
function sentences(line) {
  const parts = [];
  const re = /[^.!?;]+(?:[.!?;]+|$)/g;
  let m;
  while ((m = re.exec(line)) !== null) {
    if (m[0].trim()) parts.push(m[0]);
    if (m.index === re.lastIndex) re.lastIndex += 1;
  }
  return parts;
}

function lastWords(s, n) {
  return s.trim().split(/\s+/).filter(Boolean).slice(-n).join(' ');
}

/** Build a case-insensitive, Unicode-aware regex for a literal phrase. */
export function phraseToRegex(phrase) {
  const escaped = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu');
}

/**
 * Detect success claims.
 * @param {string} text raw assistant text
 * @param {{extraPhrases?: string[]}} [opts]
 * @returns {{id: string, match: string, sentence: string}[]}
 */
export function detectClaims(text, opts = {}) {
  const extra = (opts.extraPhrases || [])
    .filter((p) => typeof p === 'string' && p.trim())
    .map((p) => ({ id: 'custom', re: phraseToRegex(p) }));
  const patterns = CLAIM_PATTERNS.concat(extra);
  const found = [];
  for (const line of stripForScan(text).split('\n')) {
    if (!line.trim()) continue;
    if (STANDALONE_RE.test(line)) {
      found.push({ id: 'standalone', match: line.trim(), sentence: line.trim() });
      continue;
    }
    for (const sentence of sentences(line)) {
      const s = sentence.trim();
      if (!s || s.endsWith('?')) continue;
      for (const p of patterns) {
        const m = p.re.exec(s);
        if (!m) continue;
        const before = s.slice(0, m.index);
        const after = s.slice(m.index + m[0].length);
        if (NEGATOR_RE.test(lastWords(before, 4)) || NEGATOR_RE.test(m[0])) continue;
        if (CONDITIONAL_RE.test(before)) continue;
        if (CONDITION_AFTER.test(after) || BUT_FAILS.test(after)) continue;
        if (/^\s*,?\s*(?:not\s+yet|or\s+not|not\s+really|in\s+theory)\b/i.test(after)) continue;
        if (p.veto && p.veto(before, after, m)) continue;
        found.push({ id: p.id, match: m[0].trim(), sentence: s });
        break;
      }
    }
  }
  return found;
}

/** True when the text explicitly marks the work as unverified. */
export function hasUnverifiedLabel(text) {
  if (typeof text !== 'string') return false;
  return /^\s*(?:[-*]\s*)?\**\s*unverified\s*\**\s*:/im.test(text);
}
