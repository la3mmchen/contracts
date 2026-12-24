import { Contract } from '../types/contract';
import { matchByAi, MistralConfig } from './mistral';
import { matchByRules } from './rules';
import { MatchDocument, MatchResult, Usage } from './types';

// Raise this when prompt or rules change: the scope "outdated" then finds
// results made by an older version.
export const MATCHER_VERSION = 2;

/** Combine the number match and the AI answer. Both have to agree. */
export function combine(rule: MatchResult | null, ai: MatchResult): MatchResult {
  if (!rule) return ai;
  if (ai.kind === 'link' && ai.contractId === rule.contractId) {
    // Number and AI agree, so a second candidate named by the AI is no concern.
    const { check: _check, alternativeContractId: _alternative, ...agreed } = ai;
    return { ...agreed, source: 'rule', confidence: 1, reason: `Number found. ${ai.reason}` };
  }
  return {
    ...rule,
    role: ai.role ?? rule.role,
    confidence: 0.5,
    reason: `${rule.reason}, but the AI says ${ai.kind === 'link' ? 'another contract' : ai.kind}: ${ai.reason}`,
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
  return { result: combine(matchByRules(doc, contracts), result), usage };
}
