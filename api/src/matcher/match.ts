import { Language } from '../language';
import { Contract } from '../types/contract';
import { matchByAi, MistralConfig } from './mistral';
import { matchByRules } from './rules';
import { MatchDocument, MatchResult, Usage } from './types';

// Raise this when prompt or rules change: the scope "outdated" then finds
// results made by an older version.
export const MATCHER_VERSION = 2;

const TEXTS = {
  en: {
    agreed: (reason: string) => `Number found. ${reason}`,
    disagreed: (rule: string, says: string, reason: string) => `${rule}, but the AI says ${says}: ${reason}`,
    says: { link: 'another contract', 'new-contract': 'new contract', unrelated: 'unrelated' },
  },
  de: {
    agreed: (reason: string) => `Nummer gefunden. ${reason}`,
    disagreed: (rule: string, says: string, reason: string) => `${rule}, die KI sagt aber „${says}“: ${reason}`,
    says: { link: 'anderer Vertrag', 'new-contract': 'neuer Vertrag', unrelated: 'gehört zu keinem Vertrag' },
  },
};

/** Combine the number match and the AI answer. Both have to agree. */
export function combine(rule: MatchResult | null, ai: MatchResult, language: Language = 'en'): MatchResult {
  if (!rule) return ai;
  const texts = TEXTS[language];
  if (ai.kind === 'link' && ai.contractId === rule.contractId) {
    // Number and AI agree, so a second candidate named by the AI is no concern.
    const { check: _check, alternativeContractId: _alternative, ...agreed } = ai;
    return { ...agreed, source: 'rule', confidence: 1, reason: texts.agreed(ai.reason) };
  }
  return {
    ...rule,
    role: ai.role ?? rule.role,
    confidence: 0.5,
    reason: texts.disagreed(rule.reason, texts.says[ai.kind], ai.reason),
    check: 'number-and-ai-disagree',
    alternativeContractId: ai.contractId,
  };
}

export async function matchDocument(
  doc: MatchDocument,
  contracts: Contract[],
  config: MistralConfig
): Promise<{ result: MatchResult; usage: Usage }> {
  const { result, usage } = await matchByAi(doc, contracts, config);
  return { result: combine(matchByRules(doc, contracts, config.language), result, config.language), usage };
}
