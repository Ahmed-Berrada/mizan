from mizan_pipeline.normalize import (
    additive_codes,
    front_image,
    ingredients_text,
    pick_text,
    slugify,
    stores_for,
)


def test_slugify_strips_prefix_accents_and_case():
    assert slugify("xx:Intermarché Super") == "intermarche-super"
    assert slugify("en:e330") == "e330"
    assert slugify("carrefour.fr") == "carrefour-fr"


def test_stores_from_store_tags_and_house_brands():
    assert stores_for(["Carrefour", "carrefour.fr"], None) == ["carrefour"]
    assert stores_for(None, ["xx:Milbona"]) == ["lidl"]
    assert stores_for(["Magasins U"], ["xx:Marque Repère"]) == ["leclerc", "systeme-u"]
    assert stores_for(["Some Corner Shop"], ["xx:nestle"]) == []


def test_pick_text_prefers_french_then_main_then_english():
    entries = [{"lang": "en", "text": "Milk"}, {"lang": "main", "text": "Lait"}]
    assert pick_text(entries) == "Lait"
    assert pick_text([{"lang": "de", "text": " Milch "}]) == "Milch"
    assert pick_text([{"lang": "fr", "text": ""}, {"lang": "en", "text": "Milk"}]) == "Milk"
    assert pick_text(None) is None


def test_ingredients_lose_the_marks_of_the_source_and_are_cut_after_a_whole_one():
    entries = [{"lang": "fr", "text": "Farine de _blé_,\n sucre*,  <em>sel</em>"}]
    assert ingredients_text(entries) == "Farine de blé, sucre, sel"
    long = [{"lang": "fr", "text": "sucre, sel, eau"}]
    assert ingredients_text(long, limit=12) == "sucre, sel, …"
    assert ingredients_text([{"lang": "fr", "text": " _ "}]) is None
    assert ingredients_text(None) is None


def test_additive_codes_sorted_and_deduped():
    assert additive_codes(["en:e330", "en:e250", "en:e330"]) == "e250 e330"
    assert additive_codes([]) is None


def test_front_image_prefers_french():
    images = [{"key": "front_en", "rev": 4}, {"key": "front_fr", "rev": 9}, {"key": "1", "rev": 1}]
    assert front_image(images) == ("front_fr", 9)
    assert front_image([{"key": "front_de", "rev": 2}]) == ("front_de", 2)
    assert front_image([{"key": "ingredients_fr", "rev": 3}]) is None
