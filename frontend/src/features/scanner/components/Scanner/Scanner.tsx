import { useState, type CSSProperties } from 'react';
import { useCurrency } from '../../hooks/useCurrency';
import { useScanner } from '../../hooks/useScanner';
import { CardSheet } from '../CardSheet/CardSheet';
import { CurrencySwitch } from '../CurrencySwitch/CurrencySwitch';
import { ScanResults } from '../ScanResults/ScanResults';
import { CardLabel } from './CardLabel/CardLabel';
import { CardOutlines } from './CardOutlines/CardOutlines';
import { CardWall } from './CardWall/CardWall';
import styles from './Scanner.module.css';
import { StartPanel } from './StartPanel/StartPanel';
import { StatusBar } from './StatusBar/StatusBar';

type Selection = { key: string; cardIds: string[] };

export function Scanner() {
  const scanner = useScanner();
  const [currency, setCurrency] = useCurrency();
  const [selection, setSelection] = useState<Selection | null>(null);
  const { phase, frame, cards, findings } = scanner;

  const handleChoose = (cardId: string) => {
    if (!selection) return;
    scanner.resolve(selection.key, cardId);
    setSelection({ key: cardId, cardIds: [cardId] });
  };
  const handleFinish = () => {
    setSelection(null);
    scanner.finish();
  };
  const handleNewScan = () => {
    setSelection(null);
    scanner.start();
  };

  return (
    <main className={styles.root}>
      <div className={styles.stage} style={{ '--ratio': frame.width / frame.height } as CSSProperties}>
        <video ref={scanner.attachVideo} className={styles.video} playsInline muted />
        {phase === 'scanning' && (
          <>
            <CardOutlines cards={cards} frame={frame} />
            {cards.map((card) => (
              <CardLabel key={card.trackId} card={card} frame={frame} currency={currency} onSelect={setSelection} />
            ))}
          </>
        )}
      </div>
      {phase === 'scanning' && (
        <StatusBar foundCount={findings.length} waitingCount={scanner.waitingCount} onFinish={handleFinish}>
          <CurrencySwitch currency={currency} onChange={setCurrency} />
        </StatusBar>
      )}
      {phase === 'finished' && (
        <ScanResults
          findings={findings}
          currency={currency}
          onCurrencyChange={setCurrency}
          onOpen={setSelection}
          onRemove={scanner.remove}
          onNewScan={handleNewScan}
        />
      )}
      {(phase === 'idle' || phase === 'starting' || phase === 'failed') && (
        <>
          <CardWall />
          <StartPanel isStarting={phase === 'starting'} error={scanner.error} onStart={scanner.start} />
        </>
      )}
      {selection && (
        <CardSheet
          cardIds={selection.cardIds}
          currency={currency}
          onChoose={handleChoose}
          onClose={() => setSelection(null)}
        />
      )}
    </main>
  );
}
