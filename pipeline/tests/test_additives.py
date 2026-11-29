from mizan_pipeline.additives import extract


def test_extract_keeps_e_numbers_with_risk_and_classes():
    taxonomy = {
        "en:e250": {
            "name": {"en": "E250 - Sodium nitrite", "fr": "E250 - Nitrite de sodium"},
            "additives_classes": {"en": "en:preservative"},
            "efsa_evaluation_overexposure_risk": {"en": "en:high"},
            "efsa_evaluation_url": {"en": "https://efsa.example/e250"},
        },
        "en:e330": {"name": {"en": "E330 - Citric acid"}},
        "en:not-an-additive": {"name": {"en": "x"}},
    }
    table = extract(taxonomy)
    assert set(table) == {"e250", "e330"}
    assert table["e250"]["risk"] == "high"
    assert table["e250"]["classes"] == ["preservative"]
    assert table["e250"]["nameFr"] == "E250 - Nitrite de sodium"
    assert table["e330"]["risk"] == "unknown"
