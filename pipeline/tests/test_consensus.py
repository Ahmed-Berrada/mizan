from mizan_pipeline.consensus import group_key, medians


def test_group_key_ignores_quantities_case_and_punctuation():
    assert group_key("Coca-Cola", "Coca-Cola Original 1,5L") == "coca-cola|coca-cola-original"
    assert group_key("COCA-COLA, The Coca-Cola Company", "coca-cola original 33 cl") == (
        "coca-cola|coca-cola-original"
    )
    assert group_key(None, "Anything") is None


def test_medians_need_three_values():
    rows = [(42.0, 10.6, None), (42.0, 10.6, None), (42.0, 0.0, 1.0)]
    assert medians([r + (None, None, None) for r in rows])[:3] == (42.0, 10.6, None)
