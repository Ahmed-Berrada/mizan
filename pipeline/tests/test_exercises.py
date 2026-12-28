from mizan_pipeline.exercises import EXTRA, extra, trim


def test_trim_keeps_what_the_app_needs():
    entry = {
        "id": "Barbell_Squat",
        "name": "Barbell Squat",
        "equipment": None,
        "category": "strength",
        "mechanic": "compound",
        "primaryMuscles": ["quadriceps"],
        "secondaryMuscles": ["glutes"],
        "images": ["Barbell_Squat/0.jpg"],
        "instructions": ["..."],
        "level": "beginner",
    }
    assert trim(entry) == {
        "id": "Barbell_Squat",
        "name": "Barbell Squat",
        "equipment": "other",
        "category": "strength",
        "mechanic": "compound",
        "primary": ["quadriceps"],
        "secondary": ["glutes"],
    }


def test_extra_exercises_have_the_same_fields():
    row = extra(EXTRA[0])
    assert row["id"] == "Bulgarian_Split_Squat"
    assert set(row) == {"id", "name", "equipment", "category", "mechanic", "primary", "secondary"}
