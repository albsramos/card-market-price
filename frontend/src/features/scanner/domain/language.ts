export type Language = 'en' | 'pt' | 'ja' | 'zh-tw';
/** What a picture can show. English and Portuguese cards look the same from a camera's distance. */
export type Script = 'latin' | 'ja' | 'zh-tw';

type LanguageInfo = { name: string; ownName: string; tag: string; script: Script; cardmarketId: number };

export const LANGUAGES: Record<Language, LanguageInfo> = {
  en: { name: 'English', ownName: 'English', tag: 'EN', script: 'latin', cardmarketId: 1 },
  pt: { name: 'Portuguese', ownName: 'Português', tag: 'PT', script: 'latin', cardmarketId: 8 },
  ja: { name: 'Japanese', ownName: '日本語', tag: 'JP', script: 'ja', cardmarketId: 7 },
  'zh-tw': { name: 'Chinese', ownName: '中文', tag: 'ZH', script: 'zh-tw', cardmarketId: 11 },
};

/** English ids are bare ("swsh7-215"), others carry their language ("pt/swsh7-215", "ja/SV4a-360"). */
export function toCardId(language: Language, id: string): string {
  return language === 'en' ? id : `${language}/${id}`;
}

export function parseCardId(cardId: string): { language: Language; id: string } {
  const [prefix, id] = cardId.split('/');
  if (id && (prefix === 'pt' || prefix === 'ja' || prefix === 'zh-tw')) return { language: prefix, id };
  return { language: 'en', id: cardId };
}
