"""Pure helpers that clean Open Food Facts values. No I/O, fully unit-tested."""

from __future__ import annotations

import re
import unicodedata

# Canonical store id -> aliases found in stores_tags / brands_tags (already slugified).
# Brands listed here are store-exclusive (house) brands, so a product carrying one
# is sold at that store even when the stores field is empty.
STORES: dict[str, tuple[str, ...]] = {
    "carrefour": ("carrefour", "carrefour-fr", "carrefour-market", "carrefour-city",
                  "carrefour-bio", "carrefour-classic", "carrefour-extra", "carrefour-sensation",
                  "reflets-de-france", "simpl"),
    "auchan": ("auchan", "auchan-fr", "pouce", "mmm"),
    "lidl": ("lidl", "milbona", "cien", "deluxe", "pilos", "freeway", "crusti-croc", "belbake",
             "chef-select", "combino", "solevita", "bellarom", "fin-carre", "alesto",
             "sondey", "mcennedy", "vitasia", "italiamo", "eridanous", "baresa"),
    "aldi": ("aldi", "aldi-nord", "aldi-sud", "milsani", "moser-roth", "gut-bio", "lyttos"),
    "leclerc": ("leclerc", "e-leclerc", "marque-repere", "eco-plus"),
    "systeme-u": ("u", "systeme-u", "magasins-u", "super-u", "hyper-u", "u-express",
                  "u-bio", "u-saveurs"),
    "intermarche": ("intermarche", "intermarche-super", "pommette", "chabrior"),
    "casino": ("casino", "geant-casino"),
    "monoprix": ("monoprix", "monoprix-gourmet", "monoprix-bio"),
    "franprix": ("franprix",),
    "cora": ("cora",),
    "picard": ("picard",),
    "leader-price": ("leader-price",),
    "netto": ("netto",),
    "grand-frais": ("grand-frais",),
    "biocoop": ("biocoop",),
    "naturalia": ("naturalia",),
}

_ALIAS_TO_STORE = {alias: store for store, aliases in STORES.items() for alias in aliases}
_NON_ALNUM = re.compile(r"[^a-z0-9]+")
_NAME_LANGS = ("fr", "main", "en")


def slugify(value: str) -> str:
    """'xx:Intermarché Super' -> 'intermarche-super'."""
    if ":" in value[:4]:
        value = value.split(":", 1)[1]
    ascii_value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return _NON_ALNUM.sub("-", ascii_value.lower()).strip("-")


def stores_for(stores_tags: list[str] | None, brands_tags: list[str] | None) -> list[str]:
    """Canonical stores a product is sold at, from its stores and its house brands."""
    found: set[str] = set()
    for tag in (stores_tags or []) + (brands_tags or []):
        store = _ALIAS_TO_STORE.get(slugify(tag))
        if store:
            found.add(store)
    return sorted(found)


def pick_text(entries: list[dict] | None) -> str | None:
    """Pick the best-language text from OFF's [{lang, text}] lists: fr, main, en, then any."""
    if not entries:
        return None
    by_lang = {e.get("lang"): (e.get("text") or "").strip() for e in entries}
    for lang in _NAME_LANGS:
        if by_lang.get(lang):
            return by_lang[lang]
    return next((t for t in by_lang.values() if t), None)


def ingredients_text(entries: list[dict] | None, limit: int = 1500) -> str | None:
    """The list printed on the pack, without the marks the source puts around allergens."""
    text = pick_text(entries)
    if not text:
        return None
    text = re.sub(r"<[^>]*>", "", text).replace("_", "").replace("*", "")
    text = " ".join(text.split())
    if len(text) <= limit:
        return text or None
    # Cut after a whole ingredient, and say so.
    return text[:limit].rsplit(",", 1)[0].rstrip() + ", …"


def additive_codes(additives_tags: list[str] | None) -> str | None:
    """['en:e330', 'en:e250'] -> 'e250 e330' (sorted, space-separated, None if empty)."""
    codes = sorted({slugify(t) for t in additives_tags or [] if t})
    return " ".join(codes) or None


def front_image(images: list[dict] | None) -> tuple[str, int] | None:
    """(key, rev) of the best front image: front_fr, front_en, any front_*, else None."""
    if not images:
        return None
    fronts = {i["key"]: i.get("rev") for i in images if str(i.get("key", "")).startswith("front")}
    for key in ("front_fr", "front_en", "front"):
        if fronts.get(key):
            return key, int(fronts[key])
    for key, rev in sorted(fronts.items()):
        if rev:
            return key, int(rev)
    return None
