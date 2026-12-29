import unittest
from unittest.mock import MagicMock, patch

from services import translation
from services.translation import (
    EnglishTranslator,
    is_probably_english,
    limit_chunks,
    split_for_translation,
)


def fake_translator() -> EnglishTranslator:
    """A translator whose model writes "EN" before each chunk."""
    translator = EnglishTranslator()
    translator.is_ready = True
    translator._model = MagicMock()
    translator._model.generate.side_effect = lambda **inputs: inputs["chunks"]
    translator._tokenizer = MagicMock(side_effect=lambda batch, **_: {"chunks": batch})
    translator._tokenizer.batch_decode.side_effect = lambda chunks, **_: [
        f"EN {chunk}" for chunk in chunks
    ]
    return translator


class TranslationTests(unittest.TestCase):
    def test_detects_clear_english_reviews(self) -> None:
        self.assertTrue(is_probably_english("The service was excellent."))
        self.assertTrue(is_probably_english("This is a very nice place."))

    def test_does_not_treat_indonesian_as_english(self) -> None:
        self.assertFalse(is_probably_english("Tempatnya sangat nyaman dan bersih."))
        self.assertFalse(is_probably_english("Pelayanan bagus dan makanannya enak."))
        self.assertFalse(
            is_probably_english("The mall bagus dan sangat nyaman untuk keluarga.")
        )

    def test_splits_long_reviews_without_losing_words(self) -> None:
        text = (
            "Kalimat pertama sangat bagus. "
            "Kalimat kedua menjelaskan pelayanan yang ramah dan cepat."
        )
        chunks = split_for_translation(text, max_characters=35)
        self.assertGreater(len(chunks), 1)
        self.assertEqual(" ".join(chunks), text)

    def test_long_review_is_cut_after_a_whole_chunk(self) -> None:
        self.assertEqual(limit_chunks(["satu dua", "tiga", "empat"], 14), (["satu dua", "tiga"], True))
        self.assertEqual(limit_chunks(["satu dua", "tiga"], 14), (["satu dua", "tiga"], False))
        self.assertEqual(limit_chunks(["kalimat panjang"], 3), (["kalimat panjang"], False))

    def test_only_a_cut_translation_ends_in_an_ellipsis(self) -> None:
        long_review = " ".join(["Tempatnya sangat nyaman dan bersih."] * 40)
        short, long = fake_translator().translate_batch(["Kopinya enak.", long_review])
        self.assertEqual(short, "EN Kopinya enak.")
        self.assertTrue(long.endswith("bersih. …"))
        self.assertLess(len(long), 800)

    def test_long_english_review_is_returned_whole(self) -> None:
        english = " ".join(["The service was excellent."] * 40)
        result = fake_translator().translate_batch([english, "Kopinya enak."])
        self.assertEqual(result, [english, "EN Kopinya enak."])

    def test_reviews_beyond_the_time_budget_are_left_untranslated(self) -> None:
        reviews = [f"Ulasan nomor {number} yang bagus." for number in range(20)]
        # Start, then a check before and after each batch: the second one is stopped.
        with patch.object(translation.time, "monotonic", side_effect=[0, 0, 10, 10, 999]):
            result = fake_translator().translate_batch(reviews)
        size = translation.settings.translation_batch_size
        self.assertTrue(all(text.startswith("EN ") for text in result[:size]))
        self.assertEqual(result[size:], [""] * (20 - size))


if __name__ == "__main__":
    unittest.main()
