"""Builds the card index the app matches against: frontend/public/index/cards.{json,bin}.

Downloads card pictures from TCGdex, fingerprints them with the same model the browser runs, trains the small
classifier that tells Latin, Japanese and Chinese cards apart, and compresses the result. A first run takes about
20 minutes on 4 cores. Pictures and features are cached, so later runs only handle new cards.

    python tools/build_index.py --cache .cache/index

The fingerprint must match frontend/src/features/scanner/engine/cardIndex.ts. See docs/recognition.md.
"""

import argparse
import asyncio
import json
import random
import re
from pathlib import Path

import aiohttp
import cv2
import numpy as np
import onnxruntime

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "frontend/public/models/card-features.onnx"
OUTPUT = ROOT / "frontend/public/index"
API = "https://api.tcgdex.net/v2"

WIDTH, HEIGHT = 168, 224
PATCH_ROWS, PATCH_COLUMNS, PATCH_SIZE = 16, 12, 384
CELL_ROWS, CELL_COLUMNS = 4, 3
LENGTH = CELL_ROWS * CELL_COLUMNS * PATCH_SIZE
DIMENSIONS = 512
BATCH = 16
MEAN = np.float32([0.485, 0.456, 0.406])
DEVIATION = np.float32([0.229, 0.224, 0.225])

# Portuguese cards share pictures and numbers with English ones, so they only help train the script classifier.
INDEXED = {"en": "latin", "ja": "ja", "zh-tw": "zh-tw"}
TRAINING = {"en": "latin", "pt": "latin", "ja": "ja", "zh-tw": "zh-tw"}
# In these sets the holo and the plain version of a card have the same picture and different numbers.
OLD_SETS = re.compile(r"(base|gym|neo|ecard)\d+-")
TWIN_SIMILARITY = 0.55
SCRIPTS = ["latin", "ja", "zh-tw"]
TRAINING_PICTURES = 2500
SHOTS_PER_LANGUAGE = 1100


async def download(cache: Path, language: str, limit: int | None = None) -> list[str]:
    folder = cache / "pictures" / language
    folder.mkdir(parents=True, exist_ok=True)
    connector = aiohttp.TCPConnector(limit=16)
    async with aiohttp.ClientSession(trust_env=True, connector=connector) as session:
        async with session.get(f"{API}/{language}/cards") as response:
            response.raise_for_status()
            cards = await response.json()
        names = {card["id"]: card["name"] for card in cards}
        (cache / f"names-{language}.json").write_text(json.dumps(names, ensure_ascii=False))
        # TCG Pocket cards only exist in the phone game.
        cards = [card for card in cards if card.get("image") and "/tcgp/" not in card["image"]]
        if limit:
            cards = random.Random(1).sample(cards, limit)

        async def fetch(card: dict) -> str | None:
            path = picture_path(cache, language, card["id"])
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
            print("could not download", language, card["id"])
            return None

        found = await asyncio.gather(*(fetch(card) for card in cards))
    return [card_id for card_id in found if card_id]


def picture_path(cache: Path, language: str, card_id: str) -> Path:
    return cache / "pictures" / language / f"{card_id.replace('/', '_')}.webp"


class Fingerprinter:
    """Patch features averaged into cells. Each cell has length 1."""

    def __init__(self) -> None:
        self.session = onnxruntime.InferenceSession(str(MODEL))

    def __call__(self, pictures: list[np.ndarray]) -> np.ndarray:
        rows = []
        for start in range(0, len(pictures), BATCH):
            inputs = np.stack([self.prepare(picture) for picture in pictures[start : start + BATCH]])
            tokens = self.session.run(None, {self.session.get_inputs()[0].name: inputs})[0][:, 1:]
            cells = tokens.reshape(
                len(inputs), CELL_ROWS, PATCH_ROWS // CELL_ROWS, CELL_COLUMNS, PATCH_COLUMNS // CELL_COLUMNS, PATCH_SIZE
            ).mean((2, 4))
            rows.append(normalise(cells).reshape(len(inputs), -1))
        return np.concatenate(rows).astype(np.float32)

    @staticmethod
    def prepare(picture: np.ndarray) -> np.ndarray:
        small = cv2.resize(picture, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)[:, :, ::-1]
        return ((small / 255 - MEAN) / DEVIATION).transpose(2, 0, 1).astype(np.float32)


