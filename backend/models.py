from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, StringConstraints

Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Category = Literal["Technology", "Design", "Languages", "Creative", "Lifestyle"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(Input):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Register(Login):
    password: str = Field(min_length=10, max_length=128)


class Skill(Input):
    name: Short
    category: Category
    level: Literal["Beginner", "Intermediate", "Advanced"]


class Profile(Input):
    name: Short
    bio: str = Field(max_length=500)
    availability: str = Field(max_length=160)
    offers: list[Skill] = Field(max_length=12)
    wants: list[Short] = Field(max_length=12)


class Exchange(Input):
    recipient: Short
    mode: Literal["mutual", "credit"]
    skill: Short
    return_skill: str = Field(default="", max_length=80)
    minutes: int = Field(ge=15, le=120, multiple_of=15)


class Proposal(Input):
    starts_at: AwareDatetime


class Message(Input):
    body: str = Field(min_length=1, max_length=1500)


class Review(Input):
    rating: int = Field(ge=1, le=5)
    body: str = Field(min_length=1, max_length=500)
