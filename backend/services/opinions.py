"""Find what reviews praise and complain about, as phrases such as "pelayanan lambat".

Single words are ambiguous: "kopi" and "pelayanan" turn up in good and bad
reviews alike. Joining an aspect with the opinion about it says what the
reviewer meant, and the opinion word decides whether it is praise.
"""

import re
from collections.abc import Sequence
from typing import Any

from services.nlp import _NEGATIONS, NLPAnalyzer


def _words(text: str) -> list[str]:
    return text.split()


def _aspects(**groups: str) -> dict[str, str]:
    return {word: aspect for aspect, words in groups.items() for word in [aspect, *_words(words)]}


# Word in the review -> aspect shown to the reader.
_ASPECTS = _aspects(
    pelayanan="layanan pelayan pelayannya karyawan pegawai petugas staf staff kasir barista waiter waitress servis",
    makanan="makan menu masakan hidangan",
    minuman="",
    kopi="",
    kue="",
    rasa="",
    porsi="",
    harga="",
    tempat="tempatnya lokasi",
    suasana="",
    pemandangan="view viewnya",
    parkir="parkiran",
    toilet="wc",
    wifi="",
    ac="",
    musik="",
    meja="",
    kursi="",
    kamar="",
    kolam="",
    taman="",
    fasilitas="",
    pesanan="orderan",
    antrean="antrian antri antre",
    tiket="",
    akses="",
    menunggu="nunggu tunggu",
    ruangan="",
) | {word: word for word in _words("food coffee service price prices room view parking atmosphere")}
_FOOD = {"makanan", "minuman", "kopi", "kue", "rasa", "porsi", "food", "coffee"}

_POSITIVE_ID = set(_words(
    "enak lezat nikmat mantap mantul sedap segar lembut ramah sopan sabar cepat sigap bagus baik "
    "keren indah cantik bersih rapi nyaman tenang sejuk adem luas strategis murah terjangkau "
    "kencang lengkap puas memuaskan terbaik senang rekomendasi recommended asri aman"
))
_NEGATIVE_ID = set(_words(
    "lambat lelet jutek judes kasar cuek kotor jorok bau lengket jelek buruk parah mahal "
    "sempit susah sulit macet penuh panas pengap berisik bising rusak putus basi hambar "
    "pahit asin amis kecewa mengecewakan zonk kapok bohong"
))
_POSITIVE_EN = set(_words(
    "good great excellent amazing delicious tasty friendly fast clean beautiful lovely nice cozy "
    "comfortable cheap affordable"
))
_NEGATIVE_EN = set(_words(
    "bad awful terrible worst slow rude dirty expensive overpriced cold noisy crowded difficult "
    "disappointing bland"
))
_ENGLISH = _POSITIVE_EN | _NEGATIVE_EN
# These only count for some aspects: cold air is pleasant, cold food is not, and
# "salah" or "lama" alone usually come from "salah satu" and "sudah lama".
_ASPECT_OPINIONS = {
    "dingin": (_FOOD, "negative"),
    "kecil": ({"porsi", "tempat", "parkir", "kamar", "ruangan"}, "negative"),
    "keras": ({"musik"}, "negative"),
    "panjang": ({"antrean"}, "negative"),
    "salah": ({"pesanan"}, "negative"),
    "mati": ({"ac", "wifi"}, "negative"),
    "lama": (
        {"pelayanan", "pesanan", "antrean", "menunggu", "makanan", "minuman"}, "negative"
    ),
    "besar": ({"porsi", "kamar"}, "positive"),
    "banyak": ({"porsi"}, "positive"),
}
# Neither good nor bad for these aspects.
_IGNORED_PAIRS = {
    *((food, "panas") for food in _FOOD),
}
_CLAUSE_END = re.compile(r"[.,;:!?\n()]+")
_NEGATION_REACH = 2
_ASPECT_REACH = 5
# Below this many phrases, single words fill the list.
_ENOUGH_PHRASES = 3


