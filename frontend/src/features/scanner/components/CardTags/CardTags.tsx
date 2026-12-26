import { Tag } from '@/shared/ui/Tag/Tag';
import { LANGUAGES } from '../../domain/language';
import type { PricedCard } from '../../domain/price';
import styles from './CardTags.module.css';

type CardTagsProps = {
  card: PricedCard;
  isLanguageShown?: boolean;
  /** Off while it isn't known which version of the card this is. */
  isVersionShown?: boolean;
};

/** Which printing this is: language, set and number. */
export function CardTags({ card, isLanguageShown = true, isVersionShown = true }: CardTagsProps) {
  return (
    <span className={styles.root}>
      {isLanguageShown && <Tag>{LANGUAGES[card.language].name}</Tag>}
      <Tag>{card.setName}</Tag>
      {isVersionShown && <Tag variant="outline">{card.number}</Tag>}
      {isVersionShown && card.isHolo && <Tag variant="shiny">Holo</Tag>}
    </span>
  );
}
