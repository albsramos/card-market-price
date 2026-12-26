"""Trains the model that reads the printed number of an old card: frontend/public/models/card-number.onnx.

A holo and its plain version share a picture in the oldest sets, so only the number tells them apart. The model sees
the bottom right of a flattened card, finds the "/" of "15/64" and gives the odds of each digit before it.

It learns from sharp catalogue pictures made to look like camera shots. The cards of every twin pair are left out of
training, and are what it is tested on. Needs torch and onnx besides tools/requirements.txt. Takes about 15 minutes on
4 cores.

    python tools/train_number_reader.py --cache .cache/index

The crop must match frontend/src/features/scanner/engine/numberReader.ts. See docs/recognition.md.
"""

import argparse
import asyncio
import json
import math
import multiprocessing
import random
import re
from collections import deque
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import aiohttp
import cv2
import numpy as np
import torch
from torch import nn
from torch.nn import functional

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "frontend/public/index/cards.json"
OUTPUT = ROOT / "frontend/public/models/card-number.onnx"
SETS = re.compile(r"(base[1-5]|gym[12]|neo[1-4]|ecard[1-3])-\d+$")

PICTURE = (600, 825)
# The crop, in pixels of a card of CARD size.
CARD = (735, 1011)
LEFT, TOP, WIDTH, HEIGHT = 522, 912, 216, 88
STRIDE = 4
BLUR = 12
# Hundreds, tens, ones: 0 to 9, or 10 for nothing printed there.
PLACES, DIGITS = 3, 11
BATCH = 48

# Where to look for the part of the number a whole set shares, such as "/64", as left, top, right, bottom. Then where
# the "/" is from that box's corner. Found once by averaging each set.
WIDE, NARROW, E_READER = (536, 784, 564, 804), (548, 784, 566, 804), (446, 756, 496, 776)
SLASH = {
    "base1": (WIDE, (-3.5, 9.7)),
    "base2": (NARROW, (-11.8, 8.5)),
    "base3": (NARROW, (-9, 11.8)),
    "base4": (WIDE, (-5.5, 9.3)),
    "base5": (NARROW, (-12.5, 11.3)),
    "gym1": (WIDE, (-3.5, 9)),
    "gym2": (WIDE, (-3.6, 10.2)),
    "neo1": (WIDE, (-6, 7.2)),
    "neo2": (NARROW, (-14, 9.3)),
    "neo3": (NARROW, (-14.5, 7.3)),
    "neo4": (WIDE, (-6.1, 9.3)),
    "ecard1": (E_READER, (26.7, 15.5)),
    "ecard2": (E_READER, (25.8, 12.7)),
    "ecard3": (E_READER, (23.8, 12.7)),
}
SEARCH = 14
MIN_FIT = 0.6

pictures: dict[str, np.ndarray] = {}
slashes: dict[str, tuple[float, float]] = {}


