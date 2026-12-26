import { useState } from 'react';
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH, type Thumbnail } from '../../domain/signature';
import styles from './CardPicture.module.css';

type CardPictureProps = {
  /** Undefined while it isn't known yet, null when there is no picture. */
  url: string | null | undefined;
  /** How the camera saw the card. Shown blurred until the picture is there. */
  thumbnail: Thumbnail | undefined;
  /** For placement only. */
  className?: string;
};

/** Always takes up the space of a card, so nothing jumps when the picture arrives. */
export function CardPicture({ url, thumbnail, className }: CardPictureProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const isMissing = url === null || (url !== undefined && url === failedUrl);
  const state = isMissing ? 'missing' : url !== undefined && url === loadedUrl ? 'loaded' : 'loading';

  const draw = (canvas: HTMLCanvasElement | null) => {
    if (thumbnail) canvas?.getContext('2d')?.putImageData(new ImageData(thumbnail, SIGNATURE_WIDTH), 0, 0);
  };

  return (
    <span className={[styles.root, className].filter(Boolean).join(' ')} data-state={state}>
      {thumbnail && <canvas ref={draw} className={styles.blurred} width={SIGNATURE_WIDTH} height={SIGNATURE_HEIGHT} />}
      {url && !isMissing && (
        <img
          className={styles.image}
          src={url}
          crossOrigin="anonymous"
          alt=""
          onLoad={() => setLoadedUrl(url)}
          onError={() => setFailedUrl(url)}
        />
      )}
    </span>
  );
}