def features(cache: Path, language: str, card_ids: list[str], fingerprint: Fingerprinter) -> tuple[list[str], np.ndarray]:
    """One row per readable picture, reusing rows from earlier runs."""
    saved = cache / f"features-{language}.npz"
    ids, rows = [], np.zeros((0, LENGTH), np.float32)
    if saved.exists():
        with np.load(saved) as file:
            ids, rows = file["ids"].tolist(), file["rows"].astype(np.float32)
    missing = sorted(set(card_ids) - set(ids))
    for start in range(0, len(missing), 1600):
        pictures = [(i, cv2.imread(str(picture_path(cache, language, i)))) for i in missing[start : start + 1600]]
        pictures = [(i, picture) for i, picture in pictures if picture is not None]
        if pictures:
            ids += [i for i, _ in pictures]
            rows = np.concatenate([rows, fingerprint([picture for _, picture in pictures])])
            np.savez(saved, ids=np.array(ids), rows=rows.astype(np.float16))
        print(f"{language}: {len(ids)} fingerprints", flush=True)
    return ids, rows


def camera_shot(picture: np.ndarray, rng: random.Random) -> np.ndarray:
    """Makes a catalogue picture look like a camera crop: loose corners, blur, colour cast and glare."""
    height, width = picture.shape[:2]
    flat = np.float32([[0, 0], [width, 0], [width, height], [0, height]])
    loose = flat + np.float32([[rng.uniform(-0.05, 0.05) * width, rng.uniform(-0.04, 0.04) * height] for _ in range(4)])
    shot = cv2.warpPerspective(
        picture, cv2.getPerspectiveTransform(loose, flat), (width, height), borderValue=(25, 25, 25)
    )
    scale = rng.uniform(0.3, 0.6)
    shot = cv2.resize(cv2.resize(shot, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA), (width, height))
    cast = np.float32([1 + rng.uniform(-0.12, 0.12), 1, 1 + rng.uniform(-0.12, 0.12)])
    glare = np.zeros((height, width), np.float32)
    spot, size = (rng.randrange(width), rng.randrange(height)), (rng.randrange(20, 70), rng.randrange(10, 40))
    cv2.ellipse(glare, spot, size, rng.randrange(180), 0, 360, 1, -1)
    glare = cv2.GaussianBlur(glare, (0, 0), 12)[..., None] * 150
    return np.clip(shot * rng.uniform(0.55, 1.2) * cast + rng.uniform(-15, 15) + glare, 0, 255).astype(np.uint8)