async def download(folder: Path, card_ids: list[str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    async with aiohttp.ClientSession(trust_env=True, connector=aiohttp.TCPConnector(limit=16)) as session:

        async def fetch(card_id: str) -> None:
            path = folder / f"{card_id}.webp"
            if path.exists():
                return
            set_id, number = card_id.split("-")
            series = re.match("[a-z]+", set_id)[0]
            url = f"https://assets.tcgdex.net/en/{series}/{set_id}/{number}/high.webp"
            async with session.get(url, timeout=aiohttp.ClientTimeout(60)) as response:
                response.raise_for_status()
                path.write_bytes(await response.read())

        await asyncio.gather(*(fetch(card_id) for card_id in card_ids))


def load(folder: Path, card_ids: list[str]) -> dict[str, np.ndarray]:
    return {
        card_id: cv2.cvtColor(cv2.resize(cv2.imread(str(folder / f"{card_id}.webp")), PICTURE), cv2.COLOR_BGR2GRAY)
        for card_id in card_ids
    }


def find_slashes(cards: dict[str, np.ndarray]) -> dict[str, tuple[float, float]]:
    """Lines up the shared part of the number within each set. Cards where it isn't found for sure are left out."""

    def detail(picture: np.ndarray) -> np.ndarray:
        grey = picture.astype(np.float32)
        return np.abs(grey - cv2.GaussianBlur(grey, (0, 0), 6))

    def fits(template: np.ndarray) -> dict[str, tuple[float, int, int]]:
        found = {}
        for card_id, picture in details.items():
            window = picture[top - SEARCH : bottom + SEARCH, left - SEARCH : right + SEARCH]
            _, fit, _, (x, y) = cv2.minMaxLoc(cv2.matchTemplate(window, template, cv2.TM_CCOEFF_NORMED))
            found[card_id] = (fit, x - SEARCH, y - SEARCH)
        return found

    result = {}
    for set_id, ((left, top, right, bottom), (slash_x, slash_y)) in SLASH.items():
        details = {i: detail(picture) for i, picture in cards.items() if i.startswith(f"{set_id}-")}
        some = list(details.values())[:: max(1, len(details) // 8)]
        tries = [fits(picture[top:bottom, left:right]) for picture in some]
        best = max(tries, key=lambda found: np.median([fit for fit, _, _ in found.values()]))
        for _ in range(2):
            patches = [
                details[i][top + y : bottom + y, left + x : right + x] for i, (fit, x, y) in best.items() if fit > 0.5
            ]
            whole = [patch for patch in patches if patch.shape == (bottom - top, right - left)]
            best = fits(np.mean(whole, axis=0).astype(np.float32))
        for card_id, (fit, x, y) in best.items():
            if fit >= MIN_FIT:
                result[card_id] = (left + x + slash_x, top + y + slash_y)
    return result


def contrast(grey: np.ndarray) -> np.ndarray:
    detail = grey.astype(np.float32)
    detail = detail - cv2.GaussianBlur(detail, (0, 0), BLUR)
    return detail / (np.sqrt((detail**2).mean()) + 3)


def camera_crop(
    picture: np.ndarray, slash: tuple[float, float], rng: random.Random, widths: tuple[int, int], looseness: float
) -> tuple[np.ndarray, np.ndarray]:
    """The crop the app would make from a frame where the card is some pixels wide, and where the "/" is in it."""
    scale = widths[0] * (widths[1] / widths[0]) ** rng.random() / PICTURE[0]
    corners = np.float32([[0, 0], [PICTURE[0], 0], PICTURE, [0, PICTURE[1]]])
    loose = corners + np.float32(
        [[rng.uniform(-looseness, looseness) * side for side in PICTURE] for _ in range(4)]
    )

    # Only the bottom right of the frame is drawn.
    to_frame = np.float32([[scale, 0, 4 - 360 * scale], [0, scale, 4 - 690 * scale], [0, 0, 1]])
    size = (int(240 * scale) + 30, int(135 * scale) + 30)
    soft = picture if scale > 0.9 else cv2.GaussianBlur(picture, (0, 0), 0.45 / scale)
    frame = cv2.warpPerspective(soft, to_frame, size, borderValue=rng.randrange(30, 220)).astype(np.float32)

    length = rng.choice([0, 0, 2, 3, 4])
    if length:
        angle = rng.uniform(0, math.pi)
        dx, dy = length / 2 * math.cos(angle), length / 2 * math.sin(angle)
        streak = cv2.line(np.zeros((9, 9), np.float32), (round(4 - dx), round(4 - dy)), (round(4 + dx), round(4 + dy)), 1)
        frame = cv2.filter2D(frame, -1, streak / streak.sum())
    frame = cv2.GaussianBlur(frame, (0, 0), rng.uniform(0.3, 1.1)) * rng.uniform(0.45, 1.1) + rng.uniform(0, 60)
    if rng.random() < 0.25:
        rows, columns = np.mgrid[0 : size[1], 0 : size[0]]
        across = (columns - rng.uniform(0, size[0])) / rng.uniform(8, 50)
        down = (rows - rng.uniform(0, size[1])) / rng.uniform(8, 50)
        frame += rng.uniform(30, 130) * np.exp(-(across**2 + down**2))
    frame += np.random.default_rng(rng.getrandbits(32)).normal(0, rng.uniform(1, 7), frame.shape)
    quality = [cv2.IMWRITE_JPEG_QUALITY, rng.randrange(45, 95)]
    frame = cv2.imdecode(cv2.imencode(".jpg", np.clip(frame, 0, 255).astype(np.uint8), quality)[1], 0)

    # Cut out by corners that are slightly wrong, as the card finder's are.
    flat = np.float32([[0, 0], [CARD[0], 0], CARD, [0, CARD[1]]])
    to_crop = np.float32([[1, 0, -LEFT], [0, 1, -TOP], [0, 0, 1]]) @ cv2.getPerspectiveTransform(loose, flat)
    crop = cv2.warpPerspective(
        frame, to_crop @ np.linalg.inv(to_frame), (WIDTH, HEIGHT), borderMode=cv2.BORDER_REPLICATE
    )
    x, y, w = to_crop @ np.float32([*slash, 1])
    return contrast(crop), np.float32([x / w, y / w])


def digits_of(card_id: str) -> list[int]:
    printed = card_id.split("-")[1].rjust(PLACES)
    return [DIGITS - 1 if digit == " " else int(digit) for digit in printed]


def start_worker(folder: Path, places: dict[str, tuple[float, float]]) -> None:
    cv2.setNumThreads(1)
    pictures.update(load(folder, list(places)))
    slashes.update(places)


def make_batch(seed: int, difficulty: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rng = random.Random(seed)
    chosen = rng.choices(list(slashes), k=BATCH)
    widths, looseness = (round(420 - 250 * difficulty), 560), 0.004 + 0.021 * difficulty
    crops = [camera_crop(pictures[i], slashes[i], rng, widths, looseness) for i in chosen]
    return np.stack([crop for crop, _ in crops]), np.array([digits_of(i) for i in chosen]), np.stack([at for _, at in crops])


def layer(inputs: int, outputs: int, size: int = 3, stride: int = 1) -> nn.Sequential:
    convolution = nn.Conv2d(inputs, outputs, size, stride, size // 2, bias=False)
    return nn.Sequential(convolution, nn.BatchNorm2d(outputs), nn.ReLU())


def wide_layer(inputs: int, outputs: int, reach: int) -> nn.Sequential:
    spread = nn.Conv2d(inputs, inputs, 3, 1, reach, reach, groups=inputs, bias=False)
    return nn.Sequential(spread, nn.BatchNorm2d(inputs), nn.ReLU(), layer(inputs, outputs, 1))


class NumberReader(nn.Module):
    """Odds of each digit as seen from every spot, averaged by how likely that spot is the "/"."""

    def __init__(self) -> None:
        super().__init__()
        self.body = nn.Sequential(
            layer(1, 16, 5, 2), layer(16, 24), layer(24, 40, 3, 2), layer(40, 48),
            wide_layer(48, 64, 2), wide_layer(64, 64, 2), wide_layer(64, 96, 3),
        )  # fmt: skip
        self.digits = nn.Conv2d(96, PLACES * DIGITS, 1)
        self.slash = nn.Conv2d(96, 1, 1)

    def maps(self, crops: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        seen = self.body(crops)
        spots = self.slash(seen).flatten(1)
        digits = self.digits(seen).reshape(-1, PLACES, DIGITS, spots.shape[1])
        return spots, digits.log_softmax(2)

    def forward(self, crops: torch.Tensor) -> torch.Tensor:
        spots, digits = self.maps(crops)
        return (digits * spots.softmax(-1)[:, None, None]).sum(-1).log_softmax(-1)


def loss_of(model: NumberReader, crops: torch.Tensor, digits: torch.Tensor, slash: torch.Tensor) -> torch.Tensor:
    spots, odds = model.maps(crops)
    columns, rows = math.ceil(WIDTH / STRIDE), math.ceil(HEIGHT / STRIDE)
    column = (slash[:, 0] / STRIDE).round().long().clamp(0, columns - 1)
    row = (slash[:, 1] / STRIDE).round().long().clamp(0, rows - 1)
    total = 0.3 * functional.cross_entropy(spots, row * columns + column, label_smoothing=0.02)
    # The spots next to the "/" should read the same number.
    around = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]
    for right, down in around:
        spot = (row + down).clamp(0, rows - 1) * columns + (column + right).clamp(0, columns - 1)
        read = odds[torch.arange(len(crops)), :, :, spot]
        total = total + functional.nll_loss(read.flatten(0, 1), digits.flatten()) / len(around)
    return total


def train(folder: Path, places: dict[str, tuple[float, float]], steps: int) -> NumberReader:
    torch.manual_seed(0)
    model = NumberReader()
    optimizer = torch.optim.AdamW(model.parameters(), weight_decay=0.02)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, 1e-2, total_steps=steps, pct_start=0.15)
    average = None
    # Forked workers would hang on the threads OpenCV has already started here.
    fresh = multiprocessing.get_context("spawn")
    with ProcessPoolExecutor(2, fresh, start_worker, (folder, places)) as pool:
        waiting: deque = deque()
        for step in range(steps):
            while len(waiting) < 8 and step + len(waiting) < steps:
                ahead = step + len(waiting)
                # Easy pictures first: large, sharp and well cut.
                waiting.append(pool.submit(make_batch, ahead, min(1, max(0, (ahead / steps - 0.25) / 0.4))))
            crops, digits, slash = (torch.tensor(part) for part in waiting.popleft().result())
            loss = loss_of(model, crops[:, None], digits, slash)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            schedule.step()
            average = loss.item() if average is None else 0.97 * average + 0.03 * loss.item()
            if step % 100 == 99:
                print(f"step {step + 1}: loss {average:.3f}", flush=True)
    return model.eval()


def test(model: NumberReader, cards: dict[str, np.ndarray], places: dict, twins: list[list[str]]) -> None:
    """How often one simulated shot of a card it never saw picks the right twin."""
    rng = random.Random(5)
    pairs = [(a, b) for pair in twins for a, b in (pair, pair[::-1]) if a in places]
    for width in (170, 230, 300, 400, 500):
        crops = np.stack([camera_crop(cards[a], places[a], rng, (width, width + 1), 0.02)[0] for a, _ in pairs])
        with torch.no_grad():
            odds = torch.cat([model(torch.tensor(part)[:, None]) for part in np.array_split(crops, 4)]).numpy()
        fit = lambda row, card_id: odds[row, range(PLACES), digits_of(card_id)].sum()  # noqa: E731
        leads = np.array([fit(row, a) - fit(row, b) for row, (a, b) in enumerate(pairs)])
        print(
            f"card {width} px wide: right {np.mean(leads > 0):.1%},"
            f" sure {np.mean(np.abs(leads) > 5):.0%}, sure but wrong {np.mean(leads < -5):.1%}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache/index")
    parser.add_argument("--steps", type=int, default=2000)
    options = parser.parse_args()
    manifest = json.loads(INDEX.read_text())
    card_ids = [card_id for card_id in manifest["cardIds"] if SETS.match(card_id)]
    folder = options.cache / "pictures/en-large"
    asyncio.run(download(folder, card_ids))
    cards = load(folder, card_ids)
    places = find_slashes(cards)
    held_out = {card_id for pair in manifest["twins"] for card_id in pair}
    known = {card_id: place for card_id, place in places.items() if card_id not in held_out}
    print(f"{len(known)} cards to learn from, {len(held_out)} to test on", flush=True)
    model = train(folder, known, options.steps)
    test(model, cards, places, manifest["twins"])
    torch.onnx.export(
        model, (torch.zeros(1, 1, HEIGHT, WIDTH),), str(OUTPUT), input_names=["crops"], output_names=["odds"],
        dynamic_axes={"crops": {0: "cards"}, "odds": {0: "cards"}}, opset_version=17, dynamo=False,
    )  # fmt: skip
    print(OUTPUT, f"{OUTPUT.stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
