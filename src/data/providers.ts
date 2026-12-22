export type AiProviderId = 'gemini' | 'anthropic' | 'openai' | 'groq';

export interface AiProviderMeta {
  id: AiProviderId;
  name: string;
  shortName: string;
  defaultModel: string;
  suggestedModels: { id: string; label: string }[];
  keyPortalUrl: string;
  keyPortalLabel: string;
  keyPrefixHint: string;
  pricingNote: string;
  steps: string[];
}

export const AI_PROVIDERS: AiProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    suggestedModels: [
      { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' },
      { id: 'gemini-2.5-pro', label: 'gemini-2.5-pro (Higher reasoning)' },
      { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite' },
    ],
    keyPortalUrl: 'https://aistudio.google.com/app/apikey',
    keyPortalLabel: 'Get Gemini API Key (Google AI Studio)',
    keyPrefixHint: 'AIza...',
    pricingNote: 'Free tier available with a Google account.',
    steps: [
      'Open Google AI Studio using the link above.',
      'Sign in with Google and click "Create API key".',
      'Copy the key (starts with AIza…) and paste it back here.',
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    shortName: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: [
      { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile (Recommended)' },
      { id: 'llama-3.1-8b-instant', label: 'llama-3.1-8b-instant (Ultra fast)' },
    ],
    keyPortalUrl: 'https://console.groq.com/keys',
    keyPortalLabel: 'Get Groq API Key (Groq Console)',
    keyPrefixHint: 'gsk_...',
    pricingNote: 'Generous free tier available for testing.',
    steps: [
      'Open Groq Console using the link above.',
      'Sign in and click "Create API Key".',
      'Copy the key (starts with gsk_…) and paste it back here.',
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    defaultModel: 'claude-haiku-4-5',
    suggestedModels: [
      { id: 'claude-haiku-4-5', label: 'claude-haiku-4-5 (Fast)' },
      { id: 'claude-sonnet-4-6', label: 'claude-sonnet-4-6 (Thorough)' },
    ],
    keyPortalUrl: 'https://console.anthropic.com/settings/keys',
    keyPortalLabel: 'Get Claude API Key (Anthropic Console)',
    keyPrefixHint: 'sk-ant-...',
    pricingNote: 'Requires API credits in Anthropic Console.',
    steps: [
      'Open Anthropic Console using the link above.',
      'Go to API Keys and click "Create Key".',
      'Copy the key (starts with sk-ant-…) and paste it back here.',
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: [
      { id: 'gpt-4o-mini', label: 'gpt-4o-mini (Recommended · Low cost)' },
      { id: 'gpt-4o', label: 'gpt-4o (High accuracy)' },
    ],
    keyPortalUrl: 'https://platform.openai.com/api-keys',
    keyPortalLabel: 'Get OpenAI API Key (OpenAI Platform)',
    keyPrefixHint: 'sk-...',
    pricingNote: 'Requires OpenAI API billing credits.',
    steps: [
      'Open OpenAI Platform using the link above.',
      'Click "Create new secret key".',
      'Copy the key (starts with sk-…) and paste it back here.',
    ],
  },
];

export function getProviderMeta(id: AiProviderId): AiProviderMeta {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}
