from mizan_pipeline.stats import MIN_PRODUCTS, compute, median_mad


def test_median_mad():
    assert median_mad([1, 2, 3, 4, 100]) == (3, 1)


def test_compute_skips_small_categories_and_bad_values():
    big = [("spreads", 540.0, 55.0, 30.0, 10.0, 0.1, 6.0)] * MIN_PRODUCTS
    small = [("rare", 100.0, 1.0, 1.0, 1.0, 0.1, 1.0)] * (MIN_PRODUCTS - 1)
    absurd = [("spreads", 99999.0, None, None, None, None, None)]
    stats = {(c, n): (count, med, mad) for c, n, count, med, mad in compute(big + small + absurd)}
    assert ("rare", "kcal") not in stats
    assert stats[("spreads", "kcal")] == (MIN_PRODUCTS, 540.0, 0.0)
    assert stats[("spreads", "sugars")] == (MIN_PRODUCTS, 55.0, 0.0)
