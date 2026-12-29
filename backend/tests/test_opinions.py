import unittest

from services.opinions import find_opinions, highlight_opinions, summarize_opinions


class OpinionTests(unittest.TestCase):
    def assert_opinions(self, text: str, expected: dict[str, str]) -> None:
        with self.subTest(text=text):
            self.assertEqual(find_opinions(text), expected)

    def test_the_opinion_decides_between_praise_and_complaint(self) -> None:
        self.assert_opinions("Pelayanannya ramah", {"pelayanan ramah": "positive"})
        self.assert_opinions("Pelayan juga lambat menanggapi", {"pelayanan lambat": "negative"})
        self.assert_opinions(
            "Kopi enak tapi mahal", {"kopi enak": "positive", "kopi mahal": "negative"}
        )

    def test_negation_turns_an_opinion_around(self) -> None:
        self.assert_opinions("Kasirnya juga gak ramah", {"pelayanan tidak ramah": "negative"})
        self.assert_opinions("Musiknya tidak terlalu keras", {"musik tidak keras": "positive"})
        self.assert_opinions("Tidak ada parkir", {"tidak ada parkir": "negative"})

    def test_punctuation_separates_statements(self) -> None:
        self.assert_opinions(
            "Meja lengket, kecewa", {"meja lengket": "negative", "kecewa": "negative"}
        )
        self.assert_opinions("Mahal? Tidak. Ramah", {"mahal": "negative", "ramah": "positive"})

    def test_some_opinions_depend_on_the_aspect(self) -> None:
        self.assert_opinions("Makanan datang sudah dingin", {"makanan dingin": "negative"})
        self.assert_opinions("AC dingin", {})
        self.assert_opinions("Kopi panas", {})
        self.assert_opinions("Salah satu tempat terbaik", {"tempat terbaik": "positive"})
        self.assert_opinions("Sudah lama tidak ke sini", {})
        self.assert_opinions("Nunggu lama, pesanan salah", {
            "menunggu lama": "negative", "pesanan salah": "negative",
        })

    def test_english_word_order(self) -> None:
        self.assert_opinions(
            "Great coffee and friendly staff",
            {"great coffee": "positive", "friendly staff": "positive"},
        )
        self.assert_opinions("The coffee was cold", {"coffee cold": "negative"})
        self.assert_opinions("The waiter was rude", {"waiter rude": "negative"})

    def test_a_neutral_review_has_no_opinions(self) -> None:
        self.assert_opinions("Saya datang hari Minggu, pesan dua kopi", {})

    def test_highlights_cover_the_words_of_the_reviewer(self) -> None:
        cases = {
            "Pelayanannya ramah, kopinya enak.": ["Pelayanannya ramah", "kopinya enak"],
            "Kasirnya juga gak ramah": ["Kasirnya juga gak ramah"],
            "Tempatnya bersih dan nyaman": ["Tempatnya bersih", "nyaman"],
            "The staff isn't friendly, friendly waiter": ["staff isn't friendly", "friendly waiter"],
            "Tidak ada parkir": ["Tidak ada parkir"],
            "Pesan dua kopi": [],
        }
        for text, expected in cases.items():
            with self.subTest(text=text):
                found = [text[item["start"]:item["end"]] for item in highlight_opinions(text)]
                self.assertEqual(found, expected)

    def test_highlight_positions_match_javascript_strings(self) -> None:
        text = "\U0001f60d\U0001f60d Kopi enak"
        (item,) = highlight_opinions(text)
        self.assertEqual(item, {"start": 5, "end": 14, "sentiment": "positive"})

    def test_a_phrase_is_counted_once_per_review(self) -> None:
        summary = summarize_opinions(
            ["Kopi enak, kopinya enak", "Kopinya enak", "Kopi pesanan lama"],
            ["Positive", "Positive", "Negative"],
        )
        self.assertEqual(
            summary["positive"], [{"text": "kopi enak", "value": 2, "review_indexes": [0, 1]}]
        )

    def test_unknown_words_are_used_only_when_they_lean_to_one_side(self) -> None:
        summary = summarize_opinions(
            ["Nunggu refund", "Refund ditolak", "Kasir bilang promo", "Promo oke", "Promo habis"],
            ["Negative", "Negative", "Negative", "Positive", "Positive"],
        )
        self.assertEqual([item["text"] for item in summary["negative"]], ["refund"])
        self.assertEqual(summary["positive"], [])


if __name__ == "__main__":
    unittest.main()
