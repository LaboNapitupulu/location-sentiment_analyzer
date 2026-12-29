"""Download every model before the first analysis so no visitor has to wait for it."""

from services.nlp import nlp_analyzer
from services.translation import english_translator


def main() -> int:
    results = {
        "Indonesian sentiment": nlp_analyzer.initialize_model(),
        "Multilingual sentiment": nlp_analyzer.initialize_multilingual_model(),
        "English translation": english_translator.initialize_model(),
    }
    for name, ready in results.items():
        print(f"{name}: {'ready' if ready else 'FAILED'}")
    return 0 if all(results.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
