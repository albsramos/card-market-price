"""Builds frontend/snapshot: prices and small pictures for a copy of the app that can't reach the price service.

    python tools/build_snapshot.py --cache .cache/index

Also writes frontend/public/unlimited: pictures of the oldest cards without the 1st Edition stamp, for the live app.
Used by `make artifact`. Prices are fetched once per card and kept in the cache; delete prices.jsonl to refresh them.
Cards are spread over files by `shard_of`. That and the size of the picture sheets must match frontend/src/features/scanner/api/snapshot.ts.
"""

import argparse
import asyncio
import json
import random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import aiohttp
import cv2
import numpy as np

from first_edition import STAMPED_SETS, StampRemover, is_stamped

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "frontend/snapshot"
UNLIMITED = ROOT / "frontend/public/unlimited"
WALL_LIST = ROOT / "frontend/src/features/scanner/components/Scanner/WallCard/cardPictures.ts"
API = "https://api.tcgdex.net/v2"
SHARDS = 26
PICTURE_SIZE = (90, 124)
SHEET_COLUMNS = 32
WALL_PICTURES = 40


def shard_of(card_id: str) -> int:
    total = 0
    for letter in card_id:
        total = (total * 31 + ord(letter)) % 65521
    return total % SHARDS


def slim(card: dict) -> dict:
    count = (card["set"].get("cardCount") or {}).get("official")
    kept = {key: card[key] for key in ("id", "name", "localId", "pricing") if card.get(key)}
    return {**kept, "set": {"name": card["set"]["name"], **({"cardCount": {"official": count}} if count else {})}}


async def fetch_prices(cache: Path, card_ids: list[str]) -> dict[str, dict]:
    saved = cache / "prices.jsonl"
    cards = {}
    if saved.exists():
        with open(saved) as file:
            cards = dict(json.loads(line) for line in file)
    missing = [card_id for card_id in card_ids if card_id not in cards]
    async with aiohttp.ClientSession(trust_env=True, connector=aiohttp.TCPConnector(limit=12)) as session:
        with open(saved, "a") as file:

            async def fetch(index_id: str) -> None:
                language, card_id = index_id.split("/") if "/" in index_id else ("en", index_id)
                for attempt in range(4):
                    try:
                        url = f"{API}/{language}/cards/{card_id}"
                        async with session.get(url, timeout=aiohttp.ClientTimeout(30)) as response:
                            if response.status == 404:
                                return
                            response.raise_for_status()
                            cards[index_id] = slim(await response.json())
                            file.write(json.dumps([index_id, cards[index_id]], ensure_ascii=False) + "\n")
                            return
                    except (aiohttp.ClientError, asyncio.TimeoutError):
                        await asyncio.sleep(2 + 3 * attempt)
                print("could not fetch", index_id)

            for start in range(0, len(missing), 1000):
                await asyncio.gather(*(fetch(card_id) for card_id in missing[start : start + 1000]))
                print(f"{len(cards)} of {len(card_ids)} prices", flush=True)
    return cards


def picture_path(cache: Path, index_id: str) -> Path:
    language, card_id = index_id.split("/") if "/" in index_id else ("en", index_id)
    return cache / "pictures" / language / f"{card_id}.webp"


def sheet_of(pictures: list[np.ndarray]) -> np.ndarray:
    width, height = PICTURE_SIZE
    rows = -(-len(pictures) // SHEET_COLUMNS)
    sheet = np.zeros((rows * height, SHEET_COLUMNS * width, 3), np.uint8)
    for number, picture in enumerate(pictures):
        top, left = number // SHEET_COLUMNS * height, number % SHEET_COLUMNS * width
        sheet[top : top + height, left : left + width] = picture
    return sheet


def write(cache: Path, card_ids: list[str], cards: dict[str, dict]) -> None:
    for folder in ("prices", "pictures", "wall"):
        (OUTPUT / folder).mkdir(parents=True, exist_ok=True)
    stamps = StampRemover(cache / "pictures/en")

    def small_picture(index_id: str) -> np.ndarray:
        picture = cv2.imread(str(picture_path(cache, index_id)))
        if is_stamped(index_id):
            picture = stamps.remove(picture)
        return cv2.resize(picture, PICTURE_SIZE, interpolation=cv2.INTER_AREA)

    def write_shard(number: int) -> None:
        shard = [card_id for card_id in priced if shard_of(card_id) == number]
        entries = {card_id: {"card": cards[card_id], "picture": place} for place, card_id in enumerate(shard)}
        text = json.dumps(entries, ensure_ascii=False, separators=(",", ":"))
        (OUTPUT / f"prices/{number}.json").write_text(text)
        sheet = sheet_of([pictures[card_id] for card_id in shard])
        cv2.imwrite(str(OUTPUT / f"pictures/{number}.webp"), sheet, [cv2.IMWRITE_WEBP_QUALITY, 50])

    priced = [card_id for card_id in card_ids if card_id in cards]
    with ThreadPoolExecutor() as pool:
        pictures = dict(zip(priced, pool.map(small_picture, priced)))
        list(pool.map(write_shard, range(SHARDS)))
    unlimited = {card_id: pictures[card_id] for card_id in priced if STAMPED_SETS.match(card_id)}
    # The live app shows the source's own pictures, except for these.
    UNLIMITED.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(UNLIMITED / "sheet.webp"), sheet_of(list(unlimited.values())), [cv2.IMWRITE_WEBP_QUALITY, 60])
    (UNLIMITED / "cards.json").write_text(json.dumps(list(unlimited), separators=(",", ":")))
    listed = WALL_LIST.read_text().split("`")[1].split()
    paths = [picture_path(cache, "-".join(path.split("/")[1:])) for path in listed]
    chosen = random.Random(3).sample([path for path in paths if path.exists()], WALL_PICTURES)
    for number, path in enumerate(chosen):
        (OUTPUT / f"wall/{number}.webp").write_bytes(path.read_bytes())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/index")
    cache = parser.parse_args().cache
    card_ids = json.loads((ROOT / "frontend/public/index/cards.json").read_text())["cardIds"]
    write(cache, card_ids, asyncio.run(fetch_prices(cache, card_ids)))


if __name__ == "__main__":
    main()
