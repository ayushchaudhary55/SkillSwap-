from models import Profile

MEMBERS = [
    ("maya", "Maya Chen", "Product designer who makes Figma feel approachable. We'll build a real screen together.", "Weekday evenings", "Figma", "Design", "Advanced", ["Python"]),
    ("alex", "Alex Rivera", "Software developer. I teach Python by building small tools you can actually use.", "Saturday mornings", "Python", "Technology", "Advanced", ["Figma", "Photography"]),
    ("priya", "Priya Patel", "Portrait photographer. Bring your phone or camera and a little curiosity.", "Sunday afternoons", "Photography", "Creative", "Advanced", ["Python"]),
    ("jordan", "Jordan Brooks", "Conversation coach for relaxed, practical spoken English.", "Tuesdays and Thursdays", "Spoken English", "Languages", "Advanced", ["Figma"]),
    ("lucia", "Lucia Moreno", "Learn the chords behind songs you already love.", "Monday evenings", "Guitar", "Creative", "Intermediate", ["Spoken English"]),
    ("sam", "Sam Okafor", "I help beginners prepare delicious plant-based meals.", "Weekend mornings", "Plant-based Cooking", "Lifestyle", "Intermediate", ["Photography"]),
]


def seed(db):
    from auth import create_account
    from domain import save_profile

    for owner, name, bio, availability, skill, category, level, wants in MEMBERS:
        if db.one("SELECT id FROM accounts WHERE id=?", owner):
            continue
        create_account(db, f"{owner}@example.com", "LearnTogether26!", owner)
        save_profile(db, owner, Profile(
            name=name, bio=bio, availability=availability,
            offers=[{"name": skill, "category": category, "level": level}], wants=wants,
        ))
    if not db.one("SELECT id FROM exchanges WHERE id=?", "demo-figma"):
        db.run("INSERT INTO exchanges VALUES ('demo-figma','alex','maya','mutual','Figma','Python',30,'accepted')")
        db.run(
            "INSERT INTO messages VALUES ('demo-hello','demo-figma','maya',?,?)",
            "Hi Alex! I can show you how to make your first reusable Figma component.",
            "2026-01-10T12:00:00+00:00",
        )
    if not db.one("SELECT id FROM exchanges WHERE id=?", "demo-portrait"):
        db.run(
            """INSERT INTO exchanges VALUES
               ('demo-portrait','alex','priya','mutual','Photography','Python',30,'completed')"""
        )
        db.run(
            """INSERT INTO sessions VALUES
               ('demo-portrait','alex','2026-01-08T15:00:00+00:00','completed',1,1)"""
        )
        db.run(
            "INSERT INTO reviews VALUES ('demo-portrait','alex','priya',5,?)",
            "Priya helped me make better portraits with just window light and a phone.",
        )
