import email

from werkzeug.security import generate_password_hash, check_password_hash
from models.database import row_to_dict


class User:
    def __init__(self, id, username, email, password_hash, created_at=None):
        self.id = id
        self.username = username
        self.email = email
        self.password_hash = password_hash
        self.created_at = created_at

    @classmethod
    def create(cls, conn, username, email, password):
        hashed = generate_password_hash(password)
        cursor = conn.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO users (username, email, password_hash)
                VALUES (?, ?, ?)
                """,
                (username, email, hashed),
            )
            conn.commit()
            return cursor.lastrowid
        except Exception as e:
            conn.rollback()
            raise e

    @classmethod
    def get_by_email(cls, conn, email):
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT * FROM users
            WHERE email = ?
            """,
            (email,),
        )

        return cursor.fetchone()

    @classmethod
    def get_by_username(cls, conn, username):
        row = conn.execute(
            "SELECT * FROM users WHERE username = ?", (username,)
        ).fetchone()
        if not row:
            return None
        d = row_to_dict(row)
        return cls(
            id=d["id"],
            username=d["username"],
            email=d["email"],
            password_hash=d["password_hash"],
            created_at=d.get("created_at"),
        )
    @classmethod
    def get_by_username_and_email(cls, conn, username, email):
        row = conn.execute(
            "SELECT * FROM users WHERE username = ? AND email = ?", (username, email)
        ).fetchone()

        if not row:
            return None

        d = row_to_dict(row)

        return cls(
            id=d["id"],
            username=d["username"],
            email=d["email"],
            password_hash=d["password_hash"],
            created_at=d.get("created_at"),
        )

    @classmethod
    def get_by_id(cls, conn, user_id):
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            return None
        d = row_to_dict(row)
        return cls(
            id=d["id"],
            username=d["username"],
            email=d["email"],
            password_hash=d["password_hash"],
            created_at=d.get("created_at"),
        )

    def verify_password(self, password):
        return check_password_hash(self.password_hash, password)

    @classmethod
    def update_password(cls, conn, user_id, new_password):
        hashed = generate_password_hash(new_password)
        cursor = conn.cursor()
        try:
            cursor.execute(
                """
            UPDATE users
            SET password_hash = ?
            WHERE id = ?
            """,
                (hashed, user_id),
            )
            conn.commit()
        except Exception as e:
            conn.rollback()
            raise e