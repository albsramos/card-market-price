"""Takes the 1st Edition stamp off card pictures.

The picture source only has 1st Edition scans of the oldest sets, while most people own Unlimited cards. At the size
the app shows, the stamp is the difference people notice. Only for display: matching uses the untouched scans.
"""

import re
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

STAMPED_SETS = re.compile(r"(base[1235]|gym[12]|neo[1234])-")
SIZE = (245, 337)
# The only scans in these sets without the stamp.
UNSTAMPED = {"gym2-107", "neo3-61"}
# Every stamp scores 0.78 or more. A Fighting energy symbol gets up to 0.74.
MIN_LIKENESS = 0.76


@dataclass(frozen=True)
class Place:
    """A spot where cards carry the stamp, on a picture of SIZE. Boxes are left, top, right, bottom."""

    search: tuple[int, int, int, int]
    stamp: tuple[int, int, int, int]
    examples: tuple[str, ...]


PLACES = [
    # Pokémon
    Place((4, 145, 40, 206), (9, 178, 29, 193), ("base2-15", "base2-27", "base2-19", "base2-29", "base3-2")),
    # Trainers
    Place((30, 290, 72, 326), (42, 300, 60, 315), ("base1-91", "base1-76", "neo2-74", "gym2-104", "base5-71")),
    # Energies
    Place((190, 8, 243, 46), (205, 21, 223, 35), ("base5-82", "gym1-132", "neo1-104", "base1-99")),
]


def is_stamped(card_id: str) -> bool:
    return bool(STAMPED_SETS.match(card_id)) and card_id not in UNSTAMPED


class StampRemover:
    def __init__(self, pictures: Path) -> None:
        self.templates = [
            template_of([cv2.imread(str(pictures / f"{card_id}.webp")) for card_id in place.examples], place)
            for place in PLACES
        ]

    def find(self, picture: np.ndarray) -> tuple[float, tuple[int, int, int, int]]:
        """How much the best spot looks like the stamp (1 is identical), and its box."""
        shades = grey(picture)
        found = []
        for place, template in zip(PLACES, self.templates):
            left, top, right, bottom = place.search
            scores = cv2.matchTemplate(shades[top:bottom, left:right], template, cv2.TM_CCOEFF_NORMED)
            _, likeness, _, spot = cv2.minMaxLoc(scores)
            height, width = template.shape
            x, y = left + spot[0], top + spot[1]
            found.append((likeness, (x, y, x + width, y + height)))
        return max(found)

    def remove(self, picture: np.ndarray) -> np.ndarray:
        likeness, (left, top, right, bottom) = self.find(picture)
        if likeness < MIN_LIKENESS:
            raise ValueError(f"No 1st Edition stamp found (best likeness {likeness:.2f})")
        clean = cv2.resize(picture, SIZE)
        mask = np.zeros(clean.shape[:2], np.uint8)
        middle = ((left + right) // 2, (top + bottom) // 2)
        reach = ((right - left) // 2 + 2, (bottom - top) // 2 + 2)
        cv2.ellipse(mask, middle, reach, 0, 0, 360, 255, -1)
        return cv2.inpaint(clean, mask, 4, cv2.INPAINT_TELEA)


def template_of(pictures: list[np.ndarray], place: Place) -> np.ndarray:
    """The average stamp of several cards, so their backgrounds cancel out."""
    left, top, right, bottom = place.stamp
    patches = [grey(picture)[top:bottom, left:right] for picture in pictures]
    return np.mean([(patch - patch.mean()) / patch.std() for patch in patches], axis=0).astype(np.float32)


def grey(picture: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(cv2.resize(picture, SIZE), cv2.COLOR_BGR2GRAY).astype(np.float32)
