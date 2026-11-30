from mizan_pipeline.exercises import IMAGE_BASE, trim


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
        "image": IMAGE_BASE + "Barbell_Squat/0.jpg",
    }
