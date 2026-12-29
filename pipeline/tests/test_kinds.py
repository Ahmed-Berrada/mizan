import pytest

from mizan_pipeline.kinds import product_kind


def by_name(name: str) -> str | None:
    return product_kind(None, [name], None)


@pytest.mark.parametrize(
    ("name", "kind"),
    [
        ("Shampooing réparateur", "shampoo"),
        ("Shampoing sec", "dry-shampoo"),
        ("Shampooing cheveux secs", "shampoo"),
        ("Shampoo & Conditioner 2in1", "shampoo"),
        ("Après-shampooing nutrition", "conditioner"),
        ("Leave-in conditioner", "conditioner"),
        ("Shampooing douche homme", "hair-body-wash"),
        ("Hair and body mist", None),
        ("Masque cheveux abîmés", "hair-mask"),
        ("Gel douche à l'huile d'argan", "shower-gel"),
        ("Crème de douche", "shower-gel"),
        ("Savon liquide mains", "hand-wash"),
        ("Savon de Marseille", "soap"),
        ("Déodorant bille", "deodorant"),
        ("Dentifrice blancheur", "toothpaste"),
        ("Bain de bouche", "mouthwash"),
        ("Crème de jour SPF 15", "face-cream"),
        ("Crème visage SPF 50", "sunscreen"),
        ("Lait solaire enfant 50+", "baby-sunscreen"),
        ("Lait après-soleil", "after-sun"),
        ("Fond de teint SPF 30", "foundation"),
        ("Baume à lèvres SPF 50", "lip-balm"),
        ("Crème mains", "hand-cream"),
        ("Lait corps hydratant", "body-cream"),
        ("Dentifrice 2-6 ans", "baby-toothpaste"),
        ("Crème hydratante", None),
        ("Coffret gel douche et parfum", None),
        ("Shampooing pour chien", None),
        ("Lessive au savon de Marseille", None),
        ("Brosse à dents et dentifrice", None),
        ("", None),
    ],
)
def test_kind_from_the_name(name, kind):
    assert by_name(name) == kind


def test_categories_come_first_and_broad_ones_say_nothing():
    assert product_kind(["en:hair", "en:shampoos"], ["Total Repair"], None) == "shampoo"
    assert product_kind(["en:hygiene", "en:showers-and-baths"], ["Douceur"], None) is None
    assert product_kind(["en:soaps", "en:shower-gels"], [], None) == "shower-gel"
    assert product_kind(["en:suncare", "fr:apres-solaires"], [], None) == "after-sun"
    assert product_kind(["en:suncare"], ["Sun Expert"], None) is None


def test_doubt_gives_no_kind():
    # The pack and the category disagree, or several kinds at once.
    assert product_kind(["en:shampoos"], ["Après-shampooing doux"], None) is None
    creams = ["en:body-creams", "en:facial-creams"]
    assert product_kind(creams, ["Crème"], None) is None
    assert product_kind(creams, ["Crème visage"], None) == "face-cream"


def test_products_for_children_stay_apart():
    assert product_kind(["en:shampoos", "en:shampoos-for-babies"], [], None) == "baby-shampoo"
    assert product_kind(["en:shampoos"], ["Shampooing doux"], "Mustela") == "baby-shampoo"
