#!/usr/bin/env python3
"""Offline English -> <code> translation with Argos Translate, for scripts/translate.mjs.

Reads a JSON list of strings on stdin and prints a JSON list of translations in the same order.
Usage: argos_translate.py <language code>
Exit codes: 0 done, 2 bad usage, 3 Argos has no English -> <code> model.

Models are downloaded once into Argos' own data folder (CI caches it). Nothing is sent anywhere except that download.
"""
import fcntl
import json
import os
import re
import sys
import tempfile
from contextlib import contextmanager

import argostranslate.package as package
import argostranslate.translate as translate

SENTENCE_END = re.compile(r"(?<=[.!?\u3002\uff01\uff1f])\s+")


class RegexSentencizer:
    """Splits text at sentence ends. Argos' own sentence models do not load on current PyTorch, and our strings are short UI
    messages, so a plain split is enough."""

    def __init__(self, pkg=None):
        self.pkg = pkg

    def split_sentences(self, text):
        parts = [part for part in SENTENCE_END.split(text) if part]
        return parts or [text]


# Must happen before any model is loaded: PackageTranslation picks its sentencizer class from these names.
translate.StanzaSentencizer = RegexSentencizer
translate.MiniSBDSentencizer = RegexSentencizer


@contextmanager
def model_folder_lock():
    """Parallel runs share Argos' package folder, and reading it while another run installs a model fails. Install and load
    one at a time; the translation itself still runs in parallel."""
    with open(os.path.join(tempfile.gettempdir(), "tube-argos.lock"), "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def ensure_model(target):
    if find_translation(target):
        return True
    package.update_package_index()
    wanted = next((p for p in package.get_available_packages() if p.from_code == "en" and p.to_code == target), None)
    if not wanted:
        return False
    package.install_from_path(wanted.download())
    return bool(find_translation(target))


def find_translation(target):
    languages = translate.get_installed_languages()
    source = next((l for l in languages if l.code == "en"), None)
    destination = next((l for l in languages if l.code == target), None)
    return source.get_translation(destination) if source and destination else None


def main():
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    code = sys.argv[1]  # Argos uses the same codes as languages.js (pb, zt and nb included)
    texts = json.load(sys.stdin)
    with model_folder_lock():
        if not ensure_model(code):
            print("no Argos model for en -> " + code, file=sys.stderr)
            return 3
        translation = find_translation(code)
    print(json.dumps([translation.translate(text) for text in texts], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
