const LOWERCASE_WORDS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'with', 'to']);

function formatCategoryText(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  return s
    .split(/\s+/)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function normalizeMatchKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ProductClassification {
  productCategory: string; // e.g., "Selfie Sticks", "Ring Lights"
  productSubType: string;  // e.g., "Selfie Stick with Tripod", "Ring Light with Stand", "Ring Light without Stand"
  modelCode: string | null; // e.g., "K9", "RL10", "K20"
}

/**
 * Extracts known Kratos / hardware model codes like RL10, RL12, K1, K2, K5, K9, K20, K21
 * from product names or campaign names such as "KBA_(K9)Selfie_Stick_with_Tripod_EV" or "Kratos K21".
 */
export function extractProductModelCode(text: string): string | null {
  const s = text.toUpperCase();
  const match = s.match(/(?:^|[^A-Z0-9])(RL10|RL12|K20|K21|K1|K2|K5|K9)(?:[^A-Z0-9]|$)/);
  return match ? match[1] : null;
}

/**
 * Classifies a row accurately into Product Category ("Selfie Sticks" vs "Ring Lights")
 * and Product Sub-Type ("Selfie Stick with Tripod", "Ring Light with Stand", "Ring Light without Stand", or "Other")
 * using product name first, then campaign name, then L3/L2/L1 category fallbacks.
 */
export function classifyProduct(params: {
  productName?: string;
  campaignName?: string;
  l3Category?: string;
  l2Category?: string;
  l1Category?: string;
}): ProductClassification {
  const prodRaw = (params.productName || '').trim();
  const campRaw = (params.campaignName || '').trim();
  const l3Raw = (params.l3Category || '').trim();
  const l2Raw = (params.l2Category || '').trim();
  const l1Raw = (params.l1Category || '').trim();

  const prodModel = extractProductModelCode(prodRaw);
  const campModel = extractProductModelCode(campRaw);
  const modelCode = prodModel || campModel;

  // Inspect product name first; if generic/empty, also inspect campaign name
  const primaryText = prodRaw.replace(/[_-]+/g, ' ').toLowerCase();
  const campaignText = campRaw.replace(/[_-]+/g, ' ').toLowerCase();
  const combinedText = `${primaryText} ${campaignText}`.trim();
  const l3Lower = l3Raw.toLowerCase();

  // 1. Exact Product Sub-Type detection
  if (
    /ring\s*light\s*without\s*stand/.test(primaryText) ||
    prodModel === 'RL10' ||
    prodModel === 'RL12'
  ) {
    return {
      productCategory: 'Ring Lights',
      productSubType: 'Ring Light without Stand',
      modelCode,
    };
  }

  if (
    /ring\s*light\s*with\s*stand/.test(primaryText) ||
    prodModel === 'K20' ||
    prodModel === 'K21'
  ) {
    return {
      productCategory: 'Ring Lights',
      productSubType: 'Ring Light with Stand',
      modelCode,
    };
  }

  if (
    /selfie\s*stick\s*with\s*tripod/.test(primaryText) ||
    prodModel === 'K1' ||
    prodModel === 'K2' ||
    prodModel === 'K5' ||
    prodModel === 'K9'
  ) {
    return {
      productCategory: 'Selfie Sticks',
      productSubType: 'Selfie Stick with Tripod',
      modelCode,
    };
  }

  // Fallback to Campaign Name when Product Name is truncated or unspecified
  if (
    /ring\s*light\s*without\s*stand/.test(campaignText) ||
    campModel === 'RL10' ||
    campModel === 'RL12'
  ) {
    return {
      productCategory: 'Ring Lights',
      productSubType: 'Ring Light without Stand',
      modelCode,
    };
  }

  if (
    /ring\s*light\s*with\s*stand/.test(campaignText) ||
    campModel === 'K20' ||
    campModel === 'K21'
  ) {
    return {
      productCategory: 'Ring Lights',
      productSubType: 'Ring Light with Stand',
      modelCode,
    };
  }

  if (
    /selfie\s*stick\s*with\s*tripod/.test(campaignText) ||
    campModel === 'K1' ||
    campModel === 'K2' ||
    campModel === 'K5' ||
    campModel === 'K9'
  ) {
    return {
      productCategory: 'Selfie Sticks',
      productSubType: 'Selfie Stick with Tripod',
      modelCode,
    };
  }

  // Generic ring light / selfie stick checks (including L3_CATEGORY from Overall Sales)
  if (/ring\s*light/.test(combinedText) || l3Lower === 'lights' || l3Lower.includes('ring light')) {
    return {
      productCategory: 'Ring Lights',
      productSubType: 'Other',
      modelCode,
    };
  }

  if (/selfie\s*stick/.test(combinedText) || l3Lower.includes('selfie')) {
    return {
      productCategory: 'Selfie Sticks',
      productSubType: 'Other',
      modelCode,
    };
  }

  const fallbackCat =
    (l3Raw && l3Raw.toLowerCase() !== 'uncategorized' && formatCategoryText(l3Raw)) ||
    (l2Raw && l2Raw.toLowerCase() !== 'uncategorized' && formatCategoryText(l2Raw)) ||
    (l1Raw && l1Raw.toLowerCase() !== 'uncategorized' && formatCategoryText(l1Raw)) ||
    'Other';

  return {
    productCategory: fallbackCat,
    productSubType: 'Other',
    modelCode,
  };
}

/**
 * Resolves a potentially short/truncated product name (e.g., "Kratos K21", "Kratos RL10")
 * against full canonical product names seen across Inventory / Ads / Sales.
 */
export function buildCanonicalProductMatcher(
  candidates: Array<{ displayName: string; skuCode?: string; l1?: string; l2?: string }>
) {
  const bySku = new Map<string, { displayName: string; skuCode: string; l1: string; l2: string }>();
  const byExactKey = new Map<string, { displayName: string; skuCode: string; l1: string; l2: string }>();
  const byModelCode = new Map<string, { displayName: string; skuCode: string; l1: string; l2: string }>();
  const allFullEntries: Array<{ key: string; displayName: string; skuCode: string; l1: string; l2: string }> = [];

  // Sort longest displayName first so full names take precedence over short/truncated names
  const sorted = [...candidates].sort((a, b) => b.displayName.length - a.displayName.length);

  for (const item of sorted) {
    const cleanName = item.displayName.trim();
    if (!cleanName || cleanName === 'Unspecified Product' || cleanName === 'Unnamed SKU') continue;
    const key = normalizeMatchKey(cleanName);
    if (!key) continue;

    const existingExact = byExactKey.get(key);
    const info = {
      displayName: existingExact?.displayName || cleanName,
      skuCode: existingExact?.skuCode || item.skuCode || '',
      l1: existingExact?.l1 || (item.l1 && item.l1 !== 'Uncategorized' ? item.l1 : ''),
      l2: existingExact?.l2 || (item.l2 && item.l2 !== 'Uncategorized' ? item.l2 : ''),
    };

    byExactKey.set(key, info);
    if (info.skuCode && !bySku.has(info.skuCode.toLowerCase())) {
      bySku.set(info.skuCode.toLowerCase(), info);
    }
    const model = extractProductModelCode(cleanName);
    if (model && !byModelCode.has(model)) {
      byModelCode.set(model, info);
    }
    if (!allFullEntries.some((e) => e.key === key)) {
      allFullEntries.push({ key, ...info });
    }
  }

  return (productName: string, skuCode?: string) => {
    if (skuCode) {
      const hit = bySku.get(skuCode.toLowerCase());
      if (hit) return hit;
    }

    const key = normalizeMatchKey(productName);
    if (key) {
      const exact = byExactKey.get(key);
      if (exact) return exact;

      // Unique word-boundary prefix match (e.g. "kratos rl10" -> "kratos rl10 ring light...")
      const prefixMatches = allFullEntries.filter(
        (e) => e.key.startsWith(`${key} `) && e.key.length > key.length
      );
      if (prefixMatches.length === 1) {
        return prefixMatches[0];
      }
    }

    const model = extractProductModelCode(productName);
    if (model) {
      const hit = byModelCode.get(model);
      if (hit) return hit;
    }

    return null;
  };
}
