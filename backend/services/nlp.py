import gc
import re
import threading
from functools import lru_cache
from typing import Any

from config import settings


class ModelUnavailableError(RuntimeError):
    pass


_INDONESIAN_MARKERS = {
    "ada", "adalah", "aku", "anda", "bagus", "banget", "bersih", "bisa",
    "buruk", "dan", "dari", "dengan", "di", "enak", "ini", "itu", "juga",
    "karena", "ke", "kami", "kurang", "mantap", "makanan", "murah", "nyaman",
    "pelayanan", "ramah", "sangat", "saya", "sekali", "tempat", "tidak",
    "untuk", "yang", "abis", "aja", "antre", "ga", "gak", "indah", "jelek",
    "jorok", "keren", "kotor", "lama", "lumayan", "mahal", "mantul", "nggak",
    "panas", "puas", "suka", "susah",
}
_ENGLISH_MARKERS = {
    "and", "awful", "bad", "beautiful", "clean", "excellent", "food", "good",
    "great", "is", "location", "nice", "not", "place", "service", "staff",
    "the", "this", "very", "was", "with", "worst",
}
_DETECTABLE_LANGUAGES = [
    "id", "ms", "en", "es", "fr", "de", "it", "nl", "ja", "zh", "ko", "ru", "ar",
]


@lru_cache(maxsize=1)
def _language_identifier() -> Any:
    import py3langid

    py3langid.set_languages(_DETECTABLE_LANGUAGES)
    return py3langid


def detect_review_language(text: str) -> str:
    """Return "id" for Indonesian text and "multilingual" for everything else.

    Marker words decide first because they handle slang and mixed sentences.
    The statistical identifier covers short reviews without any marker.
    """
    words = re.findall(r"[a-z]+", str(text).casefold())
    indonesian_score = sum(word in _INDONESIAN_MARKERS for word in words)
    english_score = sum(word in _ENGLISH_MARKERS for word in words)
    # "-nya" is a very common Indonesian suffix and does not occur in English.
    indonesian_score += sum(
        word.endswith("nya") and word not in _INDONESIAN_MARKERS and len(word) > 5
        for word in words
    )
    if indonesian_score > 0 and indonesian_score >= english_score:
        return "id"
    if english_score > 0:
        return "multilingual"
    language, _ = _language_identifier().classify(str(text))
    # Malay is close enough that short Indonesian reviews are often labelled "ms".
    return "id" if language in {"id", "ms"} else "multilingual"


_KEYWORD_STOPWORDS = {
    "dan", "di", "ke", "dari", "untuk", "pada", "dengan", "oleh", "atau",
    "yang", "ini", "itu", "juga", "sudah", "belum", "hanya", "harus",
    "saya", "aku", "kami", "kita", "kamu", "anda", "dia", "mereka", "nya",
    "ada", "bisa", "dapat", "mau", "akan", "punya", "perlu", "buat",
    "adalah", "merupakan", "menjadi", "sangat", "banget", "sekali", "lebih",
    "paling", "cukup", "agak", "lumayan", "sedikit", "banyak", "semua",
    "setiap", "beberapa", "ya", "yg", "yah", "nih", "deh", "sih", "loh",
    "kok", "pun", "saja", "aja", "lagi", "masih", "tetap", "saat", "ketika",
    "jadi", "karena", "kalau", "jika", "tapi", "tetapi", "namun", "walaupun",
    "meski", "hingga", "sampai", "tempat", "lokasi", "sini", "sana", "dalam",
    "luar", "hari", "kali", "waktu", "jam", "menit", "google", "maps",
    "terlalu", "begitu",
    "the", "and", "for", "are", "was", "were", "has", "have", "had", "been",
    "this", "that", "these", "those", "there", "here", "they", "them", "their",
    "you", "your", "our", "its", "with", "from", "but", "very", "really",
    "too", "just", "also", "all", "can", "could", "would", "will", "did",
    "does", "than", "then", "when", "what", "which", "who", "how", "some",
    "any", "more", "most", "much", "many", "about", "into", "out", "place",
}
_NEGATIONS = {
    **dict.fromkeys(("tidak", "tak", "gak", "ga", "gk", "nggak", "ngga", "enggak"), "tidak"),
    "bukan": "bukan",
    "kurang": "kurang",
    **dict.fromkeys(("not", "never"), "not"),
}
_SHORT_KEYWORDS = {"ac", "wc"}
_WORDS_ENDING_IN_NYA = {"bertanya", "tanya", "ternyata"}


def _keyword_terms(text: str) -> list[str]:
    """Split a review into keywords, joining a negation with the word it negates."""
    terms: list[str] = []
    normalized = re.sub(r"n['\u2019]t\b", " not", text.lower())
    for clause in re.split(r"[.,;:!?\n]+", normalized):
        words = [
            word.removesuffix("nya")
            if len(word) > 6 and word not in _WORDS_ENDING_IN_NYA
            else word
            for word in re.findall(r"[^\W\d_]{2,}", clause)
        ]
        position = 0
        while position < len(words):
            word = words[position]
            position += 1
            if word in _NEGATIONS:
                prefix = _NEGATIONS[word]
                if words[position : position + 1] == ["ada"]:
                    prefix += " ada"
                    position += 1
                for offset, candidate in enumerate(words[position : position + 3]):
                    if candidate in _NEGATIONS:
                        break
                    if _is_keyword(candidate):
                        terms.append(f"{prefix} {candidate}")
                        position += offset + 1
                        break
            elif _is_keyword(word):
                terms.append(word)
    return terms


