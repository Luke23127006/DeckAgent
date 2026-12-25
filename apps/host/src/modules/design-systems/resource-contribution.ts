export interface ProposalInput {
  requested: boolean
  clean: boolean
  permitted: boolean
  open: boolean
  limited: boolean
  difference: 'equal' | 'values' | 'theme' | 'parameters' | 'correction' | 'semantics' | 'structure'
}

type Action = 'private' | 'blocked' | 'reuse' | 'revise' | 'limited' | 'variant' | 'release' | 'compare' | 'new'

export function classifyContribution(input: ProposalInput): Action {
  if (!input.requested) return 'private'
  if (!input.clean || !input.permitted) return 'blocked'
  if (input.difference === 'equal') return 'reuse'
  if (input.difference === 'values' || input.difference === 'theme') return 'private'
  if (input.open) return 'revise'
  if (input.limited) return 'limited'
  switch (input.difference) {
    case 'parameters':
      return 'variant'
    case 'correction':
      return 'release'
    case 'semantics':
      return 'compare'
    case 'structure':
      return 'new'
  }
}
