from datetime import datetime, timedelta, timezone

from models import Profile, ProfileDetails

MEMBERS = [
    (
        "maya",
        "Maya Chen",
        "Product designer who makes Figma feel approachable. We'll build a real screen together.",
        "Weekday evenings",
        "Figma",
        "Design",
        "Advanced",
        ["Python"],
    ),
    (
        "alex",
        "Alex Rivera",
        "Software developer. I teach Python by building small tools you can actually use.",
        "Saturday mornings",
        "Python",
        "Technology",
        "Advanced",
        ["Figma", "Photography"],
    ),
    (
        "priya",
        "Priya Patel",
        "Portrait photographer. Bring your phone or camera and a little curiosity.",
        "Sunday afternoons",
        "Photography",
        "Creative",
        "Advanced",
        ["Python"],
    ),
    (
        "jordan",
        "Jordan Brooks",
        "Conversation coach for relaxed, practical spoken English.",
        "Tuesdays and Thursdays",
        "Spoken English",
        "Languages",
        "Advanced",
        ["Figma"],
    ),
    (
        "lucia",
        "Lucia Moreno",
        "Learn the chords behind songs you already love.",
        "Monday evenings",
        "Guitar",
        "Creative",
        "Intermediate",
        ["Spoken English"],
    ),
    (
        "sam",
        "Sam Okafor",
        "I help beginners prepare delicious plant-based meals.",
        "Weekend mornings",
        "Plant-based Cooking",
        "Lifestyle",
        "Intermediate",
        ["Photography"],
    ),
]


def seed(db):
    from auth import seed_demo_identity
    from domain import save_profile

    for owner, name, bio, availability, skill, category, level, wants in MEMBERS:
        if db.one("SELECT id FROM accounts WHERE id=?", owner):
            continue
        seed_demo_identity(db, owner)
        save_profile(
            db,
            owner,
            Profile(
                name=name,
                bio=bio,
                availability=availability,
                offers=[{"name": skill, "category": category, "level": level}],
                wants=wants,
            ),
        )
    if not db.one("SELECT id FROM exchanges WHERE id=?", "demo-figma"):
        db.run(
            "INSERT INTO exchanges VALUES ('demo-figma','alex','maya','mutual','Figma','Python',30,'accepted')"
        )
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

    from community import save_details

    professions = [
        (
            "Product designer",
            "Design systems and accessible interfaces",
            6,
            "Singapore",
            ["English", "Mandarin"],
        ),
        (
            "Software developer",
            "Practical Python for curious beginners",
            5,
            "Mexico",
            ["Spanish", "English"],
        ),
        (
            "Photographer",
            "Portraits and visual storytelling",
            7,
            "India",
            ["Hindi", "English"],
        ),
        (
            "Language coach",
            "Everyday conversation at your pace",
            4,
            "Canada",
            ["English", "French"],
        ),
        (
            "Music tutor",
            "Acoustic guitar and songwriting",
            8,
            "Spain",
            ["Spanish", "English"],
        ),
        (
            "Culinary educator",
            "Plant-based cooking in a small kitchen",
            9,
            "Nigeria",
            ["English", "Yoruba"],
        ),
    ]
    for member, info in zip(MEMBERS, professions):
        owner = member[0]
        if not db.one("SELECT owner FROM profile_details WHERE owner=?", owner):
            profession, headline, years, country, languages = info
            save_details(
                db,
                owner,
                ProfileDetails(
                    profession=profession,
                    headline=headline,
                    status="Working professional",
                    experience=years,
                    country=country,
                    languages=languages,
                    learning_mode="Flexible",
                ),
            )

    stamp = "2026-01-10T12:00:00+00:00"
    for exchange, sender, recipient, skill, return_skill, introduction in [
        (
            "demo-incoming",
            "jordan",
            "alex",
            "Python",
            "Spoken English",
            "Could you help me automate a weekly worksheet?",
        ),
        (
            "demo-sent",
            "alex",
            "lucia",
            "Guitar",
            "Python",
            "I'd like to learn a few basic chords.",
        ),
    ]:
        if not db.one("SELECT id FROM exchanges WHERE id=?", exchange):
            db.run(
                "INSERT INTO exchanges VALUES (?,?,?,'mutual',?,?,30,'pending')",
                exchange,
                sender,
                recipient,
                skill,
                return_skill,
            )
            db.run(
                "INSERT INTO request_details VALUES (?,?,?,?)",
                exchange,
                introduction,
                None,
                stamp,
            )
            db.run(
                "INSERT INTO notifications VALUES (?,?,?,?,?,?)",
                exchange + "-notice",
                recipient,
                exchange,
                "request",
                stamp,
                None,
            )

    starts = (
        (datetime.now(timezone.utc) + timedelta(days=2))
        .replace(microsecond=0)
        .isoformat()
    )
    if not db.one("SELECT exchange_id FROM sessions WHERE exchange_id='demo-figma'"):
        db.run(
            "INSERT INTO sessions VALUES ('demo-figma','alex',?,'confirmed',0,0)",
            starts,
        )
        db.run(
            "INSERT INTO session_details VALUES ('demo-figma','Figma components and Python scripts',?)",
            "Bring one small design or coding example you’d like to work on.",
        )
    db.run(
        """INSERT INTO review_details VALUES ('demo-portrait','alex',5,5,5,?)
        ON CONFLICT DO NOTHING""",
        stamp,
    )
    db.run(
        """INSERT INTO notifications VALUES ('demo-figma-notice','alex','demo-figma','accepted',?,NULL)
        ON CONFLICT DO NOTHING""",
        stamp,
    )