def _is_keyword(word: str) -> bool:
    return word in _SHORT_KEYWORDS or (len(word) >= 3 and word not in _KEYWORD_STOPWORDS)


class NLPAnalyzer:
    def __init__(self) -> None:
        self._pipeline: Any = None
        self._multilingual_pipeline: Any = None
        self._initialization_lock = threading.Lock()
        self._inference_lock = threading.Lock()
        self.is_ready = False
        self.is_multilingual_ready = False
        self.last_error: str | None = None
        self.multilingual_last_error: str | None = None
        self.last_language_counts = {"id": 0, "multilingual": 0}
        self.last_multilingual_fallback_count = 0

    def initialize_model(self) -> bool:
        if self.is_ready:
            return True

        with self._initialization_lock:
            if self.is_ready:
                return True
            print(f"Memuat model sentimen: {settings.model_id}")
            try:
                self._pipeline = self._load_pipeline(
                    settings.model_id,
                    settings.model_revision,
                )
                self.is_ready = True
                self.last_error = None
                print("Model sentimen siap.")
                return True
            except Exception as exc:
                self._pipeline = None
                self.is_ready = False
                self.last_error = f"{type(exc).__name__}: {exc}"
                print(f"Model sentimen gagal dimuat: {self.last_error}")
                return False

    @staticmethod
    def _load_pipeline(model_id: str, revision: str | None) -> Any:
        from transformers import pipeline

        kwargs: dict[str, Any] = {
            "task": "sentiment-analysis",
            "model": model_id,
        }
        if revision:
            kwargs["revision"] = revision
        return pipeline(**kwargs)

    def initialize_multilingual_model(self) -> bool:
        if self.is_multilingual_ready:
            return True
        with self._initialization_lock:
            if self.is_multilingual_ready:
                return True
            print(f"Memuat model sentimen multilingual: {settings.multilingual_model_id}")
            try:
                self._multilingual_pipeline = self._load_pipeline(
                    settings.multilingual_model_id,
                    settings.multilingual_model_revision,
                )
                self.is_multilingual_ready = True
                self.multilingual_last_error = None
                print("Model sentimen multilingual siap.")
                return True
            except Exception as exc:
                self._multilingual_pipeline = None
                self.is_multilingual_ready = False
                self.multilingual_last_error = f"{type(exc).__name__}: {exc}"
                print(
                    "Model sentimen multilingual gagal dimuat: "
                    f"{self.multilingual_last_error}"
                )
                return False

    def _run_pipeline(self, pipeline_instance: Any, texts: list[str]) -> list[dict[str, Any]]:
        with self._inference_lock:
            results = pipeline_instance(
                texts,
                truncation=True,
                max_length=512,
                batch_size=settings.model_batch_size,
            )
        if len(results) != len(texts):
            raise RuntimeError("Model mengembalikan jumlah hasil yang tidak sesuai.")
        return results

    def analyze_batch(self, reviews: list[str]) -> list[dict[str, Any]]:
        if not reviews:
            return []
        if not self.is_ready or self._pipeline is None:
            raise ModelUnavailableError(
                "The sentiment model is not ready. Check the connection while the model "
                "is downloaded, or the SENTIMENT_MODEL_ID setting."
            )

        normalized = [str(review).strip() for review in reviews]
        groups = {"id": [], "multilingual": []}
        for index, text in enumerate(normalized):
            groups[detect_review_language(text)].append((index, text))

        self.last_language_counts = {
            language: len(items) for language, items in groups.items()
        }
        self.last_multilingual_fallback_count = 0
        ordered_results: list[dict[str, Any] | None] = [None] * len(normalized)
        try:
            if groups["id"]:
                id_results = self._run_pipeline(
                    self._pipeline,
                    [text for _, text in groups["id"]],
                )
                for (index, _), result in zip(groups["id"], id_results, strict=True):
                    ordered_results[index] = result

            if groups["multilingual"]:
                if self.initialize_multilingual_model():
                    multilingual_pipeline = self._multilingual_pipeline
                else:
                    multilingual_pipeline = self._pipeline
                    self.last_multilingual_fallback_count = len(groups["multilingual"])
                multilingual_results = self._run_pipeline(
                    multilingual_pipeline,
                    [text for _, text in groups["multilingual"]],
                )
                for (index, _), result in zip(
                    groups["multilingual"],
                    multilingual_results,
                    strict=True,
                ):
                    ordered_results[index] = result
        except Exception as exc:
            raise RuntimeError(f"Inferensi model gagal: {exc}") from exc

        if any(result is None for result in ordered_results):
            raise RuntimeError("Model tidak mengembalikan hasil untuk seluruh ulasan.")
        return [result for result in ordered_results if result is not None]

    def extract_keywords(
        self,
        reviews: list[str],
        top_n: int = 10,
    ) -> list[dict[str, Any]]:
        """Return the terms found in most reviews and the indexes of those reviews."""
        found_in: dict[str, list[int]] = {}
        for index, text in enumerate(reviews):
            for term in dict.fromkeys(_keyword_terms(str(text))):
                found_in.setdefault(term, []).append(index)
        ranked = sorted(found_in.items(), key=lambda item: len(item[1]), reverse=True)
        return [
            {"text": term, "value": len(indexes), "review_indexes": indexes}
            for term, indexes in ranked[:top_n]
        ]

    def cleanup(self) -> None:
        self._pipeline = None
        self._multilingual_pipeline = None
        self.is_ready = False
        self.is_multilingual_ready = False
        gc.collect()


nlp_analyzer = NLPAnalyzer()
