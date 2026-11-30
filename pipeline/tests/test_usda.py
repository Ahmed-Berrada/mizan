from mizan_pipeline.usda import to_row, usda_code


def test_codes_use_the_coupon_prefix_and_are_fixed_width():
    assert usda_code("167512") == "990000167512"
    assert len(usda_code("1")) == 12


def test_row_converts_to_eu_conventions():
    n = {"kcal": 165.0, "protein": 31.0, "carbs": 5.0, "fiber": 2.0, "fat": 3.6, "sodium_mg": 74.0}
    row = to_row("171477", "Chicken, breast, roasted", n, 140.0)
    assert len(row) == 29
    assert row[0] == "990000171477"
    assert row[2] == "USDA"
    assert row[8] == 3.0  # carbs minus fibre
    assert row[13] == 0.185  # salt from sodium mg
    assert row[5] == 140.0