def _normalize(word: str) -> str:
    stem = word.removesuffix("nya")
    known = stem in _ASPECTS or _polarity(stem, None) or stem in _ASPECT_OPINIONS
    return stem if known else word


def _polarity(word: str, aspect: str | None) -> str | None:
    if word in _POSITIVE_ID or word in _POSITIVE_EN:
        return "positive"
    if word in _NEGATIVE_ID or word in _NEGATIVE_EN:
        return "negative"
    aspects, polarity = _ASPECT_OPINIONS.get(word, ((), None))
    return polarity if aspect in aspects else None


def find_opinions(text: str) -> dict[str, str]:
    """Return the phrases in one review, each marked "positive" or "negative"."""
    found: dict[str, str] = {}
    normalized = re.sub(r"n['\u2019]t\b", " not", text.lower())
    for clause in _CLAUSE_END.split(normalized):
        words = [_normalize(word) for word in re.findall(r"[^\W\d_]+", clause)]
        aspect: str | None = None
        aspect_at = 0
        for position, word in enumerate(words):
            before = words[max(0, position - _NEGATION_REACH) : position]
            if word in _ASPECTS:
                aspect, aspect_at = _ASPECTS[word], position
                if len(before) == 2 and before[0] in _NEGATIONS and before[1] == "ada":
                    found[f"tidak ada {aspect}"] = "negative"
                continue

            # English puts the opinion first: "friendly staff".
            following = words[position + 1] if position + 1 < len(words) else ""
            opinion_first = word in _ENGLISH and following in _ASPECTS
            if opinion_first:
                subject = _ASPECTS[following]
            else:
                subject = aspect if position - aspect_at <= _ASPECT_REACH else None

            polarity = _polarity(word, subject)
            if polarity is None or (subject, word) in _IGNORED_PAIRS:
                continue
            opinion = word
            negation = next((_NEGATIONS[item] for item in reversed(before) if item in _NEGATIONS), None)
            if negation:
                opinion = f"{negation} {word}"
                polarity = "negative" if polarity == "positive" else "positive"
            if subject is None:
                phrase = opinion
            elif opinion_first:
                # Keep the reviewer's own noun, so English phrases stay English.
                phrase = f"{opinion} {following}"
            else:
                noun = words[aspect_at] if word in _ENGLISH else subject
                phrase = f"{noun} {opinion}"
            found.setdefault(phrase, polarity)
    return found


def summarize_opinions(
    texts: Sequence[str],
    sentiments: Sequence[str],
    top_n: int = 8,
) -> dict[str, list[dict[str, Any]]]:
    """Return the most common praise and complaints and the reviews they come from.

    When few phrases are recognized, the list is filled with single words that
    occur clearly more often in one sentiment than in the other.
    """
    reviews_of: dict[str, dict[str, list[int]]] = {"positive": {}, "negative": {}}
    for index, text in enumerate(texts):
        for phrase, polarity in find_opinions(str(text)).items():
            reviews_of[polarity].setdefault(phrase, []).append(index)

    terms = NLPAnalyzer().extract_keywords([str(text) for text in texts], top_n=len(texts) * 20)
    summary: dict[str, list[dict[str, Any]]] = {}
    for polarity, phrases in reviews_of.items():
        ranked = sorted(phrases.items(), key=lambda item: len(item[1]), reverse=True)[:top_n]
        used = {word for groups in reviews_of.values() for phrase in groups for word in phrase.split()}
        for term in terms:
            if len(ranked) >= min(top_n, _ENOUGH_PHRASES):
                break
            indexes = [
                index for index in term["review_indexes"]
                if sentiments[index].lower() == polarity
            ]
            words = set(term["text"].split())
            if len(indexes) < 2 or len(indexes) < 0.75 * term["value"] or words & used:
                continue
            if words & _ASPECTS.keys():
                continue
            ranked.append((term["text"], indexes))
        summary[polarity] = [
            {"text": phrase, "value": len(indexes), "review_indexes": indexes}
            for phrase, indexes in ranked
        ]
    return summary
