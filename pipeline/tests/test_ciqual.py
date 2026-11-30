from mizan_pipeline.ciqual import ciqual_code, parse_value, to_row


def test_parse_value_handles_ciqual_notations():
    assert parse_value(" 12,3 ") == 12.3
    assert parse_value("traces") == 0.0
    assert parse_value("< 0,5") == 0.25
    assert parse_value("-") is None
    assert parse_value(None) is None
    assert parse_value("n.d.") is None


def test_codes_and_rows():
    assert ciqual_code(" 13000 ") == "990100013000"
    row = to_row("13000", "Pomme, crue", {"kcal": 54.0, "protein": 0.3, "carbs": 11.6})
    assert len(row) == 29
    assert row[:3] == ("990100013000", "Pomme, crue", "CIQUAL")
    assert row[6] == 54.0
