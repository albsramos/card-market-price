import { useState, type CSSProperties } from 'react';
import { SegmentedControl } from '@/shared/ui/SegmentedControl/SegmentedControl';
import type { Language } from '../../domain/language';
import type { Finding } from '../../domain/scanLog';
import { useCurrency, useCardLanguage } from '../../hooks/usePreferences';
import { useScanner } from '../../hooks/useScanner';
import { CardSheet } from '../CardSheet/CardSheet';
import { ScanResults } from '../ScanResults/ScanResults';
import { CARD_LANGUAGES, PRICE_SOURCES } from '../switchOptions';
import { CardLabel } from './CardLabel/CardLabel';
import { CardCorners } from './CardCorners/CardCorners';
import { CardWall } from './CardWall/CardWall';
import styles from './Scanner.module.css';
import { ReadingPanel } from './ReadingPanel/ReadingPanel';
import { StartPanel } from './StartPanel/StartPanel';
import { StatusBar } from './StatusBar/StatusBar';

type Selection = Pick<Finding, 'key' | 'cardIds' | 'kind'>;

export function Scanner() {
  const scanner = useScanner();
  const [currency, setCurrency] = useCurrency();
  const [language, setLanguage] = useCardLanguage();
  const [selection, setSelection] = useState<Selection | null>(null);
  const { phase, frame, cards, findings } = scanner;

  const handleChoose = (cardId: string) => {
    if (!selection) return;
    scanner.resolve(selection.key, cardId);
    setSelection({ key: cardId, cardIds: [cardId], kind: 'identified' });
  };
  const handleLanguage = (next: Language) => {
    setLanguage(next);
    scanner.setLanguage(next);
  };
  const handleFinish = () => {
    setSelection(null);
    scanner.finish();
  };
  const handleNewScan = () => {
    setSelection(null);
    scanner.restart();
  };

  const languageSwitch = (
    <SegmentedControl label="Card language" options={CARD_LANGUAGES} value={language} onChange={handleLanguage} />
  );

  return (
    <main className={styles.root}>
      <div className={styles.stage} style={{ '--ratio': frame.width / frame.height } as CSSProperties}>
        <video ref={scanner.attachVideo} className={styles.video} playsInline muted />
        {phase === 'scanning' && (
          <div ref={scanner.attachOverlay} className={styles.overlay}>
            <CardCorners cards={cards} frame={frame} />
            {cards.map((card) => (
              <CardLabel key={card.trackId} card={card} frame={frame} preferredCurrency={currency} onSelect={setSelection} />
            ))}
          </div>
        )}
      </div>
      {phase === 'scanning' && (
        <>
          <div className={styles.language}>
            {languageSwitch}
          </div>
          <StatusBar foundCount={findings.length} waitingCount={scanner.waitingCount} onFinish={handleFinish}>
            <SegmentedControl label="Price source" options={PRICE_SOURCES} value={currency} onChange={setCurrency} />
          </StatusBar>
        </>
      )}
      {phase === 'finished' && (
        <ScanResults
          findings={findings}
          views={scanner.views}
          onOpen={setSelection}
          onRemove={scanner.remove}
          onNewScan={handleNewScan}
        />
      )}
      {(phase === 'idle' || phase === 'starting' || phase === 'failed') && (
        <>
          <CardWall />
          <StartPanel
            isStarting={phase === 'starting'}
            error={scanner.error}
            onStart={() => scanner.start(language)}
            onPickFile={(file) => scanner.startRecording(language, file)}
          >
            {languageSwitch}
          </StartPanel>
        </>
      )}
      {phase === 'reading' && (
        <>
          <CardWall />
          <ReadingPanel progress={scanner.progress} foundCount={findings.length} onStop={handleFinish} />
        </>
      )}
      {selection && (
        <CardSheet
          cardIds={selection.cardIds}
          kind={selection.kind}
          views={scanner.views}
          currency={currency}
          onChoose={handleChoose}
          onClose={() => setSelection(null)}
        />
      )}
    </main>
  );
}
