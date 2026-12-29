import tempfile
import unittest
from pathlib import Path

from scripts import evaluate


class EvaluateTests(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.folder = Path(directory.name)

    def _file(self, name: str, text: str, encoding: str = "utf-8-sig") -> Path:
        path = self.folder / name
        path.write_text(text, encoding=encoding)
        return path

    def test_sheet_hides_predictions_and_drops_duplicates(self) -> None:
        export = self._file(
            "export.csv",
            'Review ID,Rating,Sentiment,Original Text\r\n'
            'a,5,Positive,"Enak, murah"\r\nb,1,Negative,"\'=1+1"\r\nc,5,Positive,enak,\r\n'
            'd,5,Positive,"enak,  MURAH"\r\n',
        )
        sheet = self.folder / "sheet.csv"
        self.assertEqual(evaluate.prepare([export], sheet, limit=200), 3)

        content = sheet.read_text(encoding="utf-8-sig")
        self.assertEqual(content.splitlines()[0], "label;text")
        self.assertNotIn("Positive", content)
        self.assertIn("'=1+1", content)

    def test_existing_labels_are_never_overwritten(self) -> None:
        export = self._file("export.csv", "Original Text\nEnak\n")
        sheet = self._file("sheet.csv", "label;text\npositif;Enak\n")
        with self.assertRaises(FileExistsError):
            evaluate.prepare([export], sheet, limit=200)
        self.assertIn("positif", sheet.read_text(encoding="utf-8-sig"))

    def test_reads_labels_saved_by_excel(self) -> None:
        for delimiter, encoding in ((";", "cp1252"), (",", "utf-8-sig"), ("\t", "utf-8")):
            with self.subTest(delimiter=delimiter):
                rows = ["label|text", "Positif|Café enak", "neg|Kotor", "|Belum dilabeli"]
                path = self._file(
                    "sheet.csv", "\n".join(rows).replace("|", delimiter), encoding
                )
                labelled, unlabelled = evaluate.read_labels(path)
                self.assertEqual(labelled, [("Positive", "Café enak"), ("Negative", "Kotor")])
                self.assertEqual(unlabelled, 1)

    def test_unknown_label_names_its_row(self) -> None:
        path = self._file("sheet.csv", "label;text\npositif;Enak\npositf;Bagus\n")
        with self.assertRaisesRegex(ValueError, "baris 3.*positf"):
            evaluate.read_labels(path)

    def test_metrics(self) -> None:
        # Actual: 3 positive, 1 negative. One positive is predicted as negative.
        result = evaluate.compute_metrics(
            ["Positive", "Positive", "Positive", "Negative"],
            ["Positive", "Positive", "Negative", "Negative"],
        )
        self.assertEqual(result["accuracy"], 0.75)
        self.assertEqual(result["baseline"], 0.75)
        self.assertEqual(result["matrix"]["Positive"]["Negative"], 1)
        self.assertEqual(result["classes"]["Negative"]["precision"], 0.5)
        self.assertEqual(result["classes"]["Negative"]["recall"], 1.0)
        self.assertAlmostEqual(result["classes"]["Positive"]["f1"], 0.8)
        # Neutral never occurs, so it must not pull the average down.
        self.assertAlmostEqual(result["macro_f1"], (0.8 + 2 / 3) / 2)

    def test_confidence_interval(self) -> None:
        low, high = evaluate.wilson_interval(85, 100)
        self.assertAlmostEqual(low, 0.767, places=3)
        self.assertAlmostEqual(high, 0.907, places=3)


if __name__ == "__main__":
    unittest.main()
