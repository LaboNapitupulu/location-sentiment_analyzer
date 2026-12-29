"""Measure how often the sentiment models agree with human labels.

Run from the backend folder:

    python -m scripts.evaluate prepare export1.csv export2.csv
    python -m scripts.evaluate score

"prepare" turns CSV files exported by the app into a sheet with an empty label
column. The model's own answers are left out so they cannot influence the
person labelling. "score" runs the labelled reviews through the live pipeline.
"""

import argparse
import csv
import glob
import io
import random
from collections import Counter
from pathlib import Path
from typing import Any, Sequence

CLASSES = ("Positive", "Neutral", "Negative")
LABELS = {
    **dict.fromkeys(("positif", "positive", "pos"), "Positive"),
    **dict.fromkeys(("netral", "neutral", "net"), "Neutral"),
    **dict.fromkeys(("negatif", "negative", "neg"), "Negative"),
}
FOLDER = Path(__file__).resolve().parents[1] / "evaluation"
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")
RECOMMENDED_REVIEWS = 100
RECOMMENDED_PER_CLASS = 20


def _read_rows(path: Path) -> list[dict[str, str]]:
    raw = path.read_bytes()
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel's plain "CSV" format uses the Windows code page.
        content = raw.decode("cp1252")
    header = content.partition("\n")[0]
    # Excel separates columns with semicolons when the decimal sign is a comma.
    delimiter = max(",;\t", key=header.count)
    reader = csv.DictReader(io.StringIO(content, newline=""), delimiter=delimiter)
    return [
        {str(key).strip().lower(): value for key, value in row.items() if isinstance(value, str)}
        for row in reader
    ]


def _unguard(text: str) -> str:
    """Remove the apostrophe that keeps spreadsheets from running a formula."""
    text = text.strip()
    return text[1:] if text[:1] == "'" and text[1:].startswith(FORMULA_STARTS) else text


def prepare(exports: Sequence[Path], sheet: Path, limit: int) -> int:
    unique: dict[str, str] = {}
    for path in exports:
        rows = _read_rows(path)
        if not rows or "original text" not in rows[0]:
            raise ValueError(f"{path} bukan CSV hasil ekspor aplikasi.")
        for row in rows:
            text = _unguard(row.get("original text", ""))
            if text:
                unique.setdefault(" ".join(text.casefold().split()), text)
    if not unique:
        raise ValueError("Tidak ada ulasan di berkas ekspor.")

    texts = list(unique.values())
    random.Random(0).shuffle(texts)
    texts = texts[:limit]
    sheet.parent.mkdir(parents=True, exist_ok=True)
    # Mode "x" refuses to replace a sheet that may already hold labels.
    with sheet.open("x", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, delimiter=";")
        writer.writerow(["label", "text"])
        for text in texts:
            writer.writerow(["", f"'{text}" if text.startswith(FORMULA_STARTS) else text])
    return len(texts)


def read_labels(path: Path) -> tuple[list[tuple[str, str]], int]:
    rows = _read_rows(path)
    if not rows or not {"label", "text"} <= rows[0].keys():
        raise ValueError(f"{path} harus punya kolom label dan text.")
    labelled: list[tuple[str, str]] = []
    unlabelled = 0
    problems: list[str] = []
    for number, row in enumerate(rows, start=2):
        text = _unguard(row.get("text", ""))
        label = row.get("label", "").strip().lower()
        if not text:
            continue
        if not label:
            unlabelled += 1
        elif label in LABELS:
            labelled.append((LABELS[label], text))
        else:
            problems.append(f"baris {number}: '{label}'")
    if problems:
        raise ValueError(
            "Label harus positif, netral, atau negatif. Perbaiki " + ", ".join(problems[:10])
        )
    return labelled, unlabelled


def wilson_interval(correct: int, total: int) -> tuple[float, float]:
    """95% confidence interval that stays valid for small samples."""
    z = 1.96
    share = correct / total
    center = share + z * z / (2 * total)
    margin = z * ((share * (1 - share) + z * z / (4 * total)) / total) ** 0.5
    scale = 1 + z * z / total
    return (center - margin) / scale, (center + margin) / scale


def compute_metrics(actual: Sequence[str], predicted: Sequence[str]) -> dict[str, Any]:
    pairs = Counter(zip(actual, predicted, strict=True))
    totals = Counter(actual)
    guesses = Counter(predicted)
    classes = {}
    for name in CLASSES:
        hits = pairs[name, name]
        found = totals[name] + guesses[name]
        classes[name] = {
            "precision": hits / guesses[name] if guesses[name] else 0.0,
            "recall": hits / totals[name] if totals[name] else 0.0,
            "f1": 2 * hits / found if found else 0.0,
            "count": totals[name],
        }
    present = [name for name in CLASSES if totals[name]]
    correct = sum(pairs[name, name] for name in CLASSES)
    return {
        "total": len(actual),
        "accuracy": correct / len(actual),
        "interval": wilson_interval(correct, len(actual)),
        # Accuracy of always answering with the most common label.
        "baseline": max(totals.values()) / len(actual),
        "macro_f1": sum(classes[name]["f1"] for name in present) / len(present),
        "classes": classes,
        "matrix": {a: {p: pairs[a, p] for p in CLASSES} for a in CLASSES},
    }