def rough_shot(picture: np.ndarray, rng: random.Random) -> np.ndarray:
    """A camera shot as bad as real binder footage: motion blur, few pixels and JPEG noise on top."""
    shot = camera_shot(picture, rng)
    length = rng.randrange(1, 14)
    if length > 2:
        middle = length / 2 - 0.5
        streak = cv2.line(np.zeros((length, length), np.float32), (0, length // 2), (length - 1, length // 2), 1)
        streak = cv2.warpAffine(streak, cv2.getRotationMatrix2D((middle, middle), rng.uniform(0, 180), 1), (length, length))
        shot = cv2.filter2D(shot, -1, streak / max(streak.sum(), 1e-6))
    height, width = shot.shape[:2]
    scale = rng.uniform(0.15, 0.6)
    shot = cv2.resize(cv2.resize(shot, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA), (width, height))
    return cv2.imdecode(cv2.imencode(".jpg", shot, [cv2.IMWRITE_JPEG_QUALITY, rng.randrange(35, 90)])[1], 1)


def normalise(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-9)


def script_classifier(
    cache: Path, rows: dict[str, tuple[list[str], np.ndarray]], mean: np.ndarray, fingerprint: Fingerprinter
) -> np.ndarray:
    """Ridge regression to +1 for the right script and -1 for the others. One row per script, offset last."""
    rng = random.Random(9)
    samples, targets = [], []
    for language, script in TRAINING.items():
        ids = rows[language][0]
        chosen = rng.sample(ids, min(SHOTS_PER_LANGUAGE, len(ids)))
        # Only rough shots: trained on clean pictures too, it was confidently wrong more often on real footage.
        shots = [rough_shot(cv2.imread(str(picture_path(cache, language, card_id))), rng) for card_id in chosen]
        samples.append(fingerprint(shots))
        targets += [SCRIPTS.index(script)] * len(shots)
    inputs = np.concatenate(samples) - mean
    inputs = np.c_[inputs, np.ones(len(inputs), np.float32)]
    labels = np.array(targets)
    weight = np.sqrt(len(labels) / np.bincount(labels)[labels] / len(SCRIPTS)).astype(np.float32)[:, None]
    wanted = np.eye(len(SCRIPTS), dtype=np.float32)[labels] * 2 - 1
    weighted = inputs * weight
    ridge = 10 * np.eye(weighted.shape[1], dtype=np.float32)
    return np.linalg.solve(weighted.T @ weighted + ridge, weighted.T @ (wanted * weight)).T.astype(np.float32)


def find_twins(cache: Path, ids: list[str], centred: np.ndarray) -> list[list[str]]:
    """Pairs from the same old set with the same name and picture. Only their number tells them apart."""
    names = json.loads((cache / "names-en.json").read_text())
    groups: dict[tuple[str, str], list[int]] = {}
    for row, card_id in enumerate(ids):
        if OLD_SETS.match(card_id) and card_id in names:
            groups.setdefault((card_id.rsplit("-", 1)[0], names[card_id]), []).append(row)
    vectors = normalise(centred)
    return [
        [ids[a], ids[b]]
        for rows in groups.values()
        for place, a in enumerate(rows)
        for b in rows[place + 1 :]
        if vectors[a] @ vectors[b] >= TWIN_SIMILARITY
    ]


async def fetch_set_ids(language: str) -> list[str]:
    async with aiohttp.ClientSession(trust_env=True) as session:
        async with session.get(f"{API}/{language}/sets") as response:
            response.raise_for_status()
            return [card_set["id"] for card_set in await response.json()]


def write(cache: Path, rows: dict[str, tuple[list[str], np.ndarray]], fingerprint: Fingerprinter) -> None:
    everything = np.concatenate([rows[language][1] for language in INDEXED])
    mean = everything.mean(0)
    centred = everything - mean
    # Whitened PCA: what all cards share (borders, text boxes) is damped, what tells them apart is kept.
    variance, axes = np.linalg.eigh(centred.T @ centred)
    order = np.argsort(-variance)[:DIMENSIONS]
    projection = (axes[:, order] / np.sqrt(variance[order])).T.astype(np.float32)
    projection /= np.abs(projection).max()
    vectors = normalise(centred @ projection.T)
    classifier = script_classifier(cache, rows, mean, fingerprint)

    OUTPUT.mkdir(parents=True, exist_ok=True)
    groups, card_ids = [], []
    for language, script in INDEXED.items():
        ids = rows[language][0]
        groups.append({"script": script, "start": len(card_ids), "end": len(card_ids) + len(ids)})
        # Latin cards keep bare ids: English and Portuguese share them.
        card_ids += ids if script == "latin" else [f"{language}/{card_id}" for card_id in ids]
    english = rows["en"][0]
    manifest = {
        "cardIds": card_ids,
        "groups": groups,
        "twins": find_twins(cache, english, centred[: len(english)]),
        "portugueseSets": asyncio.run(fetch_set_ids("pt")),
        "dimensions": DIMENSIONS,
        "patches": {"rows": PATCH_ROWS, "columns": PATCH_COLUMNS, "size": PATCH_SIZE},
        "cells": {"rows": CELL_ROWS, "columns": CELL_COLUMNS},
        "projectionScale": 1 / 32767,
    }
    (OUTPUT / "cards.json").write_text(json.dumps(manifest, separators=(",", ":")))
    with open(OUTPUT / "cards.bin", "wb") as file:
        file.write(mean.astype("<f4").tobytes())
        file.write(classifier.astype("<f4").tobytes())
        file.write(np.round(projection * 32767).astype("<i2").tobytes())
        file.write(np.round(vectors * 127).astype(np.int8).tobytes())
    print(groups, f"{(OUTPUT / 'cards.bin').stat().st_size / 1e6:.1f} MB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/index")
    cache = parser.parse_args().cache
    fingerprint = Fingerprinter()
    rows = {}
    for language in TRAINING:
        limit = None if language in INDEXED else TRAINING_PICTURES
        card_ids = asyncio.run(download(cache, language, limit))
        rows[language] = features(cache, language, card_ids, fingerprint)
    write(cache, rows, fingerprint)


if __name__ == "__main__":
    main()
