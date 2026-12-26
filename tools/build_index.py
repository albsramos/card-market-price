"""Builds the card index the app matches against: frontend/public/index/cards.{json,bin}.

Downloads every physical English card picture from TCGdex, fingerprints it with the same model the browser runs,
and compresses the result. Takes about 15 minutes on 4 cores. Downloads and features are kept in the cache folder, so
a second run only handles new cards.

    python tools/build_index.py --cache .cache/index

The fingerprint must match frontend/src/features/scanner/engine/cardIndex.ts. See docs/recognition.md.
"""

import argparse
import asyncio
import json
from pathlib import Path

import aiohttp
import cv2
import numpy as np
import onnxruntime

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "frontend/public/models/card-features.onnx"
OUTPUT = ROOT / "frontend/public/index"
API = "https://api.tcgdex.net/v2/en"

WIDTH, HEIGHT = 168, 224
PATCH_ROWS, PATCH_COLUMNS, PATCH_SIZE = 16, 12, 384
CELL_ROWS, CELL_COLUMNS = 4, 3
DIMENSIONS = 512
WHITENING = 1.0
BATCH = 16
MEAN = np.float32([0.485, 0.456, 0.406])
DEVIATION = np.float32([0.229, 0.224, 0.225])


async def download(cache: Path) -> list[str]:
    connector = aiohttp.TCPConnector(limit=16)
    async with aiohttp.ClientSession(trust_env=True, connector=connector) as session:
        async with session.get(f"{API}/cards") as response:
            response.raise_for_status()
            cards = await response.json()
        # TCG Pocket cards only exist in the phone game.
        cards = [card for card in cards if card.get("image") and "/tcgp/" not in card["image"]]

        async def fetch(card: dict) -> str | None:
            path = picture_path(cache, card["id"])
            if path.exists():
                return card["id"]
            for attempt in range(4):
                try:
                    async with session.get(f"{card['image']}/low.webp", timeout=aiohttp.ClientTimeout(30)) as response:
                        if response.status == 404:
                            return None
                        response.raise_for_status()
                        path.write_bytes(await response.read())
                        return card["id"]
                except (aiohttp.ClientError, asyncio.TimeoutError):
                    await asyncio.sleep(1 + 2 * attempt)
            print("could not download", card["id"])
            return None

        found = await asyncio.gather(*(fetch(card) for card in cards))
    return [card_id for card_id in found if card_id]


def picture_path(cache: Path, card_id: str) -> Path:
    return cache / "pictures" / f"{card_id.replace('/', '_')}.webp"


def features(cache: Path, card_ids: list[str]) -> tuple[list[str], np.ndarray]:
    """Patch features averaged into cells, one row per readable picture."""
    session = onnxruntime.InferenceSession(str(MODEL))
    kept, rows = [], []
    for start in range(0, len(card_ids), BATCH):
        batch = [(i, cv2.imread(str(picture_path(cache, i)))) for i in card_ids[start : start + BATCH]]
        batch = [(i, picture) for i, picture in batch if picture is not None]
        if not batch:
            continue
        inputs = np.stack([prepare(picture) for _, picture in batch])
        tokens = session.run(None, {session.get_inputs()[0].name: inputs})[0][:, 1:]
        cells = tokens.reshape(
            len(batch), CELL_ROWS, PATCH_ROWS // CELL_ROWS, CELL_COLUMNS, PATCH_COLUMNS // CELL_COLUMNS, PATCH_SIZE
        ).mean((2, 4))
        rows.append(normalise(cells).reshape(len(batch), -1))
        kept += [i for i, _ in batch]
        if start % (BATCH * 100) == 0:
            print(f"{start}/{len(card_ids)}", flush=True)
    return kept, np.concatenate(rows).astype(np.float32)


def prepare(picture: np.ndarray) -> np.ndarray:
    small = cv2.resize(picture, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)[:, :, ::-1]
    return ((small / 255 - MEAN) / DEVIATION).transpose(2, 0, 1).astype(np.float32)


def normalise(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-9)


def write(card_ids: list[str], rows: np.ndarray) -> None:
    """Whitened PCA: what all cards share (borders, text boxes) is damped, what tells them apart is kept."""
    mean = rows.mean(0)
    centred = rows - mean
    variance, axes = np.linalg.eigh(centred.T @ centred)
    order = np.argsort(-variance)[:DIMENSIONS]
    projection = (axes[:, order] / np.sqrt(variance[order]) ** WHITENING).T.astype(np.float32)
    projection /= np.abs(projection).max()

    vectors = normalise(centred @ projection.T)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "cardIds": card_ids,
        "dimensions": DIMENSIONS,
        "patches": {"rows": PATCH_ROWS, "columns": PATCH_COLUMNS, "size": PATCH_SIZE},
        "cells": {"rows": CELL_ROWS, "columns": CELL_COLUMNS},
        "projectionScale": 1 / 32767,
    }
    (OUTPUT / "cards.json").write_text(json.dumps(manifest, separators=(",", ":")))
    with open(OUTPUT / "cards.bin", "wb") as file:
        file.write(mean.astype("<f4").tobytes())
        file.write(np.round(projection * 32767).astype("<i2").tobytes())
        file.write(np.round(vectors * 127).astype(np.int8).tobytes())
    print(f"{len(card_ids)} cards, {(OUTPUT / 'cards.bin').stat().st_size / 1e6:.1f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/index")
    cache = parser.parse_args().cache
    (cache / "pictures").mkdir(parents=True, exist_ok=True)

    card_ids = asyncio.run(download(cache))
    saved = cache / "features.npz"
    known_ids, known_rows = [], np.zeros((0, CELL_ROWS * CELL_COLUMNS * PATCH_SIZE), np.float32)
    if saved.exists():
        with np.load(saved) as file:
            known_ids, known_rows = file["ids"].tolist(), file["rows"].astype(np.float32)
    missing = sorted(set(card_ids) - set(known_ids))
    if missing:
        new_ids, new_rows = features(cache, missing)
        known_ids, known_rows = known_ids + new_ids, np.concatenate([known_rows, new_rows])
        np.savez(saved, ids=np.array(known_ids), rows=known_rows.astype(np.float16))
    write(known_ids, known_rows)


if __name__ == "__main__":
    main()
