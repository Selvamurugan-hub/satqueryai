import re
from pathlib import Path


def test_i18n_en_hi_te_keys_complete():
    i18n_path = Path(__file__).resolve().parents[2] / "frontend" / "lib" / "i18n.tsx"
    text = i18n_path.read_text(encoding="utf-8")

    langs = {}
    for lang in ("en", "hi", "te"):
        m = re.search(rf"\b{lang}:\s*\{{(.*?)\n  \}},", text, re.S)
        assert m, f"Missing language block {lang} in i18n.tsx"
        pairs = re.findall(r'"([^"]+)":\s*"([^"]*)"', m.group(1))
        assert len(pairs) > 20, f"Too few keys for {lang}"
        langs[lang] = dict(pairs)

    en_keys = set(langs["en"].keys())
    for lang in ("hi", "te"):
        lang_keys = set(langs[lang].keys())
        missing = en_keys - lang_keys
        extra = lang_keys - en_keys
        assert not missing, f"{lang} missing keys: {sorted(missing)}"
        assert not extra, f"{lang} extra keys: {sorted(extra)}"
        empty = [k for k, v in langs[lang].items() if not v.strip()]
        assert not empty, f"{lang} has empty translations: {empty}"
