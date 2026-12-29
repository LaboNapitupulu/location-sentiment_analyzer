import os
import unittest
from unittest.mock import patch

from config import _model_revision


class ModelRevisionTests(unittest.TestCase):
    def test_default_model_is_pinned(self) -> None:
        with patch.dict(os.environ, {"X_REVISION": ""}):
            self.assertEqual(_model_revision("X_REVISION", "org/a", "org/a", "abc"), "abc")

    def test_other_model_does_not_inherit_the_pinned_revision(self) -> None:
        with patch.dict(os.environ, {"X_REVISION": ""}):
            self.assertIsNone(_model_revision("X_REVISION", "org/b", "org/a", "abc"))

    def test_explicit_revision_wins(self) -> None:
        with patch.dict(os.environ, {"X_REVISION": "def"}):
            self.assertEqual(_model_revision("X_REVISION", "org/a", "org/a", "abc"), "def")


if __name__ == "__main__":
    unittest.main()