def _report(labelled: list[tuple[str, str]], unlabelled: int, mistakes_path: Path) -> None:
    # Imported here so "prepare" does not have to load PyTorch.
    from services.analysis import normalize_sentiment_label
    from services.nlp import detect_review_language, nlp_analyzer

    if not nlp_analyzer.initialize_model():
        raise RuntimeError("Model sentimen tidak bisa dimuat.")
    actual = [label for label, _ in labelled]
    texts = [text for _, text in labelled]
    results = nlp_analyzer.analyze_batch(texts)
    if nlp_analyzer.last_multilingual_fallback_count:
        raise RuntimeError("Model multibahasa tidak bisa dimuat, jadi hasilnya tidak sah.")
    predicted = [normalize_sentiment_label(result["label"]) for result in results]

    metrics = compute_metrics(actual, predicted)
    low, high = metrics["interval"]
    print(f"\nUlasan berlabel : {metrics['total']} ({unlabelled} belum dilabeli, dilewati)")
    print(f"Akurasi         : {metrics['accuracy']:.1%} (rentang 95%: {low:.1%} - {high:.1%})")
    print(f"Macro F1        : {metrics['macro_f1']:.3f}")
    print(f"Tebakan terbanyak: {metrics['baseline']:.1%} (akurasi bila selalu menjawab label tersering)")

    print(f"\n{'Kelas':<10}{'Presisi':>9}{'Recall':>9}{'F1':>8}{'Jumlah':>8}")
    for name, values in metrics["classes"].items():
        print(
            f"{name:<10}{values['precision']:>9.1%}{values['recall']:>9.1%}"
            f"{values['f1']:>8.3f}{values['count']:>8}"
        )

    print("\nBaris = label Anda, kolom = jawaban model")
    print(f"{'':<10}" + "".join(f"{name:>10}" for name in CLASSES))
    for name, row in metrics["matrix"].items():
        print(f"{name:<10}" + "".join(f"{row[column]:>10}" for column in CLASSES))

    print("\nPer model")
    routes = [detect_review_language(text) for text in texts]
    for route, title in (("id", "IndoBERT"), ("multilingual", "XLM-R")):
        hits = [a == p for a, p, r in zip(actual, predicted, routes, strict=True) if r == route]
        if hits:
            print(f"{title:<10}{sum(hits) / len(hits):>9.1%}  dari {len(hits)} ulasan")

    if metrics["total"] < RECOMMENDED_REVIEWS:
        print(f"\nPERINGATAN: kurang dari {RECOMMENDED_REVIEWS} ulasan, angkanya belum layak dikutip.")
    rare = [n for n, v in metrics["classes"].items() if v["count"] < RECOMMENDED_PER_CLASS]
    if rare:
        print(
            f"PERINGATAN: kurang dari {RECOMMENDED_PER_CLASS} contoh untuk {', '.join(rare)}, "
            "jadi angka per kelasnya kasar."
        )

    with mistakes_path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, delimiter=";")
        writer.writerow(["label", "model", "confidence", "text"])
        for label, guess, result, text in zip(actual, predicted, results, texts, strict=True):
            if label != guess:
                safe = f"'{text}" if text.startswith(FORMULA_STARTS) else text
                writer.writerow([label, guess, f"{result['score']:.3f}", safe])
    print(f"\nUlasan yang meleset disimpan di {mistakes_path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Ukur akurasi model sentimen.")
    commands = parser.add_subparsers(dest="command", required=True)
    prepare_parser = commands.add_parser("prepare", help="buat lembar label dari CSV ekspor")
    prepare_parser.add_argument("exports", nargs="+")
    prepare_parser.add_argument("--limit", type=int, default=200)
    score_parser = commands.add_parser("score", help="hitung akurasi dari lembar label")
    for command in (prepare_parser, score_parser):
        command.add_argument("--sheet", type=Path, default=FOLDER / "labels.csv")
    arguments = parser.parse_args()

    try:
        if arguments.command == "prepare":
            # PowerShell passes wildcards through without expanding them.
            exports = [
                Path(match)
                for pattern in arguments.exports
                for match in sorted(glob.glob(pattern)) or [pattern]
            ]
            count = prepare(exports, arguments.sheet, arguments.limit)
            print(f"{count} ulasan ditulis ke {arguments.sheet}")
            print("Isi kolom label dengan positif, netral, atau negatif, lalu jalankan score.")
        else:
            labelled, unlabelled = read_labels(arguments.sheet)
            if not labelled:
                raise ValueError(f"Belum ada label di {arguments.sheet}.")
            _report(labelled, unlabelled, arguments.sheet.with_name("mistakes.csv"))
    except FileExistsError:
        print(f"{arguments.sheet} sudah ada dan tidak ditimpa. Pakai --sheet untuk nama lain.")
        return 1
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"Gagal: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
