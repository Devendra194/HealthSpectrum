"""Minimal MongoDB document base: `_id` <-> `id` (UUID string), dates stored as ISO strings, datetimes as BSON."""
import enum
import uuid
from datetime import date, datetime, timezone
from typing import Any, ClassVar

from pydantic import BaseModel, ConfigDict, Field


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def to_bson(v: Any) -> Any:
    if isinstance(v, enum.Enum):
        return v.value
    if isinstance(v, datetime):
        return v
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, dict):
        return {k: to_bson(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [to_bson(x) for x in v]
    return v


class Embedded(BaseModel):
    model_config = ConfigDict(extra="ignore")


class Document(Embedded):
    collection: ClassVar[str]
    id: str = Field(default_factory=new_id)

    @classmethod
    def from_mongo(cls, doc: dict | None):
        if doc is None:
            return None
        data = dict(doc)
        data["id"] = data.pop("_id")
        return cls.model_validate(data)

    def to_mongo(self) -> dict:
        data = to_bson(self.model_dump(exclude={"id"}))
        data["_id"] = self.id
        return data

    @classmethod
    def col(cls, db):
        return db[cls.collection]

    async def insert(self, db):
        await self.col(db).insert_one(self.to_mongo())
        return self

    async def save(self, db):
        if "updated_at" in type(self).model_fields:
            self.updated_at = utcnow()
        await self.col(db).replace_one({"_id": self.id}, self.to_mongo(), upsert=True)
        return self

    @classmethod
    async def get(cls, db, doc_id):
        return cls.from_mongo(await cls.col(db).find_one({"_id": str(doc_id)}))

    @classmethod
    async def find_one(cls, db, query: dict, **kw):
        return cls.from_mongo(await cls.col(db).find_one(query, **kw))

    @classmethod
    async def find(cls, db, query: dict | None = None, sort: list | None = None, skip: int = 0, limit: int = 0):
        cur = cls.col(db).find(query or {}, sort=sort, skip=skip, limit=limit)
        return [cls.from_mongo(d) async for d in cur]

    @classmethod
    async def count(cls, db, query: dict | None = None) -> int:
        return await cls.col(db).count_documents(query or {})
