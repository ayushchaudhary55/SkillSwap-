from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

Short = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
Category = Literal["Technology", "Design", "Languages", "Creative", "Lifestyle"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Skill(Input):
    experience: str = Field(default="", max_length=220)
    name: Short
    category: Category
    level: Literal["Beginner", "Intermediate", "Advanced"]


class Profile(Input):
    name: Short
    bio: str = Field(max_length=500)
    availability: str = Field(max_length=160)
    offers: list[Skill] = Field(max_length=12)
    wants: list[Short] = Field(max_length=12)
    details: "ProfileDetails | None" = None


class Exchange(Input):
    recipient: Short
    mode: Literal["mutual", "credit"]
    skill: Short
    return_skill: str = Field(default="", max_length=80)
    minutes: int = Field(ge=15, le=120, multiple_of=15)
    introduction: str = Field(default="", max_length=500)
    preferred_time: AwareDatetime | None = None


class Proposal(Input):
    starts_at: AwareDatetime
    topic: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=800)


class Message(Input):
    reply_to: Short | None = None
    body: str = Field(min_length=1, max_length=1500)


class Review(Input):
    rating: int = Field(ge=1, le=5)
    teaching: int | None = Field(default=None, ge=1, le=5)
    communication: int | None = Field(default=None, ge=1, le=5)
    reliability: int | None = Field(default=None, ge=1, le=5)
    body: str = Field(min_length=1, max_length=500)


class ProfileDetails(Input):
    profession: str = Field(default="", max_length=80)
    headline: str = Field(default="", max_length=120)
    status: Literal[
        "",
        "Student",
        "Working professional",
        "Freelancer",
        "Business owner",
        "Job seeker",
        "Other",
    ] = ""
    organization: str = Field(default="", max_length=100)
    experience: int = Field(default=0, ge=0, le=80)
    country: str = Field(default="", max_length=80)
    state: str = Field(default="", max_length=80)
    city: str = Field(default="", max_length=80)
    languages: list[Short] = Field(default_factory=list, max_length=12)
    learning_mode: Literal["", "Video", "Audio", "Text", "Flexible"] = ""
    portfolio: str = Field(default="", max_length=300, pattern=r"^(https://[^\s]+)?$")
    linkedin: str = Field(
        default="",
        max_length=300,
        pattern=r"^(https://(?:[a-z]+\.)?linkedin\.com/[^\s]+)?$",
    )
    photo: str = Field(
        default="",
        max_length=350000,
        pattern=r"^(data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)?$",
    )
    learning_skills: list[Skill] = Field(default_factory=list, max_length=12)


class Report(Input):
    target: Short
    exchange_id: Short | None = None
    reason: Annotated[str, StringConstraints(min_length=4, max_length=500)]


class Refresh(Input):
    refresh_token: str = Field(min_length=1, max_length=2048)


class ChatActivity(Input):
    message_id: Short | None = None
    typing: bool = False


class CallStart(Input):
    kind: Literal["audio", "video"]


class Signal(Input):
    kind: Literal["offer", "answer", "ice"]
    payload: str = Field(min_length=2, max_length=48000)


class Phone(Input):
    phone: str = Field(pattern=r"^\+[1-9][0-9]{7,14}$")


class PhoneCode(Phone):
    token: str = Field(pattern=r"^[0-9]{6}$")


class OAuthCode(Input):
    expected_user: Short | None = None
    code: str = Field(min_length=1, max_length=1024)
    verifier: str = Field(pattern=r"^[A-Za-z0-9_-]{43,128}$")
